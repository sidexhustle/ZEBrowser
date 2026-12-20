import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@core/domain/types'
import { AutomaticCopies } from '@infra/persistence/automatic-copies'
import { DatabaseError, openDatabase, type AppDatabase } from '@infra/persistence/database'
import {
  automaticCopiesDir,
  isDatabaseMissing,
  listCandidates,
  restoreStagedCopy,
  setDamagedAside,
  stageNewestUsableCopy,
} from '@infra/persistence/recovery'
import { PendingDeletions } from '@infra/persistence/stores'
import { loadWorkspace, SqliteWorkspaceRepository } from '@infra/persistence/workspace-repository'
import type { WorkspaceRecord } from '@modules/workspace/ports'

let folder: string
let paths: { database: string; backups: string }
const silent = { info: () => {}, warn: () => {} }

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ze-recovery-'))
  paths = { database: join(folder, 'application.db'), backups: join(folder, 'backups') }
})

afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
})

const record = (name: string): WorkspaceRecord => ({
  groups: [{ id: 'g1', name: 'Social', collapsed: false }],
  accounts: [
    {
      id: 'a1',
      groupId: 'g1',
      siteId: 'facebook',
      name,
      homeUrl: 'https://facebook.com/',
      color: 'blue',
      avatar: { kind: 'initials', text: 'P' },
      neverSleep: false,
      notifications: 'all',
    },
  ],
  settings: DEFAULT_SETTINGS,
  lastAccountId: 'a1',
  tabs: {},
  initialized: true,
})

const open = () => openDatabase(paths.database, { backupsDir: paths.backups })

/** Writes the database with the given account name, makes an automatic copy, and closes it. */
async function saveAndCopy(name: string, clock: () => Date, pendingDeletion?: string): Promise<void> {
  const db = await open()
  new SqliteWorkspaceRepository(db).save(record(name))
  if (pendingDeletion) new PendingDeletions(db).add(pendingDeletion)
  const copies = new AutomaticCopies({ sqlite: db.sqlite, dir: automaticCopiesDir(paths.backups), log: silent, now: clock })
  copies.noteChange()
  await copies.flush()
  db.close()
}

function overwrite(file: string, offset: number, length: number): void {
  const fd = openSync(file, 'r+')
  writeSync(fd, Buffer.alloc(length, 0x5a), 0, length, offset)
  closeSync(fd)
}

async function accountName(db: AppDatabase): Promise<string | undefined> {
  return (await loadWorkspace(db)).accounts[0]?.name
}

const ticking = (start = Date.parse('2026-12-01T08:00:00Z')) => {
  let now = start
  return () => new Date((now += 60_000))
}

describe('damaged settings database', () => {
  it('is reported as damaged (header or inner page) and left unchanged', async () => {
    const db = await open()
    new SqliteWorkspaceRepository(db).save(record('Personal'))
    db.close()
    const healthy = readFileSync(paths.database)

    for (const [offset, length] of [
      [0, 100],
      [8192, 4096],
    ] as const) {
      writeFileSync(paths.database, healthy)
      overwrite(paths.database, offset, length)
      const damaged = readFileSync(paths.database)
      const error = await open().catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(DatabaseError)
      expect((error as DatabaseError).kind).toBe('damaged')
      expect(readFileSync(paths.database).equals(damaged)).toBe(true)
    }
  })

  it('makes verified automatic copies after changes and keeps the newest five', async () => {
    const db = await open()
    new SqliteWorkspaceRepository(db).save(record('Personal'))
    const dir = automaticCopiesDir(paths.backups)
    const copies = new AutomaticCopies({ sqlite: db.sqlite, dir, log: silent, now: ticking() })
    await copies.flush()
    expect(existsSync(dir)).toBe(false)
    for (let index = 0; index < 7; index += 1) {
      copies.noteChange()
      await copies.flush()
    }
    db.close()
    const names = readdirSync(dir)
    expect(names).toHaveLength(5)
    expect(names.every((name) => name.endsWith('.db'))).toBe(true)
    expect(copies.list()[0]).toBe('application-2026-12-01T08-07-00-000Z.db')
    const copy = await openDatabase(join(dir, copies.list()[4]), { backupsDir: join(folder, 'unused') })
    expect(await accountName(copy)).toBe('Personal')
    copy.close()
  })

  it('restores the newest copy that loads, skipping a damaged one and keeping the damaged files', async () => {
    const clock = ticking()
    // The copy lists login data of a deleted account that was still waiting to be removed.
    await saveAndCopy('Older', clock, 'a9')
    await saveAndCopy('Newer', clock)
    const [newest] = listCandidates(paths.backups)
    overwrite(newest.file, 0, 100)

    // After the last copy: a later change, then damage, with a journal left by a crash.
    const db = await open()
    new SqliteWorkspaceRepository(db).save(record('Latest'))
    db.close()
    overwrite(paths.database, 0, 100)
    writeFileSync(`${paths.database}-journal`, 'left over')

    const staged = await stageNewestUsableCopy(paths, silent)
    expect(staged).toMatchObject({ accounts: 1, groups: 1, candidate: { kind: 'automatic' } })
    expect(staged!.candidate.file).not.toBe(newest.file)
    const kept = restoreStagedCopy(staged!, paths)

    expect(readdirSync(kept!).sort()).toEqual(['application.db', 'application.db-journal'])
    expect(existsSync(`${paths.database}-journal`)).toBe(false)
    expect(existsSync(staged!.file)).toBe(false)
    const restored = await open()
    expect(await accountName(restored)).toBe('Older')
    // Pending removals of login data are not replayed from an older copy.
    expect(await new PendingDeletions(restored).list()).toEqual([])
    restored.close()
  })

  it('also offers the copy made before an upgrade, and nothing when no copy loads', async () => {
    const db = await open()
    new SqliteWorkspaceRepository(db).save(record('Upgraded'))
    db.close()
    mkdirSync(paths.backups, { recursive: true })
    const beforeUpgrade = join(paths.backups, 'application-v1-2026-11-30T10-00-00-000Z.db')
    writeFileSync(beforeUpgrade, readFileSync(paths.database))
    overwrite(paths.database, 0, 100)

    const staged = await stageNewestUsableCopy(paths, silent)
    expect(staged?.candidate).toMatchObject({ kind: 'before-upgrade', file: beforeUpgrade })
    rmSync(staged!.file)

    overwrite(beforeUpgrade, 0, 100)
    expect(await stageNewestUsableCopy(paths, silent)).toBeNull()
    expect(existsSync(`${paths.database}.restoring`)).toBe(false)
  })

  it('starts with empty settings on request, keeping the damaged file', async () => {
    const db = await open()
    new SqliteWorkspaceRepository(db).save(record('Personal'))
    db.close()
    overwrite(paths.database, 0, 100)

    const kept = setDamagedAside(paths)
    expect(readdirSync(kept!)).toEqual(['application.db'])
    expect(isDatabaseMissing(paths.database)).toBe(true)
    const fresh = await open()
    expect((await loadWorkspace(fresh)).accounts).toEqual([])
    fresh.close()
  })

  it('treats a missing or empty file as missing', () => {
    expect(isDatabaseMissing(paths.database)).toBe(true)
    writeFileSync(paths.database, '')
    expect(isDatabaseMissing(paths.database)).toBe(true)
    writeFileSync(paths.database, 'x')
    expect(isDatabaseMissing(paths.database)).toBe(false)
  })
})
