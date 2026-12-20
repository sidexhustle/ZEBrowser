import type { Account, AccountId, AccountSession, AppSettings } from '@core/domain/types'
import type { AccountActivity } from '../workspace/ports'

export interface SleepCandidateInput {
  accounts: readonly Account[]
  sessions: Readonly<Record<AccountId, AccountSession>>
  activeAccountId: AccountId | null
  settings: Pick<AppSettings, 'sleepAfterMinutes'>
  now: number
  activity: (accountId: AccountId) => AccountActivity
}

/** Why an account must stay awake right now, or null when it may sleep. */
export function sleepBlocker(activity: AccountActivity): string | null {
  if (activity.audible) return 'playing audio'
  if (activity.capturing) return 'using the camera, microphone or screen sharing'
  if (activity.downloading) return 'downloading a file'
  if (activity.popups) return 'a sign-in or popup window is open'
  if (activity.tabWindows) return 'a tab is open in its own window'
  return null
}

/**
 * Accounts to put to sleep automatically: awake background accounts idle for longer than the
 * configured time that are not marked "never sleep" and have no protected activity.
 */
export function accountsToSleep(input: SleepCandidateInput): AccountId[] {
  const minutes = input.settings.sleepAfterMinutes
  if (minutes <= 0) return []
  const limit = minutes * 60_000
  return input.accounts
    .filter((account) => {
      const session = input.sessions[account.id]
      if (!session || session.sleeping || account.neverSleep || account.id === input.activeAccountId) return false
      if (input.now - session.lastActiveAt < limit) return false
      return sleepBlocker(input.activity(account.id)) === null
    })
    .map((account) => account.id)
}
