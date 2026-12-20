import { useMemo } from 'react'
import { accountIndicators, type AccountIndicators } from '@core/domain/identity'
import { accountSite } from '@core/domain/sites'
import type { Account, SiteProfile, TabId } from '@core/domain/types'
import { useActiveAccount, useSession } from '@/state/selectors'
import { useWorkspace } from '@/state/workspace-store'

export interface AccountItemModel {
  site: SiteProfile
  active: boolean
  indicators: AccountIndicators
  /** Accessible name, e.g. "LinkedIn · Business, 12 unread". */
  label: string
  buttonProps: {
    type: 'button'
    'data-account-id': string
    'aria-current': 'page' | undefined
    'aria-label': string
    onClick: () => void
  }
}

/** Shared behaviour of an account entry: one click selects it. */
export function useAccountItem(account: Account): AccountItemModel {
  const session = useSession(account.id)
  const active = useWorkspace((state) => state.activeAccountId === account.id)
  const notifications = useWorkspace((state) => state.settings.notifications)
  const selectAccount = useWorkspace((state) => state.selectAccount)
  const site = accountSite(account)
  const indicators = accountIndicators(account, session, notifications)
  const label = [
    `${site.name} · ${account.name}`,
    indicators.unread ? `${indicators.unread} unread` : null,
    indicators.sleeping ? 'sleeping' : null,
    indicators.audio === 'playing' ? 'playing audio' : null,
  ]
    .filter(Boolean)
    .join(', ')
  return {
    site,
    active,
    indicators,
    label,
    buttonProps: {
      type: 'button',
      'data-account-id': account.id,
      'aria-current': active ? 'page' : undefined,
      'aria-label': label,
      onClick: () => selectAccount(account.id),
    },
  }
}

export interface GroupSummary {
  unread: number
  activity: boolean
  sleeping: number
}

export function useGroupSummary(accounts: Account[]): GroupSummary {
  const sessions = useWorkspace((state) => state.sessions)
  const notifications = useWorkspace((state) => state.settings.notifications)
  return useMemo(() => {
    let unread = 0
    let activity = false
    let sleeping = 0
    for (const account of accounts) {
      const indicators = accountIndicators(account, sessions[account.id], notifications)
      unread += indicators.unread
      activity ||= indicators.activity
      if (indicators.sleeping) sleeping += 1
    }
    return { unread, activity, sleeping }
  }, [accounts, sessions, notifications])
}

/** Tabs of the active account plus tab commands bound to that account. */
export function useActiveAccountTabs() {
  const account = useActiveAccount()
  const session = useSession(account?.id)
  const selectTab = useWorkspace((state) => state.selectTab)
  const closeTab = useWorkspace((state) => state.closeTab)
  const openTab = useWorkspace((state) => state.openTab)
  return {
    account,
    session,
    tabs: session?.tabs ?? [],
    activeTabId: session?.activeTabId ?? null,
    select: (tabId: TabId) => account && selectTab(account.id, tabId),
    close: (tabId: TabId) => account && closeTab(account.id, tabId),
    open: () => account && openTab(account.id),
  }
}
