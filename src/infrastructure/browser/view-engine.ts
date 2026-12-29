import {
  BrowserWindow,
  WebContentsView,
  screen,
  shell,
  type BrowserWindowConstructorOptions,
  type HandlerDetails,
  type Input,
  type Rectangle,
  type WebContents,
  type WebPreferences,
  type WindowOpenHandlerResponse,
} from 'electron'
import contextMenu from 'electron-context-menu'
import { hostOf, isWebUrl, originOf } from '@core/domain/navigation'
import { isSameSite } from '@core/domain/sign-in'
import { clampPopupBounds, popupFeatureBounds } from '@core/domain/popup-bounds'
import type { AccountId, BrowserTab, ClearDataScope, TabId } from '@core/domain/types'
import type { SavedTabWindow, WindowPlacement } from '@core/domain/window-placement'
import type { FindState, PageSnapshot } from '@core/ipc/contract'
import { isMainWindowOnly, isReservedInPage, matchShortcut, type ShortcutIntent } from '@core/shortcuts'
import type { AccountActivity, BrowserEngine, EngineEvents, TabSeed, TabWindowOptions } from '@modules/workspace/ports'
import { redactUrl, type Logger } from '../platform/logger'
import type { AccountSessions } from './account-sessions'
import { fetchFavicon } from './favicons'

/**
 * A window that shows web pages: the main window (the active tab of the active account) or a tab
 * window (one tab shown in its own window). Each has its own interface, which reports where the
 * page goes, and its own page area, still picture, find session and full screen.
 */
interface Host {
  window: BrowserWindow
  /** The window's own interface (the app's UI). */
  ui: WebContents
  /** Tab whose page this window shows. */
  shown: TabId | null
  bounds: Rectangle | null
  /** The page is hidden because a menu, dialog or the settings page covers it. */
  overlay: boolean
  /** The overlay most recently reported by the UI (the page hides once its picture is taken). */
  overlayRequested: boolean
  /** Increments on every overlay change and page move; a picture taken for an older one is discarded. */
  overlayRun: number
  snapshotShown: boolean
  htmlFullscreen: TabId | null
  find: FindState | null
  /** Tab windows: the tab they show (null for the main window). */
  tab: { tabId: TabId; accountId: AccountId } | null
  /** Closed or being closed: its page is not returned again and its interface is no longer trusted. */
  closing: boolean
}

interface Page {
  tabId: TabId
  accountId: AccountId
  view: WebContentsView
  /** The window the page is in. */
  host: Host
  /** Closed by the app (not by the page itself). */
  closing: boolean
  /** The last main-frame load failed: keep showing the error until the next load. */
  failed: boolean
  /** HTTP status of the shown document (0: none yet). */
  httpStatus: number
  disposeMenu: () => void
}

export interface TabWindowRequest {
  tabId: TabId
  accountId: AccountId
  /** Remembered position, or null for a new window next to the main window. */
  placement: WindowPlacement | null
  /** Tab windows already open (new ones are offset from each other). */
  openWindows: number
}

export interface ViewEngineDeps {
  window: BrowserWindow
  sessions: AccountSessions
  log: Logger
  newTabId: () => TabId
  allowDevTools: boolean
  deleteAccountData: (accountId: AccountId) => void
  clearAccountData: (accountId: AccountId, scope: ClearDataScope) => Promise<void>
  isDownloading: (accountId: AccountId) => boolean
  isCapturing: (accountId: AccountId) => boolean
  /** A page navigated or closed (ends camera/microphone use, drops its prompts). */
  pageReset: (webContentsId: number) => void
  pageGone: (webContentsId: number) => void
  /** A page asked to open another application (mailto: …) through a link opened in a new window. */
  askExternal: (contents: WebContents, accountId: AccountId, url: string) => void
  /** A shortcut pressed in a page, for the interface of the window that shows the page. */
  onIntent: (intent: ShortcutIntent, ui: WebContents) => void
  /** Find, zoom, full screen, popup or tab window state changed. */
  onChange: () => void
  /** A picture of the page shown under a menu or dialog (null when the live page is back), for that window's interface. */
  onSnapshot: (snapshot: PageSnapshot | null, ui: WebContents) => void
  /** Creates the window of a tab shown in its own window, with the app's interface for that tab. */
  createTabWindow: (request: TabWindowRequest) => BrowserWindow
  /** A tab window opened, closed, moved or was resized (its position is remembered). */
  onTabWindowsChanged: () => void
}

/** Longest wait for a page picture before the page is hidden without one. */
const SNAPSHOT_TIMEOUT_MS = 250

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]

/** Readable reasons for common network errors (Chromium net error codes). */
function describeLoadError(code: number, description: string): string {
  switch (code) {
    case -105:
      return 'The website address could not be found.'
    case -106:
      return 'This computer is offline.'
    case -102:
    case -118:
      return 'The website did not respond.'
    case -200:
    case -201:
    case -202:
      return 'The website’s security certificate is not valid, so the connection is not safe.'
    default:
      return `The page could not be loaded (${description}).`
  }
}

function webPreferencesFor(sessions: AccountSessions, accountId: AccountId, allowDevTools: boolean): WebPreferences {
  return {
    session: sessions.get(accountId),
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    navigateOnDragDrop: false,
    safeDialogs: true,
    spellcheck: true,
    devTools: allowDevTools,
  }
}

function newHost(window: BrowserWindow, shown: TabId | null, tab: Host['tab']): Host {
  return {
    window,
    ui: window.webContents,
    shown,
    bounds: null,
    overlay: false,
    overlayRequested: false,
    overlayRun: 0,
    snapshotShown: false,
    htmlFullscreen: null,
    find: null,
    tab,
    closing: false,
  }
}

/**
 * Web pages as Electron WebContentsViews: one per tab, inside the account's own session.
 * The main window shows the active tab of the active account; a tab moved into its own window is
 * shown there. All other loaded pages stay alive but hidden, so switching accounts or tabs is
 * instant and keeps page state. Moving a page between windows keeps it alive too.
 */
export class ViewEngine implements BrowserEngine {
  private events: EngineEvents | null = null
  private readonly pages = new Map<TabId, Page>()
  private readonly main: Host
  /** Open tab windows by the tab they show (a closing window is removed at once). */
  private readonly tabWindows = new Map<TabId, Host>()
  private readonly popups = new Map<AccountId, Set<BrowserWindow>>()
  /** The tab whose page opened each popup (also through nested popups). */
  private readonly popupOwners = new Map<BrowserWindow, TabId>()
  /** The app is quitting: windows close without returning pages, and pages are not reported as closed. */
  private quitting = false

  constructor(private readonly deps: ViewEngineDeps) {
    this.main = newHost(deps.window, null, null)
    deps.window.on('resize', () => this.applyLayout(this.main))
    deps.window.on('leave-full-screen', () => this.leaveWindowFullscreen(this.main))
  }

  setEvents(events: EngineEvents): void {
    this.events = events
  }

  // ------------------------------------------------------------ BrowserEngine

  createTab(accountId: AccountId, tab: TabSeed): void {
    const page = this.addPage(accountId, tab.id, new WebContentsView({ webPreferences: this.webPreferences(accountId) }))
    this.load(page, tab.url)
  }

  closeTab(tabId: TabId): void {
    const page = this.pages.get(tabId)
    if (!page) return
    const host = page.host
    this.removePage(page)
    if (host !== this.main) this.closeQuietly(host)
    if (this.main.shown === tabId) this.main.shown = null
    this.applyLayout(this.main)
  }

  navigate(tabId: TabId, url: string): void {
    const page = this.pages.get(tabId)
    if (page) this.load(page, url)
  }

  goBack(tabId: TabId): void {
    const history = this.pages.get(tabId)?.view.webContents.navigationHistory
    if (history?.canGoBack()) history.goBack()
  }

  goForward(tabId: TabId): void {
    const history = this.pages.get(tabId)?.view.webContents.navigationHistory
    if (history?.canGoForward()) history.goForward()
  }

  reload(tabId: TabId): void {
    const page = this.pages.get(tabId)
    if (!page) return
    page.failed = false
    const contents = page.view.webContents
    // A failed first load has no history entry to reload.
    if (contents.getURL()) contents.reload()
  }

  stop(tabId: TabId): void {
    this.pages.get(tabId)?.view.webContents.stop()
  }

  showTab(tabId: TabId | null): void {
    const main = this.main
    if (main.shown === tabId) return
    if (main.find) this.stopFindIn(main)
    main.shown = tabId
    this.applyLayout(main)
    const page = tabId ? this.pages.get(tabId) : undefined
    if (page?.host === main && !main.window.isDestroyed() && main.window.isFocused() && !main.overlay) page.view.webContents.focus()
    this.deps.onChange()
  }

  openTabWindow(accountId: AccountId, tabId: TabId, options: TabWindowOptions): void {
    const page = this.pages.get(tabId)
    if (!page || page.accountId !== accountId) throw new Error('The tab has no page to move.')
    if (page.host !== this.main) {
      this.focusTabWindow(tabId)
      return
    }
    const window = this.deps.createTabWindow({
      tabId,
      accountId,
      placement: options.placement ?? null,
      openWindows: this.tabWindows.size,
    })
    const host = newHost(window, tabId, { tabId, accountId })
    this.tabWindows.set(tabId, host)
    this.wireTabWindow(host, options)
    this.moveView(page, host)
    this.deps.onChange()
    this.deps.onTabWindowsChanged()
  }

  closeTabWindow(tabId: TabId): void {
    const host = this.tabWindows.get(tabId)
    if (!host) return
    this.retire(host)
    this.returnPage(host)
    if (!host.window.isDestroyed()) host.window.close()
    this.deps.onChange()
    this.deps.onTabWindowsChanged()
  }

  discardAccount(accountId: AccountId): void {
    for (const page of [...this.pages.values()]) {
      if (page.accountId !== accountId) continue
      const host = page.host
      this.removePage(page)
      if (host !== this.main) this.closeQuietly(host)
    }
    for (const popup of this.popups.get(accountId) ?? []) if (!popup.isDestroyed()) popup.close()
    this.popups.delete(accountId)
    if (this.main.shown && !this.pages.has(this.main.shown)) this.main.shown = null
    this.applyLayout(this.main)
  }

  deleteAccountData(accountId: AccountId): void {
    this.deps.deleteAccountData(accountId)
  }

  async clearAccountData(accountId: AccountId, scope: ClearDataScope): Promise<void> {
    if (scope === 'everything') {
      // Sign-in popups would keep showing the old login state.
      for (const popup of this.popups.get(accountId) ?? []) if (!popup.isDestroyed()) popup.close()
      this.popups.delete(accountId)
    }
    await this.deps.clearAccountData(accountId, scope)
  }

  activity(accountId: AccountId): AccountActivity {
    const pages = [...this.pages.values()].filter((page) => page.accountId === accountId)
    return {
      audible: pages.some((page) => !page.view.webContents.isDestroyed() && page.view.webContents.isCurrentlyAudible()),
      capturing: this.deps.isCapturing(accountId),
      downloading: this.deps.isDownloading(accountId),
      popups: [...(this.popups.get(accountId) ?? [])].some((popup) => !popup.isDestroyed()),
      tabWindows: [...this.tabWindows.values()].some((host) => host.tab?.accountId === accountId),
    }
  }

  // ------------------------------------------------------------ windows

  /** The tab shown by the tab window whose interface this is (null for the main window or a closing window). */
  tabWindowOf(ui: WebContents): { tabId: TabId; accountId: AccountId } | null {
    for (const host of this.tabWindows.values()) if (host.ui === ui && !host.closing && host.tab) return { ...host.tab }
    return null
  }

  isInTabWindow(tabId: TabId): boolean {
    return this.tabWindows.has(tabId)
  }

  /** The window of a tab shown in its own window. */
  tabWindow(tabId: TabId): BrowserWindow | undefined {
    const window = this.tabWindows.get(tabId)?.window
    return window && !window.isDestroyed() ? window : undefined
  }

  focusTabWindow(tabId: TabId): void {
    const host = this.tabWindows.get(tabId)
    if (host) this.bringToFront(host.window)
  }

  focusMainWindow(): void {
    this.bringToFront(this.main.window)
  }

  /** Windows of the tabs shown in their own windows (for colours and closing). */
  tabWindowList(): BrowserWindow[] {
    return [...this.tabWindows.values()].map((host) => host.window).filter((window) => !window.isDestroyed())
  }

  /** Where the open tab windows are, to reopen them after a restart. */
  tabWindowPlacements(): SavedTabWindow[] {
    const result: SavedTabWindow[] = []
    for (const host of this.tabWindows.values()) {
      if (!host.tab || host.window.isDestroyed()) continue
      result.push({ ...host.tab, placement: { ...host.window.getNormalBounds(), maximized: host.window.isMaximized() } })
    }
    return result
  }

  /** Quitting: windows close without returning their pages, and page teardown is not a closed tab. */
  prepareForQuit(): void {
    this.quitting = true
  }

  // ------------------------------------------------------------ layout, find, zoom (per window)

  /**
   * Content area reported by a window's interface; `overlay` hides the page while a menu or dialog
   * covers it. With `snapshot`, a picture of the page is taken first and shown by that interface in
   * its place, so the page area does not turn blank behind a small menu or dialog.
   */
  setLayout(ui: WebContents, bounds: Rectangle | null, overlay: boolean, snapshot = false): void {
    const host = this.hostOf(ui)
    if (!host) return
    host.bounds = bounds
    const opening = overlay && !host.overlayRequested
    host.overlayRequested = overlay
    if (!overlay) {
      host.overlayRun += 1
      host.overlay = false
      this.applyLayout(host)
      if (host.snapshotShown) {
        host.snapshotShown = false
        this.deps.onSnapshot(null, host.ui)
      }
      return
    }
    if (!opening) {
      this.applyLayout(host)
      return
    }
    const run = ++host.overlayRun
    const page = this.shownPage(host)
    const visible = page !== undefined && page.view.getVisible() && host.htmlFullscreen === null
    if (!snapshot || !visible) {
      host.overlay = true
      this.applyLayout(host)
      return
    }
    void this.coverWithSnapshot(host, page, run)
  }

  focusShownPage(ui: WebContents): void {
    const host = this.hostOf(ui)
    const page = host ? this.shownPage(host) : undefined
    if (host && page && !host.overlay) page.view.webContents.focus()
  }

  getFind(ui: WebContents): FindState | null {
    return this.hostOf(ui)?.find ?? null
  }

  findInPage(ui: WebContents, text: string, forward: boolean, findNext: boolean): void {
    const host = this.hostOf(ui)
    const page = host ? this.shownPage(host) : undefined
    if (!host || !page) return
    if (!text) {
      this.stopFindIn(host)
      return
    }
    if (host.find?.text !== text || host.find.tabId !== page.tabId) host.find = { tabId: page.tabId, text, activeMatch: 0, matches: 0 }
    page.view.webContents.findInPage(text, { forward, findNext })
    this.deps.onChange()
  }

  stopFind(ui: WebContents): void {
    const host = this.hostOf(ui)
    if (host) this.stopFindIn(host)
  }

  zoomShown(ui: WebContents, action: 'in' | 'out' | 'reset'): void {
    const page = this.shownPageOf(ui)
    if (page) this.zoom(page.tabId, action)
  }

  zoomPercent(ui: WebContents): number {
    const page = this.shownPageOf(ui)
    return page && !page.view.webContents.isDestroyed() ? Math.round(page.view.webContents.getZoomFactor() * 100) : 100
  }

  /**
   * Quitting (and Download and restart) closes pages and popups for good: an unload handler of a
   * page or popup must not cancel it after the settings have been saved.
   */
  prepareForRestart(): void {
    const contents = [
      ...[...this.pages.values()].map((page) => page.view.webContents),
      ...[...this.popups.values()].flatMap((windows) => [...windows].map((window) => window.webContents)),
    ]
    for (const page of contents) if (!page.isDestroyed()) page.once('will-prevent-unload', (event) => event.preventDefault())
  }

  /** Processes rendering each account's pages, popups and their frames (for memory figures). */
  accountProcesses(): { accountId: AccountId; pid: number }[] {
    const result: { accountId: AccountId; pid: number }[] = []
    const add = (accountId: AccountId, contents: WebContents) => {
      if (contents.isDestroyed()) return
      for (const frame of contents.mainFrame.framesInSubtree) if (frame.osProcessId > 0) result.push({ accountId, pid: frame.osProcessId })
    }
    for (const page of this.pages.values()) add(page.accountId, page.view.webContents)
    for (const [accountId, windows] of this.popups) for (const popup of windows) if (!popup.isDestroyed()) add(accountId, popup.webContents)
    return result
  }

  /** The tab shown in the main window, if any. */
  shownTabId(): TabId | null {
    return this.main.shown
  }

  /** The web contents of a tab's live page. */
  pageContents(tabId: TabId): WebContents | undefined {
    const contents = this.pages.get(tabId)?.view.webContents
    return contents && !contents.isDestroyed() ? contents : undefined
  }

  /** A loaded page of the account on the same website as `url` (its exact host first). */
  openPageOn(accountId: AccountId, url: string): { contents: WebContents; httpStatus: number } | undefined {
    const open = [...this.pages.values()]
      .filter((page) => page.accountId === accountId && !page.failed)
      .map((page) => ({ contents: page.view.webContents, httpStatus: page.httpStatus }))
      .filter(({ contents }) => !contents.isDestroyed() && !contents.isCrashed() && isSameSite(contents.getURL(), url))
    return open.find(({ contents }) => hostOf(contents.getURL()) === hostOf(url)) ?? open[0]
  }

  /** Test and diagnostics helper: tab id of a page. */
  tabOf(contents: WebContents): TabId | undefined {
    return [...this.pages.values()].find((page) => page.view.webContents === contents)?.tabId
  }

  /** The tab a question from these web contents belongs to: the page's own tab, or the tab that opened the popup. */
  questionTabOf(contents: WebContents): TabId | undefined {
    const tabId = this.tabOf(contents)
    if (tabId) return tabId
    for (const [popup, owner] of this.popupOwners) if (!popup.isDestroyed() && popup.webContents === contents) return owner
    return undefined
  }

  // ------------------------------------------------------------ internals

  private hostOf(ui: WebContents): Host | undefined {
    if (ui === this.main.ui) return this.main
    for (const host of this.tabWindows.values()) if (host.ui === ui) return host
    return undefined
  }

  /** The page a window shows (only if it really is in that window). */
  private shownPage(host: Host): Page | undefined {
    const page = host.shown ? this.pages.get(host.shown) : undefined
    return page?.host === host ? page : undefined
  }

  private shownPageOf(ui: WebContents): Page | undefined {
    const host = this.hostOf(ui)
    return host ? this.shownPage(host) : undefined
  }

  /** Takes a picture of the visible page, hands it to the window's interface, then hides the live page. */
  private async coverWithSnapshot(host: Host, page: Page, run: number): Promise<void> {
    try {
      const contents = page.view.webContents
      const image = await Promise.race([
        contents.capturePage(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), SNAPSHOT_TIMEOUT_MS)),
      ])
      if (run === host.overlayRun && page.host === host && image && !image.isEmpty() && !contents.isDestroyed()) {
        this.deps.onSnapshot({ tabId: page.tabId, dataUrl: `data:image/jpeg;base64,${image.toJPEG(80).toString('base64')}` }, host.ui)
        host.snapshotShown = true
      }
    } catch {
      // Without a picture the page area is simply empty while the overlay is open.
    }
    if (run !== host.overlayRun) return
    host.overlay = true
    this.applyLayout(host)
  }

  private webPreferences(accountId: AccountId): WebPreferences {
    return webPreferencesFor(this.deps.sessions, accountId, this.deps.allowDevTools)
  }

  private load(page: Page, url: string): void {
    page.failed = false
    page.view.webContents.loadURL(url).catch(() => {
      // Failures are reported through 'did-fail-load'.
    })
  }

  /** Positions the pages of one window: its shown page where its interface said, all others hidden. */
  private applyLayout(host: Host): void {
    const window = host.window
    if (window.isDestroyed()) return
    for (const page of this.pages.values()) {
      if (page.host !== host) continue
      const isShown = page.tabId === host.shown
      if (isShown && host.htmlFullscreen === page.tabId) {
        const [width, height] = window.getContentSize()
        page.view.setBounds({ x: 0, y: 0, width, height })
        page.view.setVisible(true)
      } else if (isShown && host.bounds && !host.overlay && host.bounds.width > 0 && host.bounds.height > 0) {
        page.view.setBounds({
          x: Math.round(host.bounds.x),
          y: Math.round(host.bounds.y),
          width: Math.round(host.bounds.width),
          height: Math.round(host.bounds.height),
        })
        page.view.setVisible(true)
      } else {
        page.view.setVisible(false)
      }
    }
  }

  private leaveWindowFullscreen(host: Host): void {
    if (host.htmlFullscreen) {
      host.htmlFullscreen = null
      this.applyLayout(host)
    }
    this.deps.onChange()
  }

  private stopFindIn(host: Host): void {
    const page = host.find ? this.pages.get(host.find.tabId) : undefined
    if (page && !page.view.webContents.isDestroyed()) page.view.webContents.stopFindInPage('keepSelection')
    host.find = null
    this.deps.onChange()
  }

  private zoom(tabId: TabId, action: 'in' | 'out' | 'reset'): void {
    const contents = this.pages.get(tabId)?.view.webContents
    if (!contents || contents.isDestroyed()) return
    const current = contents.getZoomFactor()
    let next = 1
    if (action === 'in') next = ZOOM_STEPS.find((step) => step > current + 0.001) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]
    if (action === 'out') next = [...ZOOM_STEPS].reverse().find((step) => step < current - 0.001) ?? ZOOM_STEPS[0]
    contents.setZoomFactor(next)
    this.deps.onChange()
  }

  private addPage(accountId: AccountId, tabId: TabId, view: WebContentsView): Page {
    view.setVisible(false)
    view.setBackgroundColor('#ffffff')
    this.main.window.contentView.addChildView(view)
    const page: Page = { tabId, accountId, view, host: this.main, closing: false, failed: false, httpStatus: 0, disposeMenu: () => {} }
    this.pages.set(tabId, page)
    this.wirePage(page)
    return page
  }

  private removePage(page: Page): void {
    page.closing = true
    this.pages.delete(page.tabId)
    page.disposeMenu()
    const host = page.host
    if (host.find?.tabId === page.tabId) host.find = null
    if (host.htmlFullscreen === page.tabId) host.htmlFullscreen = null
    const contents = page.view.webContents
    this.deps.pageGone(contents.id)
    if (!host.window.isDestroyed()) host.window.contentView.removeChildView(page.view)
    if (!contents.isDestroyed()) contents.close()
  }

  /**
   * Moves a live page into another window. Pictures and searches of the old window no longer apply;
   * the page stays hidden until the new window reports where it goes. Its popups follow it.
   */
  private moveView(page: Page, target: Host): void {
    const from = page.host
    if (from === target) return
    const contents = page.view.webContents
    from.overlayRun += 1
    if (from.find?.tabId === page.tabId) {
      if (!contents.isDestroyed()) contents.stopFindInPage('keepSelection')
      from.find = null
    }
    if (from.htmlFullscreen === page.tabId) {
      from.htmlFullscreen = null
      if (!contents.isDestroyed())
        void contents.executeJavaScript('document.fullscreenElement ? document.exitFullscreen() : null').catch(() => {})
    }
    if (from.shown === page.tabId) from.shown = null
    page.view.setVisible(false)
    if (!from.window.isDestroyed()) from.window.contentView.removeChildView(page.view)
    if (!target.window.isDestroyed()) target.window.contentView.addChildView(page.view)
    page.host = target
    for (const [popup, owner] of this.popupOwners) {
      if (owner === page.tabId && !popup.isDestroyed() && !target.window.isDestroyed()) popup.setParentWindow(target.window)
    }
    this.applyLayout(from)
    this.applyLayout(target)
  }

  /** Puts the page of a tab window back into the main window (hidden until the main window shows it). */
  private returnPage(host: Host): void {
    const page = host.tab ? this.pages.get(host.tab.tabId) : undefined
    if (page?.host === host) this.moveView(page, this.main)
  }

  /** Takes a tab window out of service: it is no longer listed, trusted or given its page back. */
  private retire(host: Host): void {
    host.closing = true
    if (host.tab && this.tabWindows.get(host.tab.tabId) === host) this.tabWindows.delete(host.tab.tabId)
  }

  /** Closes a tab window whose page is gone or closed with it (the tab closed, the account went to sleep …). */
  private closeQuietly(host: Host): void {
    this.retire(host)
    if (!host.window.isDestroyed()) host.window.close()
    this.deps.onChange()
    this.deps.onTabWindowsChanged()
  }

  private wireTabWindow(host: Host, options: TabWindowOptions): void {
    const { window } = host
    const tabId = host.tab!.tabId
    const placementChanged = () => {
      if (!host.closing) this.deps.onTabWindowsChanged()
    }
    window.on('resize', () => {
      this.applyLayout(host)
      placementChanged()
    })
    window.on('move', placementChanged)
    window.on('maximize', placementChanged)
    window.on('unmaximize', placementChanged)
    window.on('enter-full-screen', () => this.deps.onChange())
    window.on('leave-full-screen', () => this.leaveWindowFullscreen(host))
    const closedByUser = () => {
      if (host.closing || this.quitting) return
      // Closed by the user (X, Alt+F4, Ctrl+W): the page goes back into the main window.
      this.retire(host)
      this.returnPage(host)
      this.events?.tabWindowClosed(tabId)
      this.deps.onChange()
      this.deps.onTabWindowsChanged()
    }
    window.on('close', closedByUser)
    window.on('closed', () => {
      // window.close() from the window's own interface (Ctrl+W) closes it without a 'close' event.
      closedByUser()
      this.retire(host)
      this.deps.onChange()
    })
    window.once('ready-to-show', () => {
      if (window.isDestroyed() || host.closing) return
      if (options.background) window.showInactive()
      else window.show()
      if (options.placement?.maximized) window.maximize()
      if (!options.background) {
        const page = this.shownPage(host)
        if (page) page.view.webContents.focus()
      }
    })
  }

  private bringToFront(window: BrowserWindow): void {
    if (window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }

  private report(page: Page, patch: Partial<Omit<BrowserTab, 'id'>>): void {
    if (!page.closing) this.events?.tabChanged(page.tabId, patch)
  }

  private history(page: Page): Pick<BrowserTab, 'canGoBack' | 'canGoForward'> {
    const history = page.view.webContents.navigationHistory
    return { canGoBack: history.canGoBack(), canGoForward: history.canGoForward() }
  }

  private wirePage(page: Page): void {
    const contents = page.view.webContents
    contents.on('page-title-updated', (_event, title) => this.report(page, { title }))
    contents.on('did-start-loading', () => {
      if (!page.failed) this.report(page, { state: 'loading', error: undefined })
    })
    contents.on('did-stop-loading', () => {
      if (!page.failed) this.report(page, { state: 'ready', ...this.history(page) })
    })
    let shownOrigin: string | null = null
    /** Counts documents (not in-page address changes): an icon of an earlier document is dropped. */
    let documents = 0
    contents.on('did-navigate', (_event, url, httpStatus) => {
      documents += 1
      page.httpStatus = httpStatus
      this.deps.pageReset(contents.id)
      // Another website's icon must not stay on the tab (or be given to its bookmarks).
      const origin = originOf(url)
      const favicon = shownOrigin !== null && origin !== shownOrigin ? { favicon: null } : {}
      shownOrigin = origin
      this.report(page, { url, ...favicon, ...this.history(page) })
    })
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) this.report(page, { url, ...this.history(page) })
    })
    contents.on('did-fail-load', (_event, code, description, validatedUrl, isMainFrame) => {
      // -3 = aborted (e.g. a new navigation replaced this one).
      if (!isMainFrame || code === -3) return
      page.failed = true
      this.deps.log.info(`page failed to load: ${code} ${redactUrl(validatedUrl)}`)
      this.report(page, { state: 'unavailable', url: validatedUrl, error: describeLoadError(code, description), audible: false })
    })
    contents.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit') return
      this.deps.log.warn(`page process ended: ${details.reason}`)
      this.report(page, { state: 'crashed', audible: false })
    })
    contents.on('audio-state-changed', (event) => this.report(page, { audible: event.audible }))
    contents.on('page-favicon-updated', (_event, favicons) => {
      const url = favicons[0]
      if (!url) return
      const loaded = documents
      void fetchFavicon(contents.session, url).then((favicon) => {
        // Another page may have loaded while the icon loaded.
        if (favicon && !contents.isDestroyed() && documents === loaded) this.report(page, { favicon })
      })
    })
    contents.on('zoom-changed', (_event, direction) => this.zoom(page.tabId, direction === 'in' ? 'in' : 'out'))
    contents.on('found-in-page', (_event, result) => {
      const host = page.host
      if (host.find?.tabId !== page.tabId || !result.finalUpdate) return
      host.find = { ...host.find, activeMatch: result.activeMatchOrdinal, matches: result.matches }
      this.deps.onChange()
    })
    contents.on('enter-html-full-screen', () => {
      page.host.htmlFullscreen = page.tabId
      this.applyLayout(page.host)
      this.deps.onChange()
    })
    contents.on('leave-html-full-screen', () => {
      page.host.htmlFullscreen = null
      this.applyLayout(page.host)
      this.deps.onChange()
    })
    contents.on('before-input-event', (event, input) => this.onInput(page, event, input))
    contents.on('will-navigate', (event) => this.guardNavigation(event, contents, page.accountId))
    contents.on('will-attach-webview', (event) => event.preventDefault())
    contents.on('destroyed', () => {
      this.deps.pageGone(contents.id)
      if (page.closing || this.quitting) return
      // The page closed itself (window.close()); a tab window showing it closes with it.
      this.pages.delete(page.tabId)
      page.disposeMenu()
      const host = page.host
      if (!host.window.isDestroyed()) host.window.contentView.removeChildView(page.view)
      if (host !== this.main) this.closeQuietly(host)
      this.events?.tabClosedByPage(page.tabId)
    })
    contents.setWindowOpenHandler((details) => this.onWindowOpen(page, details))
    page.disposeMenu = this.attachContextMenu(contents, (url, background) => this.openTabFromPage(page, url, background))
  }

  /**
   * Pages may only navigate to web addresses. Links to other applications (mailto:, tel:, app
   * links) are handed to Windows after the user confirms; files and scripts are refused.
   */
  private guardNavigation(event: Electron.Event<{ url: string }>, contents: WebContents, accountId: AccountId): void {
    const { url } = event
    if (isWebUrl(url) || url.startsWith('about:')) return
    event.preventDefault()
    if (/^[a-z][a-z0-9+.-]*:/iu.test(url)) this.deps.askExternal(contents, accountId, url)
  }

  /** Shortcuts pressed in a page go to the interface of the window that shows it. */
  private onInput(page: Page, event: Electron.Event, input: Input): void {
    if (input.type !== 'keyDown') return
    const intent = matchShortcut({ key: input.key, ctrl: input.control, alt: input.alt, shift: input.shift, meta: input.meta })
    // Bookmark shortcuts belong to the main window; in a tab window the page gets the key.
    if (intent && isReservedInPage(intent) && (page.host === this.main || !isMainWindowOnly(intent))) {
      event.preventDefault()
      // Holding Ctrl+D must not bookmark the page again and again.
      if (input.isAutoRepeat && intent.type === 'bookmark-page') return
      this.deps.onIntent(intent, page.host.ui)
    } else if (input.key === 'Escape' && page.host.find) {
      event.preventDefault()
      this.stopFindIn(page.host)
    }
  }

  /**
   * Links that open a new window: popups with window features (typically sign-in windows) open
   * as real popup windows in the same account session, so the opener relationship needed by
   * "Sign in with …" flows is kept. Everything else becomes a tab of the same account in the main
   * window (which comes to the front when the link came from a tab window). The new page created
   * by Chromium is adopted as-is (opener, POST data and window name preserved).
   */
  private onWindowOpen(page: Page, details: HandlerDetails): WindowOpenHandlerResponse {
    const { url, disposition, features } = details
    if (!isWebUrl(url) && url !== 'about:blank' && url !== '') {
      if (/^[a-z][a-z0-9+.-]*:/iu.test(url)) this.deps.askExternal(page.view.webContents, page.accountId, url)
      return { action: 'deny' }
    }
    if (disposition === 'new-window' && features.trim() !== '') return this.allowPopup(page.accountId, url, features, page.tabId)
    const background = disposition === 'background-tab'
    return {
      action: 'allow',
      outlivesOpener: true,
      createWindow: (options) => {
        const adopted = (options as BrowserWindowConstructorOptions & { webContents?: WebContents }).webContents
        const tabId = this.deps.newTabId()
        const view = adopted
          ? new WebContentsView({ webContents: adopted })
          : new WebContentsView({ webPreferences: this.webPreferences(page.accountId) })
        const created = this.addPage(page.accountId, tabId, view)
        if (!adopted) this.load(created, url)
        this.events?.tabOpenedByPage(page.tabId, { id: tabId, url: url || 'about:blank', title: url ? hostOf(url) : 'New tab' }, background)
        if (!background && page.host !== this.main) this.focusMainWindow()
        return view.webContents
      },
    }
  }

  private openTabFromPage(page: Page, url: string, background: boolean): void {
    if (!isWebUrl(url)) return
    const tabId = this.deps.newTabId()
    const created = this.addPage(page.accountId, tabId, new WebContentsView({ webPreferences: this.webPreferences(page.accountId) }))
    this.load(created, url)
    this.events?.tabOpenedByPage(page.tabId, { id: tabId, url, title: hostOf(url) }, background)
  }

  private popupWebPreferences(): WebPreferences {
    return {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      safeDialogs: true,
      devTools: this.deps.allowDevTools,
    }
  }

  /** The window popups of a tab belong to: the window that currently shows the tab. */
  private popupParent(ownerTab: TabId | undefined): BrowserWindow {
    const host = ownerTab ? this.pages.get(ownerTab)?.host : undefined
    return host && !host.window.isDestroyed() ? host.window : this.main.window
  }

  /**
   * Popup windows are built by the app from a fixed set of options: window.open() features may only
   * suggest a size and position (kept on screen). Frameless, full-screen, kiosk, always-on-top,
   * unclosable or transparent windows and custom icons are impossible, so a website cannot
   * disguise a popup as another application or lock the user in.
   */
  private allowPopup(accountId: AccountId, url: string, features: string, ownerTab: TabId | undefined): WindowOpenHandlerResponse {
    return {
      action: 'allow',
      outlivesOpener: false,
      overrideBrowserWindowOptions: { webPreferences: this.popupWebPreferences() },
      createWindow: (options) => {
        const adopted = (options as BrowserWindowConstructorOptions & { webContents?: WebContents }).webContents
        const parent = this.popupParent(ownerTab)
        const workArea = screen.getDisplayMatching(parent.getBounds()).workArea
        const popup = new BrowserWindow({
          ...clampPopupBounds(popupFeatureBounds(features), workArea, parent.getBounds()),
          parent,
          show: true,
          frame: true,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: this.popupWebPreferences(),
          ...(adopted ? { webContents: adopted } : {}),
        })
        this.adoptPopup(accountId, popup, ownerTab)
        if (!adopted && isWebUrl(url)) void popup.webContents.loadURL(url).catch(() => {})
        return popup.webContents
      },
    }
  }

  /** Popup windows (e.g. sign-in windows) of an account: same session, real origin first in the title. */
  private adoptPopup(accountId: AccountId, window: BrowserWindow, ownerTab: TabId | undefined): void {
    const set = this.popups.get(accountId) ?? new Set<BrowserWindow>()
    if (set.has(window)) return
    set.add(window)
    this.popups.set(accountId, set)
    if (ownerTab) this.popupOwners.set(window, ownerTab)
    window.removeMenu()
    const contents = window.webContents
    const updateTitle = () => {
      if (window.isDestroyed()) return
      const title = (contents.getTitle() || 'Loading…').slice(0, 60)
      window.setTitle(`${hostOf(contents.getURL()) || 'popup'} — ${title}`)
    }
    contents.on('page-title-updated', (event) => {
      event.preventDefault()
      updateTitle()
    })
    contents.on('did-navigate', () => {
      this.deps.pageReset(contents.id)
      updateTitle()
    })
    contents.on('will-navigate', (event) => this.guardNavigation(event, contents, accountId))
    contents.on('will-attach-webview', (event) => event.preventDefault())
    contents.setWindowOpenHandler((details) => {
      if (!isWebUrl(details.url) && details.url !== 'about:blank') {
        if (/^[a-z][a-z0-9+.-]*:/iu.test(details.url)) this.deps.askExternal(contents, accountId, details.url)
        return { action: 'deny' }
      }
      return this.allowPopup(accountId, details.url, details.features, ownerTab)
    })
    const disposeMenu = this.attachContextMenu(contents, () => {})
    window.once('closed', () => {
      disposeMenu()
      this.deps.pageGone(contents.id)
      set.delete(window)
      this.popupOwners.delete(window)
      this.deps.onChange()
    })
    this.deps.onChange()
  }

  private attachContextMenu(contents: WebContents, openInTab: (url: string, background: boolean) => void): () => void {
    return contextMenu({
      window: contents,
      showSaveImageAs: true,
      showCopyImage: true,
      showCopyLink: true,
      showSelectAll: true,
      showSearchWithGoogle: false,
      showLookUpSelection: false,
      showServices: false,
      showInspectElement: this.deps.allowDevTools,
      prepend: (_defaults, params) => {
        const isLink = isWebUrl(params.linkURL)
        return [
          { label: 'Open link in new tab', visible: isLink, click: () => openInTab(params.linkURL, true) },
          { label: 'Open link in default browser', visible: isLink, click: () => void shell.openExternal(params.linkURL) },
          { type: 'separator', visible: isLink },
        ]
      },
    })
  }
}
