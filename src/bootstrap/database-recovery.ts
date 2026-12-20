import { dialog, shell } from 'electron'
import { DatabaseError, openDatabase, type AppDatabase } from '@infra/persistence/database'
import {
  discardStagedCopy,
  isDatabaseMissing,
  restoreStagedCopy,
  setDamagedAside,
  stageNewestUsableCopy,
  type StagedCopy,
} from '@infra/persistence/recovery'
import type { DataPaths } from '@infra/platform/data-paths'
import type { Logger } from '@infra/platform/logger'

export const RECOVERY_CHOICES = ['restore', 'fresh', 'open-folder', 'quit'] as const
export type RecoveryChoice = (typeof RECOVERY_CHOICES)[number]

export interface RecoveryQuestion {
  problem: 'damaged' | 'missing'
  /** Newest copy that was verified to load completely, if any. */
  staged: StagedCopy | null
}

/**
 * Opens the settings database. If it is damaged, or missing while copies exist, the user decides
 * whether to restore the newest usable copy; the app never silently starts empty over lost
 * settings. Returns null if the user chose not to continue.
 */
export async function openSettingsDatabase(
  paths: DataPaths,
  log: Logger,
  ask: (question: RecoveryQuestion) => RecoveryChoice,
): Promise<AppDatabase | null> {
  const open = () => openDatabase(paths.database, { backupsDir: paths.backups, log: (message) => log.info(message) })
  let problem: RecoveryQuestion['problem']
  if (isDatabaseMissing(paths.database)) {
    problem = 'missing'
  } else {
    try {
      return await open()
    } catch (error) {
      if (!(error instanceof DatabaseError) || error.kind !== 'damaged') throw error
      log.error('the settings database is damaged', error)
      problem = 'damaged'
    }
  }

  const staged = await stageNewestUsableCopy(paths, log)
  // A first start (or a deliberately removed file without copies) simply starts empty.
  if (problem === 'missing' && !staged) return open()

  const choice = ask({ problem, staged })
  log.info(`settings ${problem}; chosen: ${choice}`)
  if (choice === 'restore' && staged) {
    const kept = restoreStagedCopy(staged, paths)
    log.info(`settings restored from ${staged.candidate.file}${kept ? `; previous files kept in ${kept}` : ''}`)
    return open()
  }
  if (staged) discardStagedCopy(staged)
  if (choice === 'fresh') {
    const kept = setDamagedAside(paths)
    log.info(`starting with empty settings${kept ? `; previous files kept in ${kept}` : ''}`)
    return open()
  }
  if (choice === 'open-folder') await shell.openPath(paths.root)
  return null
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** Native question shown before the main window exists. */
export function askWithDialog({ problem, staged }: RecoveryQuestion): RecoveryChoice {
  const damaged = problem === 'damaged'
  if (staged) {
    const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(staged.candidate.takenAt)
    const response = dialog.showMessageBoxSync({
      type: 'warning',
      title: 'ZE Browser',
      message: damaged ? 'Your settings could not be read' : 'Your settings were not found',
      detail: [
        `${damaged ? 'The settings file is damaged.' : 'The settings file is missing.'} ZE Browser can restore the copy saved on ${when} (${plural(staged.accounts, 'account')}, ${plural(staged.groups, 'group')}). Changes made after that time are lost.`,
        `Website sign-ins are stored separately and are not affected.${damaged ? ' The damaged file is kept in the backups\\damaged folder.' : ''}`,
      ].join('\n\n'),
      buttons: ['Restore this copy', 'Start with empty settings', 'Quit'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    })
    return (['restore', 'fresh', 'quit'] as const)[response] ?? 'quit'
  }
  const response = dialog.showMessageBoxSync({
    type: 'error',
    title: 'ZE Browser',
    message: 'Your settings could not be read',
    detail:
      'The settings file is damaged and no usable copy was found.\n\nStart with empty settings to continue; the damaged file is kept in the backups\\damaged folder. You can then import a configuration backup in Settings › Backup and restore. Website sign-ins of imported accounts are kept.',
    buttons: ['Start with empty settings', 'Open data folder', 'Quit'],
    defaultId: 2,
    cancelId: 2,
    noLink: true,
  })
  return (['fresh', 'open-folder', 'quit'] as const)[response] ?? 'quit'
}
