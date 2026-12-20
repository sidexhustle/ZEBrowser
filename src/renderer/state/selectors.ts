import { useMemo } from 'react'
import { avatarText } from '@core/domain/identity'
import type { Account, AccountGroup, AccountId, AccountSession, BrowserTab } from '@core/domain/types'
import { useWorkspace } from './workspace-store'

export interface GroupWithAccounts {
  group: AccountGroup
  accounts: Account[]
}

/** Groups in display order with their accounts (array order defines account order). */
export function useGroupedAccounts(): GroupWithAccounts[] {
  const groups = useWorkspace((state) => state.groups)
  const accounts = useWorkspace((state) => state.accounts)
  return useMemo(
    () => groups.map((group) => ({ group, accounts: accounts.filter((account) => account.groupId === group.id) })),
    [groups, accounts],
  )
}

/** Avatar text per account, disambiguated within each group. */
export function useAvatarTexts(): Map<AccountId, string> {
  const accounts = useWorkspace((state) => state.accounts)
  return useMemo(() => {
    const map = new Map<AccountId, string>()
    for (const account of accounts) {
      map.set(
        account.id,
        avatarText(
          account,
          accounts.filter((other) => other.groupId === account.groupId),
        ),
      )
    }
    return map
  }, [accounts])
}

export function useAccount(accountId: AccountId | null | undefined): Account | undefined {
  const accounts = useWorkspace((state) => state.accounts)
  return useMemo(() => accounts.find((account) => account.id === accountId), [accounts, accountId])
}

export function useActiveAccount(): Account | undefined {
  return useAccount(useWorkspace((state) => state.activeAccountId))
}

export function useSession(accountId: AccountId | undefined): AccountSession | undefined {
  return useWorkspace((state) => (accountId ? state.sessions[accountId] : undefined))
}

export function useActiveTab(session: AccountSession | undefined): BrowserTab | undefined {
  return useMemo(() => session?.tabs.find((tab) => tab.id === session.activeTabId), [session])
}
