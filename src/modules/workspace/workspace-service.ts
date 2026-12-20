import { accountCopy } from '@core/domain/account-copy'
import { hostOf, normalizeUrl } from '@core/domain/navigation'
import {
  deleteGroup as deleteGroupPure,
  insertAccountAfter,
  moveAccountToGroup,
  moveAccountWithinGroup,
  moveItem,
  type DeleteGroupMode,
} from '@core/domain/ordering'
import { detectSiteId } from '@core/domain/sites'
import { MAX_TAB_WINDOWS, type WindowPlacement } from '@core/domain/window-placement'
import type {
  Account,
  AccountGroup,
  AccountId,
  AccountSession,
  AppSettings,
  BrowserTab,
  ClearDataScope,
  GroupId,
  TabId,
  WorkspaceConfig,
} from '@core/domain/types'
import type { WorkspaceRuntime } from '@core/ipc/contract'
import { unreadFromTitle } from '../notifications/unread'
import { accountsToSleep } from '../sleep/sleep-policy'
import type {
  BrowserEngine,
  Clock,
  EngineEvents,
  IdGenerator,
  SettingsListener,
  StoredTabs,
  TabSeed,
  TabWindowOptions,
  WorkspaceRecord,
  WorkspaceRepository,
} from './ports'

export type AccountDraft = Omit<Account, 'id' | 'siteId'>

const MAX_CLOSED_TABS = 10

/** A command could not be carried out; the message is shown to the user. */
export class WorkspaceError extends Error {
  override readonly name = 'WorkspaceError'
}

export interface WorkspaceServiceDeps {
  /** The saved workspace, loaded before the service is created. */
  initial: WorkspaceRecord
  engine: BrowserEngine
  repository: WorkspaceRepository
  clock: Clock
  newId: IdGenerator
}

export interface WorkspaceChange {
  /** Groups, accounts or settings changed. */
  config: boolean
  /** Something that is saved between launches changed. */
  persist: boolean
}

/** Accounts in display order: group order, then account order within the group. */
export function orderedAccounts(config: Pick<WorkspaceConfig, 'groups' | 'accounts'>): Account[] {
  return config.groups.flatMap((group) => config.accounts.filter((account) => account.groupId === group.id))
}

function tabFromSeed(seed: TabSeed, state: BrowserTab['state'] = 'ready'): BrowserTab {
  return { id: seed.id, url: seed.url, title: seed.title, state, audible: false, canGoBack: false, canGoForward: false, favicon: null }
}

/**
 * Single source of truth for the workspace: groups, accounts, settings and each account's tabs.
 *
 * Pages are created lazily: an account's pages exist only while it is awake, and within an
 * awake account only tabs that have been shown (or opened by a page) have a live page. Switching
 * to an awake account only changes which page is shown — nothing is reloaded.
 */
export class WorkspaceService implements EngineEvents {
  private groups: AccountGroup[]
  private accounts: Account[]
  private settings: AppSettings
  private readonly sessions = new Map<AccountId, AccountSession>()
  private activeAccountId: AccountId | null
  private initialized: boolean
  private blockedCount = 0
  private configRevision = 1
  /** Tabs that currently have a live page in the engine. */
  private readonly live = new Set<TabId>()
  private readonly tabOwner = new Map<TabId, AccountId>()
  private readonly tabUnread = new Map<TabId, number>()
  /** Last real web address of tabs that currently show "invalid address" (used when reopening). */
  private readonly lastWebUrl = new Map<TabId, string>()
  /** Unread count at the time the user marked the account as read. */
  private readonly acknowledged = new Map<AccountId, number>()
  private shownTab: TabId | null | undefined = undefined
  private readonly changeListeners = new Set<(change: WorkspaceChange) => void>()
  private readonly settingsListeners = new Set<SettingsListener>()
  private dirty = false

  constructor(private readonly deps: WorkspaceServiceDeps) {
    const record = structuredClone(deps.initial)
    this.groups = record.groups
    this.accounts = record.accounts
    this.settings = record.settings
    this.initialized = record.initialized || record.accounts.length > 0
    const now = deps.clock.now()
    for (const account of this.accounts) this.sessions.set(account.id, this.restoreSession(account, record.tabs[account.id], now))
    const ordered = this.ordered()
    const last = ordered.find((account) => account.id === record.lastAccountId)
    this.activeAccountId = (this.settings.startup === 'first-account' ? ordered[0] : (last ?? ordered[0]))?.id ?? null
  }

  // ---------------------------------------------------------------- lifecycle and state

  /** Loads the start-up account (all other accounts stay asleep until selected). */
  start(): void {
    const active = this.activeAccountId
    if (active) this.wake(active)
    this.sync()
    this.emit({ config: false, persist: false })
  }

  onChange(listener: (change: WorkspaceChange) => void): () => void {
    this.changeListeners.add(listener)
    return () => this.changeListeners.delete(listener)
  }

  onSettingsChanged(listener: SettingsListener): () => void {
    this.settingsListeners.add(listener)
    return () => this.settingsListeners.delete(listener)
  }

  getConfigRevision(): number {
    return this.configRevision
  }

  getConfig(): WorkspaceConfig {
    return structuredClone({ groups: this.groups, accounts: this.accounts, settings: this.settings })
  }

  getSettings(): AppSettings {
    return { ...this.settings }
  }

  getRuntime(): WorkspaceRuntime {
    return {
      sessions: structuredClone(Object.fromEntries(this.sessions)),
      activeAccountId: this.activeAccountId,
      blockedCount: this.blockedCount,
      firstLaunch: !this.initialized && this.accounts.length === 0,
    }
  }

  /** Website pop-up notifications: on in the app settings and "Badge and pop-ups" for the account. */
  allowsNotificationPopups(accountId: AccountId): boolean {
    return this.settings.notifications && this.getAccount(accountId)?.notifications === 'all'
  }

  getAccount(accountId: AccountId): Account | undefined {
    return this.accounts.find((account) => account.id === accountId)
  }

  getActiveTab(): { accountId: AccountId; tabId: TabId } | null {
    const accountId = this.activeAccountId
    const tabId = accountId ? this.sessions.get(accountId)?.activeTabId : null
    return accountId && tabId ? { accountId, tabId } : null
  }

  accountOfTab(tabId: TabId): AccountId | undefined {
    return this.tabOwner.get(tabId)
  }

  /** Saves the workspace if anything changed since the last save. */
  saveIfDirty(): void {
    if (!this.dirty) return
    this.dirty = false
    this.deps.repository.save(this.toRecord())
  }

  // ---------------------------------------------------------------- accounts

  /** One click: shows the account's last active tab, waking the account if it was asleep. */
  selectAccount(accountId: AccountId): void {
    this.requireAccount(accountId)
    const now = this.deps.clock.now()
    const previous = this.activeAccountId ? this.sessions.get(this.activeAccountId) : undefined
    if (previous) previous.lastActiveAt = now
    this.activeAccountId = accountId
    this.requireSession(accountId).lastActiveAt = now
    this.wake(accountId)
    this.commit({ persist: true })
  }

  addAccount(draft: AccountDraft): AccountId {
    const homeUrl = this.requireUrl(draft.homeUrl)
    let groupId = draft.groupId
    if (!this.groups.some((group) => group.id === groupId)) groupId = this.groups[0]?.id ?? this.createGroup('Accounts')
    const id = this.deps.newId('acc')
    const account: Account = { ...draft, name: draft.name.trim(), homeUrl, groupId, id, siteId: detectSiteId(homeUrl) }
    this.accounts.push(account)
    this.openNewAccount(account)
    return id
  }

  /**
   * A new account directly below the original, with its website, group, picture and options and a
   * name and colour of its own. It gets a new, empty login session: it starts signed out, without
   * the original's tabs. (Remembered website permissions are copied by the caller.)
   */
  duplicateAccount(accountId: AccountId): AccountId {
    const original = this.requireAccount(accountId)
    const copy = accountCopy(original, this.accounts, this.deps.newId('acc'))
    this.accounts = insertAccountAfter(this.accounts, original.id, copy)
    this.openNewAccount(copy)
    return copy.id
  }

  updateAccount(accountId: AccountId, patch: Partial<AccountDraft>): void {
    const account = this.requireAccount(accountId)
    const next: Account = { ...account, ...patch, id: account.id, siteId: account.siteId }
    if (patch.name !== undefined) {
      next.name = patch.name.trim()
      if (!next.name) throw new WorkspaceError('The account needs a name.')
    }
    if (patch.homeUrl !== undefined) {
      next.homeUrl = this.requireUrl(patch.homeUrl)
      next.siteId = detectSiteId(next.homeUrl)
    }
    if (!this.groups.some((group) => group.id === next.groupId)) throw new WorkspaceError('The selected group no longer exists.')
    this.accounts = this.accounts.map((item) => (item.id === accountId ? next : item))
    this.commit({ config: true, persist: true })
  }

  /** Removes the account and deletes its local login data. */
  deleteAccount(accountId: AccountId): void {
    this.requireAccount(accountId)
    const ordered = this.ordered()
    const index = ordered.findIndex((account) => account.id === accountId)
    const fallback = ordered[index + 1] ?? ordered[index - 1]
    this.removeAccounts([accountId])
    if (this.activeAccountId === null && fallback) this.activateAfterRemoval(fallback.id)
    this.commit({ config: true, persist: true })
  }

  moveAccount(accountId: AccountId, delta: -1 | 1): void {
    this.requireAccount(accountId)
    this.accounts = moveAccountWithinGroup(this.accounts, accountId, delta)
    this.commit({ config: true, persist: true })
  }

  moveAccountToGroup(accountId: AccountId, groupId: GroupId): void {
    this.requireAccount(accountId)
    this.requireGroup(groupId)
    this.accounts = moveAccountToGroup(this.accounts, accountId, groupId)
    this.commit({ config: true, persist: true })
  }

  /** Discards the account's pages to free memory; it stays signed in and wakes when selected. */
  sleepAccount(accountId: AccountId): void {
    const session = this.requireSession(accountId)
    if (accountId === this.activeAccountId || session.sleeping) return
    this.deps.engine.discardAccount(accountId)
    for (const tab of session.tabs) {
      this.live.delete(tab.id)
      tab.audible = false
      delete tab.detached
    }
    session.sleeping = true
    session.waking = false
    this.commit({ persist: false })
  }

  /** "Put background accounts to sleep": accounts with a tab in its own window are in use and stay awake. */
  sleepAllBackground(): void {
    for (const account of this.accounts) if (!account.neverSleep && !this.hasTabWindow(account.id)) this.sleepAccount(account.id)
  }

  /** Puts idle background accounts to sleep (see sleep policy); returns the accounts put to sleep. */
  sleepIdleAccounts(): AccountId[] {
    const ids = accountsToSleep({
      accounts: this.accounts,
      sessions: Object.fromEntries(this.sessions),
      activeAccountId: this.activeAccountId,
      settings: this.settings,
      now: this.deps.clock.now(),
      activity: (accountId) => this.deps.engine.activity(accountId),
    })
    for (const id of ids) this.sleepAccount(id)
    return ids
  }

  /**
   * Clears the account's website data without deleting the account, its tabs or its settings.
   * After signing out ('everything') its open pages reload so they show the signed-out state.
   */
  async clearAccountData(accountId: AccountId, scope: ClearDataScope): Promise<void> {
    this.requireAccount(accountId)
    await this.deps.engine.clearAccountData(accountId, scope)
    const session = this.sessions.get(accountId)
    if (scope !== 'everything' || !session) return
    for (const tab of session.tabs) if (this.live.has(tab.id) && tab.state !== 'invalid-url') this.reload(accountId, tab.id)
  }

  markRead(accountId: AccountId): void {
    const session = this.requireSession(accountId)
    this.acknowledged.set(accountId, this.rawUnread(session))
    session.unread = 0
    session.activity = false
    this.commit({ persist: false })
  }

  // ---------------------------------------------------------------- groups

  addGroup(name: string): GroupId {
    const id = this.createGroup(name)
    this.commit({ config: true, persist: true })
    return id
  }

  renameGroup(groupId: GroupId, name: string): void {
    this.requireGroup(groupId)
    const trimmed = name.trim()
    if (!trimmed) return
    this.groups = this.groups.map((group) => (group.id === groupId ? { ...group, name: trimmed } : group))
    this.commit({ config: true, persist: true })
  }

  toggleGroup(groupId: GroupId): void {
    this.requireGroup(groupId)
    this.groups = this.groups.map((group) => (group.id === groupId ? { ...group, collapsed: !group.collapsed } : group))
    this.commit({ config: true, persist: true })
  }

  moveGroup(groupId: GroupId, delta: -1 | 1): void {
    this.requireGroup(groupId)
    this.groups = moveItem(
      this.groups,
      this.groups.findIndex((group) => group.id === groupId),
      delta,
    )
    this.commit({ config: true, persist: true })
  }

  deleteGroup(groupId: GroupId, mode: DeleteGroupMode): void {
    this.requireGroup(groupId)
    if (mode.kind === 'move-accounts') {
      if (mode.targetGroupId === groupId) throw new WorkspaceError('Choose another group for the accounts.')
      this.requireGroup(mode.targetGroupId)
    }
    const result = deleteGroupPure(this.groups, this.accounts, groupId, mode)
    this.removeAccounts(result.removedAccountIds)
    this.groups = result.groups
    this.accounts = result.accounts.filter((account) => this.sessions.has(account.id))
    if (this.activeAccountId === null) {
      const first = this.ordered()[0]
      if (first) this.activateAfterRemoval(first.id)
    }
    this.commit({ config: true, persist: true })
  }

  // ---------------------------------------------------------------- settings and import

  updateSettings(patch: Partial<AppSettings>): void {
    const previous = this.settings
    this.settings = { ...previous, ...patch }
    this.commit({ config: true, persist: true })
    for (const listener of this.settingsListeners) listener(this.settings, previous)
  }

  /**
   * Replaces groups, accounts and settings with a validated and confirmed backup. Accounts that
   * exist on this computer (same id) keep their login session; accounts that are not in the
   * backup are removed together with their local login data.
   */
  /**
   * Replaces groups, accounts and settings. Accounts that are new here open `tabs` (addresses from a
   * backup) or their home page; accounts already here keep their tabs and stay signed in.
   */
  importConfig(config: WorkspaceConfig, tabs: Record<AccountId, { tabs: { url: string; title: string }[]; active: number }> = {}): void {
    const keep = new Set(config.accounts.map((account) => account.id))
    this.removeAccounts(this.accounts.filter((account) => !keep.has(account.id)).map((account) => account.id))
    const previousSettings = this.settings
    const now = this.deps.clock.now()
    this.groups = structuredClone(config.groups)
    this.accounts = structuredClone(config.accounts)
    this.settings = structuredClone(config.settings)
    for (const account of this.accounts) {
      if (this.sessions.has(account.id)) continue
      const restored = tabs[account.id]?.tabs.flatMap((tab) => {
        const url = normalizeUrl(tab.url)
        return url ? [{ id: this.deps.newId('tab'), url, title: tab.title || hostOf(url) }] : []
      })
      const stored = restored?.length
        ? { tabs: restored, activeTabId: restored[Math.min(tabs[account.id].active, restored.length - 1)]?.id ?? null }
        : undefined
      this.sessions.set(account.id, this.restoreSession(account, stored, now))
    }
    this.initialized = true
    if (this.activeAccountId === null || !keep.has(this.activeAccountId)) {
      const first = this.ordered()[0]
      this.activeAccountId = null
      if (first) this.activateAfterRemoval(first.id)
    }
    this.commit({ config: true, persist: true })
    for (const listener of this.settingsListeners) listener(this.settings, previousSettings)
  }

  addBlocked(count: number): void {
    this.blockedCount += count
    this.emit({ config: false, persist: false })
  }

  // ---------------------------------------------------------------- tabs

  selectTab(accountId: AccountId, tabId: TabId): void {
    const session = this.requireSession(accountId)
    if (!session.tabs.some((tab) => tab.id === tabId)) return
    session.activeTabId = tabId
    this.commit({ persist: true })
  }

  openTab(accountId: AccountId, url?: string, options: { background?: boolean; title?: string } = {}): TabId {
    const account = this.requireAccount(accountId)
    const session = this.requireSession(accountId)
    const target = url === undefined ? account.homeUrl : this.requireUrl(url)
    const tab = tabFromSeed({ id: this.deps.newId('tab'), url: target, title: options.title ?? hostOf(target) }, 'loading')
    session.tabs.push(tab)
    this.tabOwner.set(tab.id, accountId)
    if (!options.background || !session.activeTabId) session.activeTabId = tab.id
    if (session.sleeping) this.wake(accountId)
    this.ensureLive(accountId, tab)
    this.commit({ persist: true })
    return tab.id
  }

  closeTab(accountId: AccountId, tabId: TabId): void {
    const session = this.requireSession(accountId)
    const index = session.tabs.findIndex((tab) => tab.id === tabId)
    if (index < 0) return
    const [tab] = session.tabs.splice(index, 1)
    const reopenUrl = tab.state === 'invalid-url' ? this.lastWebUrl.get(tabId) : tab.url
    this.forgetTab(tabId)
    if (session.activeTabId === tabId) session.activeTabId = (session.tabs[index] ?? session.tabs[index - 1])?.id ?? null
    if (reopenUrl) session.closedTabs = [{ id: tab.id, url: reopenUrl, title: tab.title }, ...session.closedTabs].slice(0, MAX_CLOSED_TABS)
    this.refreshUnread(accountId)
    this.commit({ persist: true })
  }

  /**
   * Closes the account's tabs left or right of a tab, nearest last so that Ctrl+Shift+T reopens the
   * nearest first. The given tab is shown if the shown tab was among them.
   */
  closeTabsBeside(accountId: AccountId, tabId: TabId, side: 'left' | 'right'): void {
    const session = this.requireSession(accountId)
    const index = session.tabs.findIndex((tab) => tab.id === tabId)
    if (index < 0) return
    const closing = side === 'left' ? session.tabs.slice(0, index) : session.tabs.slice(index + 1).reverse()
    const shownClosed = closing.some((tab) => tab.id === session.activeTabId)
    for (const tab of closing) this.closeTab(accountId, tab.id)
    if (shownClosed) this.selectTab(accountId, tabId)
  }

  reopenClosedTab(accountId: AccountId): void {
    const session = this.requireSession(accountId)
    const [closed, ...rest] = session.closedTabs
    if (!closed) return
    session.closedTabs = rest
    this.openTab(accountId, closed.url, { title: closed.title })
  }

  navigate(accountId: AccountId, tabId: TabId, input: string): void {
    const tab = this.requireTab(accountId, tabId)
    const url = normalizeUrl(input)
    if (!url) {
      if (tab.state !== 'invalid-url' && normalizeUrl(tab.url)) this.lastWebUrl.set(tabId, tab.url)
      Object.assign(tab, { url: input.trim(), title: 'Invalid address', state: 'invalid-url', audible: false, error: undefined })
      this.commit({ persist: false })
      return
    }
    Object.assign(tab, { url, title: hostOf(url), state: 'loading', error: undefined })
    if (this.live.has(tabId)) this.deps.engine.navigate(tabId, url)
    else this.ensureLive(accountId, tab)
    this.commit({ persist: true })
  }

  goBack(accountId: AccountId, tabId: TabId): void {
    this.withLivePage(accountId, tabId, () => this.deps.engine.goBack(tabId))
  }

  goForward(accountId: AccountId, tabId: TabId): void {
    this.withLivePage(accountId, tabId, () => this.deps.engine.goForward(tabId))
  }

  reload(accountId: AccountId, tabId: TabId): void {
    const tab = this.requireTab(accountId, tabId)
    if (tab.state === 'invalid-url') return
    tab.state = 'loading'
    tab.error = undefined
    if (this.live.has(tabId)) this.deps.engine.reload(tabId)
    else this.ensureLive(accountId, tab)
    this.commit({ persist: false })
  }

  stop(accountId: AccountId, tabId: TabId): void {
    this.withLivePage(accountId, tabId, () => this.deps.engine.stop(tabId))
  }

  goHome(accountId: AccountId, tabId: TabId): void {
    this.navigate(accountId, tabId, this.requireAccount(accountId).homeUrl)
  }

  // ---------------------------------------------------------------- tab windows

  /** Moves a tab into its own window; the main window shows the account's nearest other tab. */
  openTabWindow(accountId: AccountId, tabId: TabId): void {
    this.detach(accountId, tabId, {})
    this.commit({ persist: true })
  }

  /**
   * Reopens the tab windows that were open when the app closed, in one change (before start-up).
   * Windows of tabs that no longer exist are skipped; returns the problems of the others.
   */
  restoreTabWindows(windows: readonly { accountId: AccountId; tabId: TabId; placement: WindowPlacement }[]): unknown[] {
    const problems: unknown[] = []
    for (const window of windows) {
      if (this.tabOwner.get(window.tabId) !== window.accountId) continue
      try {
        this.detach(window.accountId, window.tabId, { placement: window.placement, background: true })
      } catch (error) {
        problems.push(error)
      }
    }
    if (windows.length > 0) this.commit({ persist: true })
    return problems
  }

  /** Moves a tab shown in its own window back into the main window and shows it there. */
  returnTabToMainWindow(accountId: AccountId, tabId: TabId): void {
    const session = this.requireSession(accountId)
    const tab = this.requireTab(accountId, tabId)
    if (tab.detached) {
      delete tab.detached
      this.deps.engine.closeTabWindow(tabId)
    }
    const now = this.deps.clock.now()
    const previous = this.activeAccountId ? this.sessions.get(this.activeAccountId) : undefined
    if (previous) previous.lastActiveAt = now
    this.activeAccountId = accountId
    session.activeTabId = tabId
    session.lastActiveAt = now
    this.wake(accountId)
    this.commit({ persist: true })
  }

  /** The tab is shown in its own window. */
  isInTabWindow(tabId: TabId): boolean {
    const accountId = this.tabOwner.get(tabId)
    return Boolean(accountId && this.sessions.get(accountId)?.tabs.some((tab) => tab.id === tabId && tab.detached))
  }

  // ---------------------------------------------------------------- engine events

  tabChanged(tabId: TabId, patch: Partial<Omit<BrowserTab, 'id'>>): void {
    const accountId = this.tabOwner.get(tabId)
    const session = accountId ? this.sessions.get(accountId) : undefined
    const tab = session?.tabs.find((item) => item.id === tabId)
    if (!accountId || !session || !tab) return
    const persist = (patch.url !== undefined && patch.url !== tab.url) || (patch.title !== undefined && patch.title !== tab.title)
    Object.assign(tab, patch)
    if (patch.title !== undefined) {
      this.tabUnread.set(tabId, unreadFromTitle(patch.title))
      this.refreshUnread(accountId)
    }
    this.commit({ persist })
  }

  tabOpenedByPage(openerTabId: TabId, seed: TabSeed, background: boolean): void {
    const accountId = this.tabOwner.get(openerTabId)
    const session = accountId ? this.sessions.get(accountId) : undefined
    if (!accountId || !session) {
      this.deps.engine.closeTab(seed.id)
      return
    }
    const openerIndex = session.tabs.findIndex((tab) => tab.id === openerTabId)
    const opener = session.tabs[openerIndex]
    session.tabs.splice(openerIndex + 1, 0, tabFromSeed(seed, 'loading'))
    this.tabOwner.set(seed.id, accountId)
    this.live.add(seed.id)
    if (!background) {
      session.activeTabId = seed.id
      // Opened from a tab window: new tabs open in the main window, which shows this one.
      if (opener?.detached && this.activeAccountId !== accountId) {
        const now = this.deps.clock.now()
        const previous = this.activeAccountId ? this.sessions.get(this.activeAccountId) : undefined
        if (previous) previous.lastActiveAt = now
        this.activeAccountId = accountId
        session.lastActiveAt = now
      }
    }
    this.commit({ persist: true })
  }

  tabClosedByPage(tabId: TabId): void {
    const accountId = this.tabOwner.get(tabId)
    if (accountId) this.closeTab(accountId, tabId)
  }

  tabWindowClosed(tabId: TabId): void {
    const accountId = this.tabOwner.get(tabId)
    const session = accountId ? this.sessions.get(accountId) : undefined
    const tab = session?.tabs.find((item) => item.id === tabId)
    if (!session || !tab?.detached) return
    delete tab.detached
    // Back in the main window: it counts as just used, so it is not put to sleep right away.
    session.lastActiveAt = this.deps.clock.now()
    this.commit({ persist: false })
  }

  // ---------------------------------------------------------------- internals

  private commit(change: Partial<WorkspaceChange>): void {
    this.sync()
    this.emit({ config: change.config ?? false, persist: change.persist ?? false })
  }

  private emit(change: WorkspaceChange): void {
    if (change.config) this.configRevision += 1
    if (change.persist || change.config) this.dirty = true
    for (const listener of this.changeListeners) listener(change)
  }

  /**
   * Makes sure the active account's active tab has a page and is the one shown in the main window.
   * A tab shown in its own window is never shown in the main window as well.
   */
  private sync(): void {
    const accountId = this.activeAccountId
    const session = accountId ? this.sessions.get(accountId) : undefined
    let shown: TabId | null = null
    if (accountId && session && !session.sleeping && session.activeTabId) {
      const tab = session.tabs.find((item) => item.id === session.activeTabId)
      if (tab && !tab.detached) {
        this.ensureLive(accountId, tab)
        if (this.live.has(tab.id)) shown = tab.id
      }
    }
    if (shown !== this.shownTab) {
      this.shownTab = shown
      this.deps.engine.showTab(shown)
    }
  }

  private wake(accountId: AccountId): void {
    const session = this.requireSession(accountId)
    if (!session.sleeping) return
    session.sleeping = false
    session.waking = false
    const tab = session.tabs.find((item) => item.id === session.activeTabId)
    if (tab) this.ensureLive(accountId, tab)
  }

  private ensureLive(accountId: AccountId, tab: BrowserTab): void {
    if (this.live.has(tab.id) || !normalizeUrl(tab.url)) return
    this.tabOwner.set(tab.id, accountId)
    this.live.add(tab.id)
    tab.state = 'loading'
    tab.error = undefined
    this.deps.engine.createTab(accountId, { id: tab.id, url: tab.url, title: tab.title })
  }

  /**
   * Gives the tab a page (waking a sleeping account for this tab only), opens its window and only
   * then marks it as detached, so a failure leaves everything as it was. The main window moves on
   * to the nearest tab that is not in a window of its own.
   */
  private detach(accountId: AccountId, tabId: TabId, options: TabWindowOptions): void {
    const session = this.requireSession(accountId)
    const tab = this.requireTab(accountId, tabId)
    if (tab.detached) return
    if (tab.state === 'invalid-url') throw new WorkspaceError('Enter a web address in this tab before moving it to a new window.')
    if (this.tabWindowCount() >= MAX_TAB_WINDOWS) {
      throw new WorkspaceError(`At most ${MAX_TAB_WINDOWS} tabs can have their own window. Move one back first.`)
    }
    const wasSleeping = session.sleeping
    session.sleeping = false
    session.waking = false
    this.ensureLive(accountId, tab)
    if (!this.live.has(tabId)) {
      session.sleeping = wasSleeping
      throw new WorkspaceError('This tab cannot be moved to a new window.')
    }
    this.deps.engine.openTabWindow(accountId, tabId, options)
    tab.detached = true
    if (session.activeTabId === tabId) {
      const index = session.tabs.indexOf(tab)
      const next = [...session.tabs.slice(index + 1), ...session.tabs.slice(0, index).reverse()].find((item) => !item.detached)
      if (next) session.activeTabId = next.id
    }
  }

  private hasTabWindow(accountId: AccountId): boolean {
    return this.sessions.get(accountId)?.tabs.some((tab) => tab.detached) ?? false
  }

  private tabWindowCount(): number {
    let count = 0
    for (const session of this.sessions.values()) count += session.tabs.filter((tab) => tab.detached).length
    return count
  }

  private withLivePage(accountId: AccountId, tabId: TabId, action: () => void): void {
    this.requireTab(accountId, tabId)
    if (this.live.has(tabId)) action()
  }

  private forgetTab(tabId: TabId): void {
    if (this.live.delete(tabId)) this.deps.engine.closeTab(tabId)
    this.tabOwner.delete(tabId)
    this.tabUnread.delete(tabId)
    this.lastWebUrl.delete(tabId)
    if (this.shownTab === tabId) this.shownTab = undefined
  }

  private removeAccounts(ids: readonly AccountId[]): void {
    if (ids.length === 0) return
    const removed = new Set(ids)
    for (const id of ids) {
      const session = this.sessions.get(id)
      this.deps.engine.discardAccount(id)
      for (const tab of session?.tabs ?? []) {
        this.live.delete(tab.id)
        this.tabOwner.delete(tab.id)
        this.tabUnread.delete(tab.id)
      }
      this.sessions.delete(id)
      this.acknowledged.delete(id)
      this.deps.engine.deleteAccountData(id)
    }
    this.accounts = this.accounts.filter((account) => !removed.has(account.id))
    if (this.activeAccountId && removed.has(this.activeAccountId)) this.activeAccountId = null
    this.shownTab = undefined
  }

  private activateAfterRemoval(accountId: AccountId): void {
    this.activeAccountId = accountId
    this.requireSession(accountId).lastActiveAt = this.deps.clock.now()
    this.wake(accountId)
  }

  private createGroup(name: string): GroupId {
    const id = this.deps.newId('grp')
    this.groups.push({ id, name: name.trim() || 'New group', collapsed: false })
    return id
  }

  private ordered(): Account[] {
    return orderedAccounts({ groups: this.groups, accounts: this.accounts })
  }

  private rawUnread(session: AccountSession): number {
    return Math.max(0, ...session.tabs.map((tab) => this.tabUnread.get(tab.id) ?? 0))
  }

  private refreshUnread(accountId: AccountId): void {
    const session = this.sessions.get(accountId)
    const account = this.getAccount(accountId)
    if (!session || !account) return
    const raw = this.rawUnread(session)
    const acknowledged = this.acknowledged.get(accountId) ?? 0
    if (raw < acknowledged) this.acknowledged.set(accountId, raw)
    session.unread = account.notifications === 'off' || raw <= acknowledged ? 0 : raw
  }

  /** Activates a just-created account and opens its home page (its session has one tab). */
  private openNewAccount(account: Account): void {
    const now = this.deps.clock.now()
    this.sessions.set(account.id, this.newSession(account, now))
    const previous = this.activeAccountId ? this.sessions.get(this.activeAccountId) : undefined
    if (previous) previous.lastActiveAt = now
    this.activeAccountId = account.id
    this.initialized = true
    this.wake(account.id)
    this.commit({ config: true, persist: true })
  }

  private newSession(account: Account, now: number): AccountSession {
    const tab = tabFromSeed({ id: this.deps.newId('tab'), url: account.homeUrl, title: hostOf(account.homeUrl) })
    this.tabOwner.set(tab.id, account.id)
    return {
      accountId: account.id,
      sleeping: false,
      waking: false,
      tabs: [tab],
      activeTabId: tab.id,
      closedTabs: [],
      unread: 0,
      activity: false,
      lastActiveAt: now,
    }
  }

  private restoreSession(account: Account, stored: StoredTabs | undefined, now: number): AccountSession {
    const seeds = stored?.tabs.length ? stored.tabs : [{ id: this.deps.newId('tab'), url: account.homeUrl, title: hostOf(account.homeUrl) }]
    const tabs = seeds.map((seed) => tabFromSeed(seed))
    for (const tab of tabs) this.tabOwner.set(tab.id, account.id)
    const activeTabId = tabs.some((tab) => tab.id === stored?.activeTabId) ? (stored?.activeTabId ?? null) : (tabs[0]?.id ?? null)
    return {
      accountId: account.id,
      sleeping: true,
      waking: false,
      tabs,
      activeTabId,
      closedTabs: [],
      unread: 0,
      activity: false,
      lastActiveAt: now,
    }
  }

  private toRecord(): WorkspaceRecord {
    const tabs: Record<AccountId, StoredTabs> = {}
    for (const [accountId, session] of this.sessions) {
      const saved = session.tabs.filter((tab) => tab.state !== 'invalid-url' && normalizeUrl(tab.url))
      tabs[accountId] = {
        tabs: saved.map((tab) => ({ id: tab.id, url: tab.url, title: tab.title })),
        activeTabId: saved.some((tab) => tab.id === session.activeTabId) ? session.activeTabId : (saved[0]?.id ?? null),
      }
    }
    return { ...this.getConfig(), lastAccountId: this.activeAccountId, tabs, initialized: this.initialized }
  }

  private requireUrl(input: string): string {
    const url = normalizeUrl(input)
    if (!url) throw new WorkspaceError(`“${input.trim()}” is not a valid web address.`)
    return url
  }

  private requireAccount(accountId: AccountId): Account {
    const account = this.getAccount(accountId)
    if (!account) throw new WorkspaceError('This account no longer exists.')
    return account
  }

  private requireSession(accountId: AccountId): AccountSession {
    const session = this.sessions.get(accountId)
    if (!session) throw new WorkspaceError('This account no longer exists.')
    return session
  }

  private requireGroup(groupId: GroupId): AccountGroup {
    const group = this.groups.find((item) => item.id === groupId)
    if (!group) throw new WorkspaceError('This group no longer exists.')
    return group
  }

  private requireTab(accountId: AccountId, tabId: TabId): BrowserTab {
    const tab = this.requireSession(accountId).tabs.find((item) => item.id === tabId)
    if (!tab) throw new WorkspaceError('This tab is already closed.')
    return tab
  }
}
