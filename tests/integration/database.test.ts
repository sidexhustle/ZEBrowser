import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseBackup } from '@core/domain/backup'
import { DEFAULT_SETTINGS } from '@core/domain/types'
import { DatabaseError, openDatabase, type AppDatabase } from '@infra/persistence/database'
import { MIGRATIONS, type Migration } from '@infra/persistence/migrations'
import { MetaStore, PendingDeletions, PermissionStore } from '@infra/persistence/stores'
import { loadWorkspace, SqliteWorkspaceRepository } from '@infra/persistence/workspace-repository'
import type { WorkspaceRecord } from '@modules/workspace/ports'

const FIXTURES = join(import.meta.dirname, '../fixtures')
let folder: string
const opened: AppDatabase[] = []

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ze-db-'))
})

afterEach(() => {
  for (const db of opened.splice(0)) db.close()
  rmSync(folder, { recursive: true, force: true })
})

async function open(options: { migrations?: Migration[] } = {}) {
  const db = await openDatabase(join(folder, 'application.db'), { backupsDir: join(folder, 'backups'), ...options })
  opened.push(db)
  return db
}

const record = (overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord => ({
  groups: [
    { id: 'g1', name: 'Social', collapsed: false },
    { id: 'g2', name: 'Forum', collapsed: true },
  ],
  accounts: [
    {
      id: 'a1',
      groupId: 'g1',
      siteId: 'linkedin',
      name: 'Personal',
      homeUrl: 'https://linkedin.com/',
      color: 'blue',
      avatar: { kind: 'image', src: 'data:image/png;base64,iVBORw0KGgo=' },
      neverSleep: true,
      notifications: 'badge-only',
    },
    {
      id: 'a2',
      groupId: 'g2',
      siteId: 'instagram',
      name: 'Main',
      homeUrl: 'https://www.instagram.com/',
      color: 'teal',
      avatar: { kind: 'initials', text: 'M' },
      icon: 'messages',
      neverSleep: false,
      notifications: 'all',
    },
  ],
  settings: { ...DEFAULT_SETTINGS, theme: 'light' },
  lastAccountId: 'a2',
  tabs: {
    a1: {
      tabs: [
        { id: 't1', url: 'https://linkedin.com/', title: 'Feed' },
        { id: 't2', url: 'https://linkedin.com/messages', title: 'Chat' },
      ],
      activeTabId: 't2',
    },
  },
  initialized: true,
  ...overrides,
})

describe('application database', () => {
  it('creates a new database with all migrations, foreign keys enforced', async () => {
    const db = await open()
    expect(db.schemaVersion).toBe(MIGRATIONS.length)
    expect(db.backupPath).toBeNull()
    expect(db.sqlite.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 })
    const loaded = await loadWorkspace(db)
    expect(loaded).toMatchObject({ groups: [], accounts: [], initialized: false, settings: DEFAULT_SETTINGS })
  })

  it('saves and loads the workspace atomically, keeping order, tabs and settings', async () => {
    const db = await open()
    new SqliteWorkspaceRepository(db).save(record())
    const loaded = await loadWorkspace(db)
    expect(loaded).toEqual(record())
  })

  it("saves many tabs (restored from a backup) in chunks below SQLite's limit of values", async () => {
    const db = await open()
    const many = Array.from({ length: 1500 }, (_, index) => ({ id: `t${index}`, url: `https://linkedin.com/${index}`, title: `${index}` }))
    const big = record({ tabs: { a1: { tabs: many, activeTabId: 't1499' } } })
    new SqliteWorkspaceRepository(db).save(big)
    expect((await loadWorkspace(db)).tabs.a1).toEqual({ tabs: many, activeTabId: 't1499' })
  })

  it('adds remembered permissions from a backup only where this computer has no answer', async () => {
    const db = await open()
    new SqliteWorkspaceRepository(db).save(record())
    const store = await PermissionStore.load(db)
    store.remember({ accountId: 'a1', origin: 'https://meet.example', permission: 'media:video', allow: false })
    const added = store.importMissing([
      { accountId: 'a1', origin: 'https://meet.example', permission: 'media:video', allow: true },
      { accountId: 'a1', origin: 'https://meet.example', permission: 'media:audio', allow: true },
      { accountId: 'a2', origin: 'https://maps.example', permission: 'geolocation', allow: false },
    ])
    expect(added).toBe(2)
    const reloaded = await PermissionStore.load(db)
    expect(reloaded.get('a1', 'https://meet.example', 'media:video')).toBe(false)
    expect(reloaded.get('a1', 'https://meet.example', 'media:audio')).toBe(true)
    expect(reloaded.get('a2', 'https://maps.example', 'geolocation')).toBe(false)
    // Importing the same answers again adds nothing.
    expect(store.importMissing([{ accountId: 'a1', origin: 'https://meet.example', permission: 'media:audio', allow: false }])).toBe(0)
    expect(reloaded.get('a1', 'https://meet.example', 'media:audio')).toBe(true)
  })

  it('keeps remembered permissions when accounts are saved again, and removes them with the account', async () => {
    const db = await open()
    const repository = new SqliteWorkspaceRepository(db)
    repository.save(record())
    const permissions = await PermissionStore.load(db)
    permissions.remember({ accountId: 'a1', origin: 'https://linkedin.com', permission: 'notifications', allow: true })
    repository.save(record({ accounts: record().accounts.map((account) => ({ ...account, name: `${account.name}!` })) }))
    expect((await PermissionStore.load(db)).get('a1', 'https://linkedin.com', 'notifications')).toBe(true)
    repository.save(record({ accounts: record().accounts.slice(1), tabs: {} }))
    expect((await PermissionStore.load(db)).list()).toEqual([])
  })

  it('copies the remembered answers of a duplicated account, allowed and blocked, separately from the original’s', async () => {
    const db = await open()
    const repository = new SqliteWorkspaceRepository(db)
    repository.save(record())
    const permissions = await PermissionStore.load(db)
    permissions.remember({ accountId: 'a1', origin: 'https://linkedin.com', permission: 'notifications', allow: true })
    permissions.remember({ accountId: 'a1', origin: 'https://linkedin.com', permission: 'media:video', allow: false })
    permissions.remember({ accountId: 'a2', origin: 'https://www.instagram.com', permission: 'notifications', allow: true })

    // The answers reference the copy, so it must be saved first; otherwise nothing changes.
    expect(() => permissions.copyAccount('a1', 'a1-copy')).toThrow()
    expect(permissions.list().filter((decision) => decision.accountId === 'a1-copy')).toEqual([])

    const [first, second] = record().accounts
    repository.save(record({ accounts: [first, { ...first, id: 'a1-copy', name: 'Personal (copy)' }, second] }))
    expect(permissions.copyAccount('a1', 'a1-copy')).toBe(2)
    expect(permissions.get('a1-copy', 'https://linkedin.com', 'notifications')).toBe(true)

    const reloaded = await PermissionStore.load(db)
    expect(reloaded.get('a1-copy', 'https://linkedin.com', 'notifications')).toBe(true)
    expect(reloaded.get('a1-copy', 'https://linkedin.com', 'media:video')).toBe(false)
    expect(reloaded.get('a1-copy', 'https://www.instagram.com', 'notifications')).toBeUndefined()
    // Afterwards each account's answers are its own.
    reloaded.revoke('a1-copy', 'https://linkedin.com', 'notifications')
    const after = await PermissionStore.load(db)
    expect(after.get('a1-copy', 'https://linkedin.com', 'notifications')).toBeUndefined()
    expect(after.get('a1', 'https://linkedin.com', 'notifications')).toBe(true)
    expect(after.list()).toHaveLength(4)
    expect(after.copyAccount('a2-without-answers', 'a1-copy')).toBe(0)
  })

  it('records pending login-data deletions and machine-specific values', async () => {
    const db = await open()
    const pending = new PendingDeletions(db)
    pending.add('acc-old')
    pending.add('acc-old')
    expect(await pending.list()).toEqual(['acc-old'])
    pending.remove('acc-old')
    expect(await pending.list()).toEqual([])
    const meta = new MetaStore(db)
    meta.setJson('windowState', { maximized: true })
    expect(await meta.getJson('windowState')).toEqual({ maximized: true })
  })

  it('upgrades an older database after backing it up, keeping its data', async () => {
    const v1: Migration[] = [{ tag: '0000_notes', statements: ['CREATE TABLE notes (id integer PRIMARY KEY, text text NOT NULL)'] }]
    const v2: Migration[] = [...v1, { tag: '0001_note_pinned', statements: ['ALTER TABLE notes ADD pinned integer DEFAULT 0 NOT NULL'] }]
    const first = await open({ migrations: v1 })
    first.sqlite.prepare('INSERT INTO notes (text) VALUES (?)').run('keep me')
    first.close()

    const upgraded = await open({ migrations: v2 })
    expect(upgraded.schemaVersion).toBe(2)
    expect(upgraded.backupPath && existsSync(upgraded.backupPath)).toBeTruthy()
    expect(upgraded.sqlite.prepare('SELECT text, pinned FROM notes').all()).toEqual([{ text: 'keep me', pinned: 0 }])
    const backup = new DatabaseSync(upgraded.backupPath!)
    expect(backup.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 })
    backup.close()
  })

  it('leaves the data unchanged when an upgrade fails', async () => {
    const v1: Migration[] = [{ tag: '0000_notes', statements: ['CREATE TABLE notes (id integer PRIMARY KEY, text text NOT NULL)'] }]
    const broken: Migration[] = [...v1, { tag: '0001_broken', statements: ['ALTER TABLE notes ADD pinned integer', 'THIS IS NOT SQL'] }]
    const first = await open({ migrations: v1 })
    first.sqlite.prepare('INSERT INTO notes (text) VALUES (?)').run('keep me')
    first.close()

    await expect(open({ migrations: broken })).rejects.toMatchObject({ name: 'DatabaseError', kind: 'migration-failed' })
    const check = new DatabaseSync(join(folder, 'application.db'))
    expect(check.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 })
    expect(check.prepare('SELECT * FROM notes').all()).toEqual([{ id: 1, text: 'keep me' }])
    check.close()
    expect(readdirSync(join(folder, 'backups'))).toHaveLength(1)
  })

  it('never modifies a database written by a newer version', async () => {
    const newer = new DatabaseSync(join(folder, 'application.db'))
    newer.exec(`CREATE TABLE future (x text); PRAGMA user_version = ${MIGRATIONS.length + 5}`)
    newer.close()
    const error = await open().catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(DatabaseError)
    expect(error).toMatchObject({ kind: 'newer-schema' })
    const check = new DatabaseSync(join(folder, 'application.db'))
    expect(check.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toEqual([{ name: 'future' }])
    check.close()
  })

  it('opens a database written by the first released version (synthetic fixture)', async () => {
    const legacy = new DatabaseSync(join(folder, 'application.db'))
    legacy.exec(readFileSync(join(FIXTURES, 'database/schema-v1.sql'), 'utf8'))
    legacy.close()
    const db = await open()
    const loaded = await loadWorkspace(db)
    expect(loaded.groups.map((group) => group.name)).toEqual(['Social', 'Forum'])
    expect(loaded.accounts.map((account) => [account.name, account.neverSleep, account.notifications, account.icon])).toEqual([
      ['Personal', false, 'all', undefined],
      ['Business', true, 'badge-only', 'briefcase'],
      ['Main', false, 'off', undefined],
    ])
    expect(loaded.tabs['acc-social-personal']).toEqual({
      tabs: [
        { id: 'tab-1', url: 'https://linkedin.com/', title: 'LinkedIn' },
        { id: 'tab-2', url: 'https://linkedin.com/messages/', title: 'Messages' },
      ],
      activeTabId: 'tab-2',
    })
    expect(loaded.settings).toMatchObject({ adblock: false, sleepAfterMinutes: 30, theme: 'light', sidebarWidth: 280, badgeStyle: 'count' })
    expect(loaded.lastAccountId).toBe('acc-forum-main')
    // Saved while its website was on the list of known sites ('oldsite'): now shown by its address.
    expect(loaded.accounts.map((account) => account.siteId)).toEqual(['linkedin', 'linkedin', 'custom:forum.example'])
    expect((await PermissionStore.load(db)).get('acc-social-personal', 'https://linkedin.com', 'notifications')).toBe(true)
  })

  it('imports a configuration backup written in format 1 (synthetic fixture)', () => {
    const result = parseBackup(readFileSync(join(FIXTURES, 'backups/backup-format-v1.json'), 'utf8'))
    expect(result.ok).toBe(true)
    expect(result.ok && result.config.settings).toEqual({ ...DEFAULT_SETTINGS, sleepAfterMinutes: 30 })
    expect(result.ok && result.content).toEqual({ bookmarks: [], bookmarkCount: 0, tabs: {}, permissions: [] })
  })

  it('imports a backup of 1.7.0 with bookmarks, open tabs and website permissions (synthetic fixture)', () => {
    const result = parseBackup(readFileSync(join(FIXTURES, 'backups/backup-format-v2-1.7.json'), 'utf8'))
    expect(result.ok && result.warnings).toEqual([])
    if (!result.ok) return
    expect(result.content.bookmarkCount).toBe(3)
    expect(result.content.bookmarks.map((item) => item.title)).toEqual(['Docs', 'News'])
    expect(result.content.tabs['acc-work']).toEqual({
      tabs: [
        { url: 'https://linkedin.com/feed', title: 'Feed' },
        { url: 'https://linkedin.com/jobs', title: 'Jobs' },
      ],
      active: 1,
    })
    expect(result.content.permissions).toEqual([
      { accountId: 'acc-work', origin: 'https://meet.example', permission: 'media:audio', allow: true },
    ])
  })
})
