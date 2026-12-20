import { createContext, useContext, useMemo } from 'react'
import type { Account, AccountSession, BrowserTab, TabId } from '@core/domain/types'
import { useAccount, useSession } from './selectors'
import { useWorkspace } from './workspace-store'

/** The tab a tab window shows (its account and tab never change while the window is open). */
export interface FixedPageTarget {
  accountId: string
  tabId: TabId
}

const PageTargetContext = createContext<FixedPageTarget | null>(null)

/** Inside a tab window: toolbar controls act on its tab instead of the main window's selection. */
export const PageTargetProvider = PageTargetContext.Provider

/** The tab of the tab window this is rendered in, or null in the main window. */
export function useFixedPageTarget(): FixedPageTarget | null {
  return useContext(PageTargetContext)
}

export interface PageTarget {
  account: Account | undefined
  session: AccountSession | undefined
  tab: BrowserTab | undefined
  /** Rendered in a tab window (which shows exactly this tab). */
  inTabWindow: boolean
  /** Main window only: the selected tab is shown in its own window, so its page is not here. */
  elsewhere: boolean
}

/**
 * The page that toolbar controls act on: the tab of a tab window, or — in the main window — the
 * active tab of the active account.
 */
export function usePageTarget(): PageTarget {
  const fixed = useFixedPageTarget()
  const activeAccountId = useWorkspace((state) => state.activeAccountId)
  const accountId = fixed ? fixed.accountId : activeAccountId
  const account = useAccount(accountId)
  const session = useSession(accountId ?? undefined)
  const tabId = fixed ? fixed.tabId : session?.activeTabId
  const tab = useMemo(() => session?.tabs.find((item) => item.id === tabId), [session, tabId])
  return { account, session, tab, inTabWindow: fixed !== null, elsewhere: fixed === null && tab?.detached === true }
}
