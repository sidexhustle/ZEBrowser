import type { DeleteGroupMode } from '@core/domain/ordering'
import type {
  Account,
  AccountId,
  AppSettings,
  ClearDataScope,
  GroupId,
  PageState,
  TabId,
  WorkspaceConfig,
  WorkspaceSnapshot,
} from '@core/domain/types'

export type AccountDraft = Omit<Account, 'id' | 'siteId'>

/**
 * Everything the UI can ask the workspace to do. In the desktop app the main process carries
 * out the action and pushes the new state; in mock mode the in-browser simulation does.
 * Results arrive through the state, so actions return nothing the UI depends on.
 */
export interface WorkspaceActions {
  /** One click: activates the account, wakes it if sleeping and restores its last tab. */
  selectAccount: (accountId: AccountId) => void
  selectTab: (accountId: AccountId, tabId: TabId) => void
  openTab: (accountId: AccountId, url?: string, options?: { background?: boolean }) => void
  closeTab: (accountId: AccountId, tabId: TabId) => void
  reopenClosedTab: (accountId: AccountId) => void
  navigate: (accountId: AccountId, tabId: TabId, input: string) => void
  goBack: (accountId: AccountId, tabId: TabId) => void
  goForward: (accountId: AccountId, tabId: TabId) => void
  reload: (accountId: AccountId, tabId: TabId) => void
  stop: (accountId: AccountId, tabId: TabId) => void
  goHome: (accountId: AccountId, tabId: TabId) => void

  addAccount: (draft: AccountDraft) => void
  /** A copy directly below the account (its setup; never its login or saved passwords), made active. */
  duplicateAccount: (accountId: AccountId) => void
  updateAccount: (accountId: AccountId, patch: Partial<AccountDraft>) => void
  deleteAccount: (accountId: AccountId) => void
  moveAccount: (accountId: AccountId, delta: -1 | 1) => void
  moveAccountToGroup: (accountId: AccountId, groupId: GroupId) => void

  addGroup: (name: string) => void
  renameGroup: (groupId: GroupId, name: string) => void
  toggleGroup: (groupId: GroupId) => void
  moveGroup: (groupId: GroupId, delta: -1 | 1) => void
  deleteGroup: (groupId: GroupId, mode: DeleteGroupMode) => void

  sleepAccount: (accountId: AccountId) => void
  sleepAllBackground: () => void
  markRead: (accountId: AccountId) => void
  /** Resolves true when the website data was cleared (errors are shown as a toast). */
  clearAccountData: (accountId: AccountId, scope: ClearDataScope) => Promise<boolean>

  updateSettings: (patch: Partial<AppSettings>) => void

  // Mock mode only (no-ops in the desktop app).
  saveScroll: (accountId: AccountId, tabId: TabId, scrollTop: number) => void
  simulatePageState: (accountId: AccountId, tabId: TabId, state: PageState) => void
  simulateNotification: () => void
  sleepIdleAccounts: (now: number) => void
  importConfig: (config: WorkspaceConfig) => void
  loadSample: (dataset: 'default' | 'stress') => void
  resetToFirstLaunch: () => void
}

export interface WorkspaceState extends WorkspaceSnapshot, WorkspaceActions {
  /** No saved workspace yet: the welcome screen is shown. */
  firstLaunch: boolean
  /** The first complete state has arrived (always true in mock mode). */
  ready: boolean
}

/** Accounts in display order (group order, then account order). */
export function orderedAccounts(state: Pick<WorkspaceSnapshot, 'groups' | 'accounts'>): Account[] {
  return state.groups.flatMap((group) => state.accounts.filter((account) => account.groupId === group.id))
}
