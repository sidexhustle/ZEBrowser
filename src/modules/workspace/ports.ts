import type { AccountId, AppSettings, BrowserTab, ClearDataScope, TabId, WorkspaceConfig } from '@core/domain/types'
import type { WindowPlacement } from '@core/domain/window-placement'

/** Minimal description of a tab, enough to (re)create its page. */
export interface TabSeed {
  id: TabId
  url: string
  title: string
}

/** What may make an account unsafe to put to sleep. Unknown activity counts as busy. */
export interface AccountActivity {
  audible: boolean
  /** Camera, microphone or screen sharing was granted to a page of this account. */
  capturing: boolean
  downloading: boolean
  /** A popup window (e.g. a sign-in window) of this account is open. */
  popups: boolean
  /** A tab of this account is shown in its own window. */
  tabWindows: boolean
}

export interface TabWindowOptions {
  /** Where the window was when the app closed (restoring after a restart). */
  placement?: WindowPlacement
  /** Open without taking the focus (restoring after a restart). */
  background?: boolean
}

/**
 * Live web pages. Implemented with Electron WebContentsViews in the app and with fakes in tests.
 * Every account's pages use that account's own persistent session.
 */
export interface BrowserEngine {
  createTab(accountId: AccountId, tab: TabSeed): void
  closeTab(tabId: TabId): void
  navigate(tabId: TabId, url: string): void
  goBack(tabId: TabId): void
  goForward(tabId: TabId): void
  reload(tabId: TabId): void
  stop(tabId: TabId): void
  /** Shows this tab's page in the main window's content area; null shows no page. */
  showTab(tabId: TabId | null): void
  /** Moves the tab's live page into its own window. */
  openTabWindow(accountId: AccountId, tabId: TabId, options: TabWindowOptions): void
  /** Moves the page of a tab shown in its own window back into the main window and closes that window. */
  closeTabWindow(tabId: TabId): void
  /** Closes all pages, popups and tab windows of an account. Its login session stays on disk. */
  discardAccount(accountId: AccountId): void
  /** Deletes the account's local login data (cookies, storage, cache). Its pages are already closed. */
  deleteAccountData(accountId: AccountId): void
  /**
   * Clears an existing account's website data: 'cache' keeps its logins; 'everything' removes
   * cookies, storage and cache (signing it out) and closes its popups. Its pages stay open.
   */
  clearAccountData(accountId: AccountId, scope: ClearDataScope): Promise<void>
  activity(accountId: AccountId): AccountActivity
}

/** Page events reported by the engine. */
export interface EngineEvents {
  tabChanged(tabId: TabId, patch: Partial<Omit<BrowserTab, 'id'>>): void
  /** A page opened a link in a new tab; the engine already created and loads its page. */
  tabOpenedByPage(openerTabId: TabId, tab: TabSeed, background: boolean): void
  /** A page closed itself (window.close()). */
  tabClosedByPage(tabId: TabId): void
  /** The user closed the window of a tab shown in its own window; its page is back in the main window. */
  tabWindowClosed(tabId: TabId): void
}

export interface StoredTabs {
  tabs: TabSeed[]
  activeTabId: TabId | null
}

/** Everything that is saved between launches (never login data). */
export interface WorkspaceRecord extends WorkspaceConfig {
  lastAccountId: AccountId | null
  tabs: Record<AccountId, StoredTabs>
  /** False until the user has created or imported a workspace (shows the welcome screen). */
  initialized: boolean
}

export interface WorkspaceRepository {
  /** Saves atomically: either the whole record is stored or nothing changes. */
  save(record: WorkspaceRecord): void
}

export interface Clock {
  now(): number
}

export type IdGenerator = (prefix: 'acc' | 'grp' | 'tab') => string

export type SettingsListener = (settings: AppSettings, previous: AppSettings) => void
