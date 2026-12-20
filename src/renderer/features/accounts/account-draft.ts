import type { Account, AccountColor } from '@core/domain/types'
import type { AccountDraft } from '@/state/workspace-store'

export function draftFromAccount(account: Account): AccountDraft {
  return {
    name: account.name,
    homeUrl: account.homeUrl,
    groupId: account.groupId,
    color: account.color,
    avatar: account.avatar,
    icon: account.icon,
    neverSleep: account.neverSleep,
    notifications: account.notifications,
  }
}

export function emptyDraft(groupId: string, color: AccountColor): AccountDraft {
  return { name: '', homeUrl: '', groupId, color, avatar: { kind: 'initials' }, neverSleep: false, notifications: 'all' }
}
