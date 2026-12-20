import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@core/domain/types'
import { openDatabase, type AppDatabase } from '@infra/persistence/database'
import { LoginError, LoginStore, type SecretCipher } from '@infra/persistence/login-store'
import { MIGRATIONS } from '@infra/persistence/migrations'
import { SqliteWorkspaceRepository } from '@infra/persistence/workspace-repository'
import type { WorkspaceRecord } from '@modules/workspace/ports'

const FIXTURES = join(import.meta.dirname, '../fixtures')

/** Stands in for Windows DPAPI: secrets from "another computer" cannot be decrypted. */
const cipher: SecretCipher = {
  available: () => true,
  encrypt: (text) => `this-pc:${Buffer.from(text, 'utf8').toString('base64')}`,
  decrypt: (secret) => {
    if (!secret.startsWith('this-pc:')) throw new Error('encrypted for another Windows user')
    return Buffer.from(secret.slice('this-pc:'.length), 'base64').toString('utf8')
  },
}

let folder: string
let db: AppDatabase
let next = 0
const newId = () => `login-${++next}`

const record = (accounts = ['a1', 'a2']): WorkspaceRecord => ({
  groups: [{ id: 'g1', name: 'Social', collapsed: false }],
  accounts: accounts.map((id) => ({
    id,
    groupId: 'g1',
    siteId: 'linkedin',
    name: id,
    homeUrl: 'https://www.linkedin.com/',
    color: 'blue',
    avatar: { kind: 'initials' },
    neverSleep: false,
    notifications: 'all',
  })),
  settings: DEFAULT_SETTINGS,
  lastAccountId: accounts[0] ?? null,
  tabs: {},
  initialized: true,
})

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ze-logins-'))
})

afterEach(() => {
  db?.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('saved passwords', () => {
  it('upgrade a 1.0 database with the saved-password table, keeping its data', async () => {
    const legacy = new DatabaseSync(join(folder, 'application.db'))
    legacy.exec(readFileSync(join(FIXTURES, 'database/schema-v1.sql'), 'utf8'))
    legacy.close()
    db = await openDatabase(join(folder, 'application.db'), { backupsDir: join(folder, 'backups') })
    expect(db.schemaVersion).toBe(MIGRATIONS.length)
    expect(db.backupPath).toBeTruthy()
    const store = await LoginStore.load(db, cipher, newId)
    expect(store.list()).toEqual([])
    store.save({ accountId: 'acc-social-personal', origin: 'https://www.linkedin.com', username: 'alice', password: 'secret 1' })
    expect((await LoginStore.load(db, cipher, newId)).list()).toMatchObject([
      { accountId: 'acc-social-personal', username: 'alice', readable: true },
    ])
  })

  it('open a database written by 1.1 (synthetic fixture); a secret from another Windows user is unreadable', async () => {
    const released = new DatabaseSync(join(folder, 'application.db'))
    released.exec(readFileSync(join(FIXTURES, 'database/schema-v2.sql'), 'utf8'))
    released.close()
    db = await openDatabase(join(folder, 'application.db'), { backupsDir: join(folder, 'backups') })
    expect(db.schemaVersion).toBe(MIGRATIONS.length)
    expect((await LoginStore.load(db, cipher, newId)).list()).toEqual([
      {
        id: 'login-fixture-1',
        accountId: 'acc-social-personal',
        origin: 'https://www.linkedin.com',
        username: 'synthetic.user@example.com',
        updatedAt: 1797600000000,
        readable: false,
      },
    ])
  })

  it('are stored encrypted, updated, never listed with the password, and removed with their account', async () => {
    db = await openDatabase(join(folder, 'application.db'), { backupsDir: join(folder, 'backups') })
    const repository = new SqliteWorkspaceRepository(db)
    repository.save(record())
    const store = await LoginStore.load(db, cipher, newId)
    const entry = { accountId: 'a1', origin: 'https://www.linkedin.com', username: 'alice', password: 'first secret' }
    expect(store.save(entry)).toBe('saved')
    expect(store.save(entry)).toBe('unchanged')
    expect(store.save({ ...entry, password: 'second secret' })).toBe('updated')
    expect(store.save({ ...entry, accountId: 'a2' })).toBe('saved')

    const raw = db.sqlite.prepare('SELECT secret FROM saved_logins').all() as { secret: string }[]
    expect(raw).toHaveLength(2)
    for (const row of raw) expect(row.secret).not.toContain('secret')
    expect(JSON.stringify(store.list())).not.toContain('secret')
    const [first] = store.list().filter((login) => login.accountId === 'a1')
    expect(store.password(first.id)).toBe('second secret')

    repository.save(record(['a2']))
    expect((await LoginStore.load(db, cipher, newId)).list().map((login) => login.accountId)).toEqual(['a2'])
  })

  it('report passwords from another computer as unreadable; an import replaces those and keeps readable ones', async () => {
    db = await openDatabase(join(folder, 'application.db'), { backupsDir: join(folder, 'backups') })
    new SqliteWorkspaceRepository(db).save(record())
    const store = await LoginStore.load(db, cipher, newId)
    store.save({ accountId: 'a1', origin: 'https://www.linkedin.com', username: 'alice', password: 'kept here' })
    db.sqlite
      .prepare('INSERT INTO saved_logins (id, account_id, origin, username, secret, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('copied', 'a2', 'https://forum.example', 'bob', 'dpapi-of-another-pc', 1, 1)

    const reloaded = await LoginStore.load(db, cipher, newId)
    expect(reloaded.list().find((login) => login.id === 'copied')?.readable).toBe(false)
    expect(() => reloaded.password('copied')).toThrow(LoginError)
    expect(reloaded.exportReadable()).toMatchObject({ unreadable: 1, logins: [{ username: 'alice', password: 'kept here' }] })

    const result = reloaded.importMissing([
      { accountId: 'a1', origin: 'https://www.linkedin.com', username: 'alice', password: 'older from file', updatedAt: 5 },
      { accountId: 'a2', origin: 'https://forum.example', username: 'bob', password: 'restored', updatedAt: 6 },
      { accountId: 'a2', origin: 'https://www.instagram.com', username: 'carol', password: 'new', updatedAt: 7 },
    ])
    expect(result).toEqual({ added: 2, kept: 1 })
    const byUser = new Map(reloaded.list().map((login) => [login.username, login]))
    expect(reloaded.password(byUser.get('alice')!.id)).toBe('kept here')
    expect(reloaded.password(byUser.get('bob')!.id)).toBe('restored')
    expect(byUser.get('bob')!.readable).toBe(true)
    expect(reloaded.password(byUser.get('carol')!.id)).toBe('new')
  })
})
