import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { openDatabase, timestamp } from './database'
import { loadWorkspace } from './workspace-repository'

/** SQLite journal files that belong to a database file and must move with it. */
const SIDECARS = ['-journal', '-wal', '-shm'] as const
const STAMP = /(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/u

export interface RecoveryPaths {
  /** `data/application.db` */
  database: string
  /** `data/backups` */
  backups: string
}

export interface RecoveryCandidate {
  file: string
  takenAt: Date
  kind: 'automatic' | 'before-upgrade'
}

export interface StagedCopy {
  candidate: RecoveryCandidate
  /** Verified (and if needed upgraded) copy, placed next to the database. */
  file: string
  accounts: number
  groups: number
}

export const automaticCopiesDir = (backups: string): string => join(backups, 'automatic')
export const damagedCopiesDir = (backups: string): string => join(backups, 'damaged')

function stampOf(name: string): Date | null {
  const match = STAMP.exec(name)
  if (!match) return null
  const date = new Date(`${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Copies that could replace the database, newest first: automatic copies and copies made before upgrades. */
export function listCandidates(backups: string): RecoveryCandidate[] {
  const sources = [
    { dir: automaticCopiesDir(backups), kind: 'automatic' as const, pattern: /^application-\d{4}-.*\.db$/u },
    { dir: backups, kind: 'before-upgrade' as const, pattern: /^application-v\d+-.*\.db$/u },
  ]
  const candidates: RecoveryCandidate[] = []
  for (const source of sources) {
    let names: string[]
    try {
      names = readdirSync(source.dir)
    } catch {
      continue
    }
    for (const name of names) {
      const takenAt = source.pattern.test(name) ? stampOf(name) : null
      if (takenAt) candidates.push({ file: join(source.dir, name), takenAt, kind: source.kind })
    }
  }
  return candidates.sort((a, b) => b.takenAt.getTime() - a.takenAt.getTime())
}

/** True if there is no database or only an empty file (SQLite would silently start a new one). */
export function isDatabaseMissing(database: string): boolean {
  try {
    return statSync(database).size === 0
  } catch {
    return true
  }
}

/**
 * Finds the newest copy that opens, upgrades and loads completely, and stages it next to the
 * database (same folder, so the final swap is a single rename). The copies themselves and the
 * database in use are not modified.
 */
export async function stageNewestUsableCopy(
  paths: RecoveryPaths,
  log: { warn(message: string, error?: unknown): void },
): Promise<StagedCopy | null> {
  const staged = `${paths.database}.restoring`
  const checkDir = join(paths.backups, '.restore-check')
  for (const candidate of listCandidates(paths.backups)) {
    removeWithSidecars(staged)
    try {
      copyFileSync(candidate.file, staged)
      const db = await openDatabase(staged, { backupsDir: checkDir })
      try {
        const record = await loadWorkspace(db)
        // A copy may list login data of deleted accounts still to be removed. Replaying that list
        // later could remove login data that is in use again, so the restored copy forgets it
        // (any leftover folders stay on disk and are harmless).
        db.sqlite.exec('DELETE FROM pending_profile_deletions')
        return { candidate, file: staged, accounts: record.accounts.length, groups: record.groups.length }
      } finally {
        db.close()
      }
    } catch (error) {
      log.warn(`the copy ${basename(candidate.file)} cannot be used`, error)
    } finally {
      rmSync(checkDir, { recursive: true, force: true })
    }
  }
  removeWithSidecars(staged)
  return null
}

/**
 * Replaces the damaged or missing database with a staged copy. The old files are copied to
 * backups/damaged first; the database file is never absent (the swap is one rename).
 */
export function restoreStagedCopy(staged: StagedCopy, paths: RecoveryPaths, now = new Date()): string | null {
  const kept = keepDamaged(paths, now)
  // A leftover journal would otherwise be applied to the restored file.
  for (const suffix of SIDECARS) rmSync(`${paths.database}${suffix}`, { force: true })
  renameSync(staged.file, paths.database)
  return kept
}

/** Sets the damaged database aside (kept in backups/damaged) so that a new, empty one is created. */
export function setDamagedAside(paths: RecoveryPaths, now = new Date()): string | null {
  const kept = keepDamaged(paths, now)
  removeWithSidecars(paths.database)
  return kept
}

export function discardStagedCopy(staged: StagedCopy): void {
  removeWithSidecars(staged.file)
}

function keepDamaged(paths: RecoveryPaths, now: Date): string | null {
  const files = [paths.database, ...SIDECARS.map((suffix) => `${paths.database}${suffix}`)].filter((file) => existsSync(file))
  if (files.length === 0) return null
  const folder = join(damagedCopiesDir(paths.backups), timestamp(now))
  mkdirSync(folder, { recursive: true })
  for (const file of files) copyFileSync(file, join(folder, basename(file)))
  return folder
}

function removeWithSidecars(file: string): void {
  for (const path of [file, ...SIDECARS.map((suffix) => `${file}${suffix}`)]) rmSync(path, { force: true })
}
