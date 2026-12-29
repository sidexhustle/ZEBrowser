import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app, BrowserWindow, dialog, Menu, session, shell, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { BookmarkError, childrenOf } from '@core/domain/bookmarks'
import { ImageError } from '@core/domain/images'
import { originOf } from '@core/domain/navigation'
import { isSameSite, NO_SIGN_IN_CHECK } from '@core/domain/sign-in'
import { parseSavedTabWindows, serializeTabWindows } from '@core/domain/window-placement'
import { IPC_CHANNELS } from '@core/ipc/channels'
import { TAB_WINDOW_COMMANDS, type AppInfo, type AppState, type CommandName, type Notice, type PromptInfo } from '@core/ipc/contract'
import { needsUiFocus, type ShortcutIntent } from '@core/shortcuts'
import { memoryUsage } from '@modules/performance/memory-usage'
import { SignInCheck } from '@modules/sign-in/sign-in-check'
import { WorkspaceError, WorkspaceService } from '@modules/workspace/workspace-service'
import { AdblockService } from '@infra/adblock/adblock-service'
import { BackupService } from '@infra/backup/backup-service'
import { BookmarkFiles } from '@infra/bookmarks/bookmark-files'
import { ImageDownloader } from '@infra/images/image-downloader'
import { AccountSessions } from '@infra/browser/account-sessions'
import { LoginController } from '@infra/browser/logins'
import { AccountNotifications, notificationIdentity, NotificationSetupError } from '@infra/browser/notifications'
import { DownloadManager } from '@infra/browser/downloads'
import { PermissionController } from '@infra/browser/permissions'
import { ProfileCleaner } from '@infra/browser/profile-cleaner'
import { SignInProber } from '@infra/browser/sign-in-prober'
import { ViewEngine } from '@infra/browser/view-engine'
import { registerCommandServer, type CommandHandlers } from '@infra/ipc/command-server'
import { StatePublisher, type StateParts } from '@infra/ipc/state-publisher'
import { BookmarkStore } from '@infra/persistence/bookmark-store'
import { DatabaseError, type AppDatabase } from '@infra/persistence/database'
import { AutomaticCopies } from '@infra/persistence/automatic-copies'
import { askWithDialog, openSettingsDatabase, RECOVERY_CHOICES, type RecoveryChoice } from './database-recovery'
import { automaticCopiesDir } from '@infra/persistence/recovery'
import { LoginError, LoginStore } from '@infra/persistence/login-store'
import { MetaStore, PendingDeletions, PermissionStore } from '@infra/persistence/stores'
import { createDesktopShortcut, placePortableIcon, ShortcutError } from '@infra/platform/portable-files'
import { windowsUserCipher } from '@infra/platform/secret-cipher'
import { loadWorkspace, SqliteWorkspaceRepository } from '@infra/persistence/workspace-repository'
import { prepareDataPaths, resolveDataRoot, type DataPaths } from '@infra/platform/data-paths'
import { createLogger, type Logger } from '@infra/platform/logger'
import { GitHubUpdateSource, UpdateError } from '@infra/updates/github-source'
import { UpdateService } from '@infra/updates/update-service'
import { registerAppScheme, serveUi, UI_ORIGIN } from './app-protocol'
import {
  captureWindowState,
  createMainWindow,
  createTabWindow,
  tabWindowTitleBarOverlay,
  titleBarOverlay,
  windowBackground,
  type WindowState,
} from './main-window'

/** Set by `electron-vite dev`: the UI is served by the Vite dev server instead of app://ui. */
const DEV_RENDERER_URL = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
/** Automated tests: keep hidden or occluded windows fully active. */
const TEST_MODE = process.env.ZE_TEST === '1'
const SAVE_DELAY_MS = 400
const SLEEP_CHECK_MS = 60_000
/** Tab window positions are remembered this long after the last move or resize. */
const TAB_WINDOWS_SAVE_DELAY_MS = 500
/** `meta` key of the open tab windows (reopened after a restart). */
const TAB_WINDOWS_KEY = 'tabWindows'

const newId = (prefix: string) => `${prefix}-${randomUUID()}`

function fail(title: string, message: string): void {
  dialog.showErrorBox(title, message)
  app.exit(1)
}

/** Automated tests cannot click native dialogs; they choose the recovery answer up front. */
function testRecoveryChoice(): (() => RecoveryChoice) | null {
  const choice = process.env.ZE_TEST_RECOVERY
  if (!TEST_MODE || !choice || !(RECOVERY_CHOICES as readonly string[]).includes(choice)) return null
  return () => choice as RecoveryChoice
}

/** Paths and single-instance lock must be settled before Chromium touches any storage. */
function preparePaths(): DataPaths | null {
  try {
    if (app.isPackaged) {
      const portableRoot = dirname(dirname(process.execPath))
      if (existsSync(join(portableRoot, '.ze-update-journal')) || existsSync(join(portableRoot, '.ze-update-lock'))) {
        fail(
          'ZE Browser update in progress',
          'An update is running or needs recovery. Start ZE Browser with Start.bat after the update finishes. Your data has not been reset.',
        )
        return null
      }
    }
    const { root, profile } = resolveDataRoot({
      argv: process.argv,
      env: process.env,
      isPackaged: app.isPackaged,
      exePath: process.execPath,
      appPath: app.getAppPath(),
    })
    const paths = prepareDataPaths(root, profile)
    if (process.platform === 'win32') {
      const identity = notificationIdentity(paths.root)
      app.setAppUserModelId(identity.appId)
      app.setToastActivatorCLSID(identity.clsid)
    }
    app.setPath('userData', paths.browser)
    app.setPath('sessionData', paths.browser)
    app.setPath('crashDumps', join(paths.root, 'crash-dumps'))
    app.setAppLogsPath(paths.logs)
    return paths
  } catch (error) {
    fail('ZE Browser', error instanceof Error ? error.message : String(error))
    return null
  }
}

registerAppScheme()
// The packaged app never exposes a debugging interface (automated tests of the real portable
// build set ZE_TEST=1 to connect to the UI).
const REMOTE_DEBUGGING = ['remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address']
const debuggingRefused = app.isPackaged && !TEST_MODE && REMOTE_DEBUGGING.some((name) => app.commandLine.hasSwitch(name))
if (debuggingRefused) {
  for (const name of REMOTE_DEBUGGING) app.commandLine.removeSwitch(name)
  dialog.showErrorBox('ZE Browser', 'ZE Browser does not start with remote debugging enabled.')
  app.exit(1)
}
if (TEST_MODE) {
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
  // Synthetic camera and microphone, so permission tests need no real devices.
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
}

const paths = debuggingRefused ? null : preparePaths()
if (paths) {
  // The lock lives in the data folder: two copies of the portable app in different folders run
  // independently, but the same data folder is never opened twice.
  if (!app.requestSingleInstanceLock()) app.quit()
  else void start(paths)
}

async function start(paths: DataPaths): Promise<void> {
  const log = createLogger(paths.logs, { console: !app.isPackaged })
  log.info(`ZE Browser ${app.getVersion()} starting (${paths.profile} data folder, Electron ${process.versions.electron})`)
  if (app.isPackaged && paths.profile === 'portable') {
    try {
      if (placePortableIcon(process.resourcesPath, dirname(paths.root))) log.info('placed ZE Browser.ico next to Start.bat')
    } catch (error) {
      log.warn('ZE Browser.ico could not be placed next to Start.bat', error)
    }
  }
  app.on('web-contents-created', (_event, contents) => contents.on('will-attach-webview', (event) => event.preventDefault()))
  // Never hand a Windows client certificate to websites: it would identify the person and link
  // separate accounts. Requests continue without a certificate.
  app.on('select-client-certificate', (event, _contents, _url, _list, callback) => {
    event.preventDefault()
    callback()
  })
  await app.whenReady()
  Menu.setApplicationMenu(null)
  // The UI (default session) needs no website permissions except writing to the clipboard.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) =>
    callback(permission === 'clipboard-sanitized-write'),
  )
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => permission === 'clipboard-sanitized-write')
  if (!DEV_RENDERER_URL) serveUi(join(import.meta.dirname, '../renderer'))

  let db: AppDatabase | null
  try {
    db = await openSettingsDatabase(paths, log, testRecoveryChoice() ?? askWithDialog)
  } catch (error) {
    log.error('database could not be opened', error)
    const message = error instanceof DatabaseError ? error.message : 'The settings database could not be opened.'
    fail('ZE Browser could not start', `${message}\n\nNothing was changed. Data folder:\n${paths.root}`)
    return
  }
  if (!db) {
    app.exit(0)
    return
  }

  try {
    await run(paths, db, log)
  } catch (error) {
    log.error('start-up failed', error)
    db.close()
    fail('ZE Browser could not start', `${error instanceof Error ? error.message : String(error)}\n\nDetails: ${paths.logs}`)
  }
}

async function run(paths: DataPaths, db: AppDatabase, log: Logger): Promise<void> {
  const sessions = new AccountSessions()
  const cleaner = new ProfileCleaner({ browserDir: paths.browser, pending: new PendingDeletions(db), sessions, log })
  const record = await loadWorkspace(db)
  await cleaner.retryPending(new Set(record.accounts.map((account) => account.id)))
  const permissionStore = await PermissionStore.load(db)
  const loginStore = await LoginStore.load(db, windowsUserCipher, () => newId('login'))
  const bookmarkStore = await BookmarkStore.load(db, () => newId('bm'))
  const meta = new MetaStore(db)
  const uiPreload = join(import.meta.dirname, '../preload/index.cjs')
  const window = createMainWindow({
    preload: uiPreload,
    theme: record.settings.theme,
    state: await meta.getJson<WindowState>('windowState'),
    devTools: !app.isPackaged,
  })
  const ui: WebContents = window.webContents
  const savedTabWindows = parseSavedTabWindows(await meta.getJson<unknown>(TAB_WINDOWS_KEY))
  /** The app's interface: the main window's, or a tab window's (`?window=tab&tab=<id>`). */
  const uiUrl = (tabId?: string) => {
    const url = new URL(DEV_RENDERER_URL ?? `${UI_ORIGIN}/index.html`)
    if (tabId) {
      url.searchParams.set('window', 'tab')
      url.searchParams.set('tab', tabId)
    }
    return url.toString()
  }
  /** Quitting runs one shutdown, whoever asks (main window closed, update restart, Windows). */
  let phase: 'running' | 'stopping' | 'stopped' = 'running'

  let publisher: StatePublisher | null = null
  let workspace: WorkspaceService | null = null
  let notifications: AccountNotifications | null = null
  let logins: LoginController | null = null
  let pages: ViewEngine | null = null
  let signInProber: SignInProber | null = null
  let signInCheck: SignInCheck | null = null
  const changed = () => publisher?.schedule()
  const notify = (notice: Notice) => {
    if (!ui.isDestroyed()) ui.send(IPC_CHANNELS.notice, notice)
  }
  /** A shortcut for the interface of the window it was pressed in (the main window by default). */
  const sendIntent = (intent: ShortcutIntent, target: WebContents = ui) => {
    if (target.isDestroyed()) return
    if (needsUiFocus(intent)) target.focus()
    target.send(IPC_CHANNELS.intent, intent)
  }

  let tabWindowsTimer: NodeJS.Timeout | null = null
  /** Remembers the open tab windows (reopened after a restart). */
  const saveTabWindows = () => {
    if (tabWindowsTimer) clearTimeout(tabWindowsTimer)
    tabWindowsTimer = null
    if (!pages || !db.sqlite.isOpen) return
    try {
      meta.setJson(TAB_WINDOWS_KEY, serializeTabWindows(pages.tabWindowPlacements()))
    } catch (error) {
      log.warn('the open tab windows could not be remembered', error)
    }
  }
  const scheduleTabWindowsSave = () => {
    if (phase === 'running' && !tabWindowsTimer) tabWindowsTimer = setTimeout(saveTabWindows, TAB_WINDOWS_SAVE_DELAY_MS)
  }

  const permissions = new PermissionController({
    store: permissionStore,
    log,
    newPromptId: () => newId('prompt'),
    beforeRemember: () => workspace?.saveIfDirty(),
    allowsNotifications: (accountId) => workspace?.allowsNotificationPopups(accountId) ?? false,
    hasNotificationBridge: (contents) => notifications?.isRegistered(contents) ?? false,
    isHiddenPage: (contents) => signInProber?.owns(contents) ?? false,
    questionTabOf: (contents) => pages?.questionTabOf(contents),
    onChange: changed,
  })
  const downloads = new DownloadManager({
    // Automated tests save downloads to a disposable folder instead of the user's Downloads.
    downloadsDir: () => (TEST_MODE && process.env.ZE_DOWNLOADS_DIR ? process.env.ZE_DOWNLOADS_DIR : app.getPath('downloads')),
    newId: () => newId('dl'),
    onChange: changed,
    notify,
    refuse: (contents) => {
      if (!signInProber?.owns(contents)) return false
      signInProber.downloadRefused(contents)
      return true
    },
    log,
  })
  const adblock = new AdblockService({
    cacheDir: paths.adblock,
    log,
    onChange: changed,
    onBlocked: () => workspace?.addBlocked(1),
    // Automated tests use a tiny local filter list instead of downloading the real ones.
    listUrls: TEST_MODE && process.env.ZE_ADBLOCK_LISTS ? process.env.ZE_ADBLOCK_LISTS.split(',') : undefined,
    redirectResources: !(TEST_MODE && process.env.ZE_ADBLOCK_LISTS),
  })
  sessions.use((ses, accountId) => permissions.configure(ses, accountId))
  sessions.use((ses, accountId) => downloads.configure(ses, accountId))
  sessions.use((ses) => adblock.configure(ses))

  const pageReset = (id: number) => {
    permissions.pageReset(id)
    logins?.pageReset(id)
  }
  const pageGone = (id: number) => {
    permissions.dropForPage(id)
    notifications?.pageGone(id)
    logins?.pageGone(id)
  }
  const engine = new ViewEngine({
    window,
    sessions,
    log,
    newTabId: () => newId('tab'),
    allowDevTools: !app.isPackaged,
    deleteAccountData: (accountId) => {
      // First: a hidden page of the check would keep using (or create again) the deleted data.
      signInCheck?.forget(accountId)
      permissions.forgetAccount(accountId)
      logins?.forgetAccount(accountId)
      cleaner.deleteAccountData(accountId)
    },
    clearAccountData: (accountId, scope) => {
      if (scope === 'everything') signInCheck?.forget(accountId)
      return cleaner.clearSiteData(accountId, scope)
    },
    isDownloading: (accountId) => downloads.isDownloading(accountId),
    isCapturing: (accountId) => permissions.isCapturing(accountId),
    pageReset,
    pageGone,
    askExternal: (contents, accountId, url) =>
      permissions.askExternal(contents, accountId, originOf(contents.getURL()), url, (allow) => {
        if (allow) void shell.openExternal(url)
      }),
    onIntent: sendIntent,
    onChange: changed,
    onSnapshot: (snapshot, target) => {
      if (!target.isDestroyed()) target.send(IPC_CHANNELS.snapshot, snapshot)
    },
    createTabWindow: ({ tabId, placement, openWindows }) => {
      const tabWindow = createTabWindow({
        preload: uiPreload,
        theme: workspace?.getSettings().theme ?? record.settings.theme,
        devTools: !app.isPackaged,
        placement,
        main: window,
        openWindows,
      })
      const contents = tabWindow.webContents
      publisher?.addTarget(contents)
      contents.on('render-process-gone', (_event, details) => {
        log.error(`a tab window's interface ended (${details.reason}); reloading`)
        if (!tabWindow.isDestroyed()) tabWindow.reload()
      })
      tabWindow.loadURL(uiUrl(tabId)).catch((error: unknown) => {
        // Without its interface the window would stay invisible: closing it returns the page.
        log.error('a tab window could not load its interface', error)
        if (!tabWindow.isDestroyed()) tabWindow.close()
      })
      return tabWindow
    },
    onTabWindowsChanged: scheduleTabWindowsSave,
  })
  pages = engine

  const service = new WorkspaceService({
    initial: record,
    engine,
    repository: new SqliteWorkspaceRepository(db),
    clock: { now: () => Date.now() },
    newId: (prefix) => newId(prefix),
  })
  workspace = service
  engine.setEvents(service)
  const accountNotifications = new AccountNotifications({
    window,
    preload: join(import.meta.dirname, '../preload/notifications.cjs'),
    dataRoot: paths.root,
    meta,
    log,
    account: (id) => service.getAccount(id),
    canNotify: (contents, accountId, origin) => permissions.canNotify(contents, accountId, origin),
    allowsPopups: (accountId) => service.allowsNotificationPopups(accountId),
    tabOf: (contents) => engine.tabOf(contents),
    activate: (accountId, tabId) => {
      // A tab shown in its own window: that window comes to the front.
      if (tabId && service.accountOfTab(tabId) === accountId && engine.isInTabWindow(tabId)) return engine.tabWindow(tabId)
      const account = service.getAccount(accountId)
      const group = service.getConfig().groups.find((item) => item.id === account?.groupId)
      if (group?.collapsed) service.toggleGroup(group.id)
      service.selectAccount(accountId)
      if (tabId && service.accountOfTab(tabId) === accountId) service.selectTab(accountId, tabId)
      sendIntent({ type: 'show-browser' })
    },
    onChange: changed,
    notify: (message) => notify({ message, tone: 'error' }),
  })
  notifications = accountNotifications
  sessions.use((ses, accountId) => accountNotifications.configure(ses, accountId))
  await accountNotifications.initialize()
  const loginController = new LoginController({
    store: loginStore,
    preload: join(import.meta.dirname, '../preload/logins.cjs'),
    allowLoopbackHttp: TEST_MODE,
    offerToSave: () => service.getSettings().savePasswords,
    beforeSave: () => service.saveIfDirty(),
    newPromptId: () => newId('prompt'),
    tabOf: (contents) => engine.tabOf(contents),
    questionTabOf: (contents) => engine.questionTabOf(contents),
    log,
    onChange: changed,
  })
  logins = loginController
  sessions.use((ses, accountId) => loginController.configure(ses, accountId))
  const prober = new SignInProber({
    sessions,
    openPage: (accountId, homeUrl) => engine.openPageOn(accountId, homeUrl),
    pageReset,
    pageGone,
  })
  signInProber = prober
  const signIns = new SignInCheck({
    probe: prober,
    accounts: () => service.getConfig().accounts,
    now: () => Date.now(),
    onChange: changed,
  })
  signInCheck = signIns
  const backups = new BackupService({
    window,
    workspace: service,
    logins: loginStore,
    permissions: permissionStore,
    bookmarks: bookmarkStore,
    copyDatabase: () => copies.copyNow(),
    newBookmarkId: () => newId('bm'),
    allowLoopbackHttp: TEST_MODE,
    backupsDir: paths.backups,
    newToken: () => newId('import'),
    log,
  })
  const images = new ImageDownloader({ log, allowLoopback: TEST_MODE })
  /** A group for bookmarks: it must exist and be saved, as the bookmarks table refers to it. */
  const bookmarkGroup = (groupId: string | null | undefined): string | null => {
    if (!groupId) return null
    if (!service.getConfig().groups.some((group) => group.id === groupId)) throw new BookmarkError('This group no longer exists.')
    service.saveIfDirty()
    return groupId
  }
  const bookmarkFiles = new BookmarkFiles({ window, store: bookmarkStore, newId: () => newId('bm'), log })
  const updates = new UpdateService({
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    paths,
    source: new GitHubUpdateSource(TEST_MODE ? process.env.ZE_UPDATE_TEST_SERVER : undefined),
    downloadIdleMs: TEST_MODE && Number(process.env.ZE_UPDATE_TEST_IDLE_MS) > 0 ? Number(process.env.ZE_UPDATE_TEST_IDLE_MS) : undefined,
    log,
    onChange: changed,
    isBusy: () =>
      sessions.all().some(([accountId]) => {
        const activity = engine.activity(accountId)
        return activity.capturing || activity.downloading
      }),
    quit: () => {
      engine.prepareForRestart()
      app.quit()
    },
  })
  const updateOutcome = updates.consumeOutcome()

  const appInfo: AppInfo = {
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    dataDir: paths.root,
    portable: paths.profile === 'portable',
  }
  const allPrompts = (): PromptInfo[] => [...permissions.list(), ...loginController.promptList()]
  /**
   * The state for one window's interface. The main window gets everything; a tab window only what
   * its own tab needs: its account (with the names and pictures of its group, for the avatar
   * letters), its tab, its questions and its account's saved logins (without passwords). Both get
   * the bookmarks, which belong to no account.
   */
  const stateFor = (include: StateParts, target: WebContents): Omit<AppState, 'revision'> => {
    const targetWindow = BrowserWindow.fromWebContents(target)
    const perWindow = {
      find: engine.getFind(target),
      zoomPercent: engine.zoomPercent(target),
      fullscreen: targetWindow !== null && !targetWindow.isDestroyed() && targetWindow.isFullScreen(),
      adblock: adblock.state(),
      notificationStatus: accountNotifications.status(),
      updates: updates.state(),
      app: appInfo,
      bookmarks: include.bookmarks ? bookmarkStore.list() : undefined,
    }
    if (target === ui) {
      return {
        configRevision: service.getConfigRevision(),
        config: include.config ? service.getConfig() : undefined,
        runtime: service.getRuntime(),
        downloads: downloads.list(),
        prompts: allPrompts(),
        permissions: permissionStore.list(),
        logins: loginStore.list(),
        loginFormTabs: loginController.formTabs(),
        signInCheck: signIns.state(),
        ...perWindow,
      }
    }
    const owner = engine.tabWindowOf(target)
    const config = service.getConfig()
    const runtime = service.getRuntime()
    const groupId = owner ? config.accounts.find((account) => account.id === owner.accountId)?.groupId : undefined
    const session = owner ? runtime.sessions[owner.accountId] : undefined
    return {
      configRevision: service.getConfigRevision(),
      config: include.config
        ? {
            groups: config.groups.filter((group) => group.id === groupId),
            accounts: config.accounts.filter((account) => account.groupId === groupId),
            settings: config.settings,
          }
        : undefined,
      runtime: {
        sessions:
          owner && session
            ? { [owner.accountId]: { ...session, tabs: session.tabs.filter((tab) => tab.id === owner.tabId), closedTabs: [] } }
            : {},
        activeAccountId: owner?.accountId ?? null,
        blockedCount: runtime.blockedCount,
        firstLaunch: false,
      },
      downloads: [],
      prompts: owner ? allPrompts().filter((prompt) => prompt.tabId === owner.tabId) : [],
      permissions: [],
      logins: owner ? loginStore.list().filter((login) => login.accountId === owner.accountId) : [],
      loginFormTabs: owner ? loginController.formTabs().filter((tabId) => tabId === owner.tabId) : [],
      signInCheck: NO_SIGN_IN_CHECK,
      ...perWindow,
    }
  }
  const statePublisher = new StatePublisher(
    stateFor,
    () => service.getConfigRevision(),
    () => bookmarkStore.getRevision(),
  )
  statePublisher.addTarget(ui)
  publisher = statePublisher

  const copies = new AutomaticCopies({ sqlite: db.sqlite, dir: automaticCopiesDir(paths.backups), log })
  let copiedRevision = service.getConfigRevision()
  if (record.accounts.length > 0) copies.ensureOne()

  let saveTimer: NodeJS.Timeout | null = null
  const save = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = null
    try {
      service.saveIfDirty()
      if (service.getConfigRevision() !== copiedRevision) {
        copiedRevision = service.getConfigRevision()
        copies.noteChange()
      }
    } catch (error) {
      log.error('saving the workspace failed', error)
      notify({ message: 'Your latest changes could not be saved. Details are in the log file.', tone: 'error' })
    }
  }
  service.onChange((change) => {
    // Bookmarks of a deleted group keep existing without a group (the database does the same).
    if (change.config) bookmarkStore.retainGroups(new Set(service.getConfig().groups.map((group) => group.id)))
    accountNotifications.reconcile()
    if (change.config) signIns.reconcile()
    statePublisher.schedule()
    if ((change.persist || change.config) && !saveTimer) saveTimer = setTimeout(save, SAVE_DELAY_MS)
  })
  // Bookmarks are already saved when they change; the automatic copies keep them too.
  bookmarkStore.onChange(() => {
    statePublisher.schedule()
    copies.noteChange()
  })
  service.onSettingsChanged((settings, previous) => {
    if (settings.theme !== previous.theme && !window.isDestroyed()) {
      window.setTitleBarOverlay(titleBarOverlay(settings.theme))
      window.setBackgroundColor(windowBackground(settings.theme))
      for (const tabWindow of engine.tabWindowList()) {
        tabWindow.setTitleBarOverlay(tabWindowTitleBarOverlay(settings.theme))
        tabWindow.setBackgroundColor(windowBackground(settings.theme))
      }
    }
    if (settings.adblock !== previous.adblock) adblock.setEnabled(settings.adblock)
  })
  adblock.setEnabled(record.settings.adblock)

  const uiOrigin = DEV_RENDERER_URL ? new URL(DEV_RENDERER_URL).origin : UI_ORIGIN
  /**
   * The live page shown in the window whose toolbar was used (saved-password actions act only
   * there): the active tab of the active account for the main window, its own tab for a tab window.
   */
  const shownPage = (sender: WebContents, accountId: string, tabId: string): WebContents => {
    const contents = engine.pageContents(tabId)
    const owner = engine.tabWindowOf(sender)
    const shown = owner
      ? owner.tabId === tabId && owner.accountId === accountId
      : sender === ui && engine.shownTabId() === tabId && service.getRuntime().activeAccountId === accountId
    if (!contents || !shown || service.accountOfTab(tabId) !== accountId) throw new LoginError('Open the website in this account first.')
    return contents
  }
  /** The main window's interface, or the interface of an open tab window (never a page). */
  const isTrustedSender = (event: IpcMainInvokeEvent) => {
    const frame = event.senderFrame
    if (frame === null || frame !== event.sender.mainFrame || !frame.url.startsWith(`${uiOrigin}/`)) return false
    return event.sender === ui || engine.tabWindowOf(event.sender) !== null
  }
  /** A tab window may only send its fixed set of commands, for its own tab and its own questions. */
  const isAllowed = (event: IpcMainInvokeEvent, command: CommandName, input: unknown) => {
    if (event.sender === ui) return true
    const owner = engine.tabWindowOf(event.sender)
    if (!owner || !TAB_WINDOW_COMMANDS.has(command)) return false
    const named = input as { accountId?: unknown; tabId?: unknown; promptId?: unknown }
    if (named.tabId !== undefined && named.tabId !== owner.tabId) return false
    if (named.accountId !== undefined && named.accountId !== owner.accountId) return false
    if (command === 'prompt:respond') return allPrompts().some((prompt) => prompt.id === named.promptId && prompt.tabId === owner.tabId)
    return true
  }
  const handlers: CommandHandlers = {
    'state:get': (_input, { sender }) => statePublisher.full(sender),
    'account:select': ({ accountId }) => service.selectAccount(accountId),
    'account:add': ({ draft }) => ({ accountId: service.addAccount(draft) }),
    'account:duplicate': ({ accountId }) => {
      const copyId = service.duplicateAccount(accountId)
      // The copied answers reference the saved copy. Both run before any page of the copy can ask.
      service.saveIfDirty()
      try {
        permissionStore.copyAccount(accountId, copyId)
      } catch (error) {
        log.error('the remembered website permissions could not be copied to the duplicated account', error)
        throw new WorkspaceError('The account was duplicated, but its website permissions could not be copied: websites will ask again.')
      }
      changed()
      return { accountId: copyId }
    },
    'account:update': ({ accountId, patch }) => service.updateAccount(accountId, patch),
    'account:delete': ({ accountId }) => service.deleteAccount(accountId),
    'account:move': ({ accountId, delta }) => service.moveAccount(accountId, delta),
    'account:moveToGroup': ({ accountId, groupId }) => service.moveAccountToGroup(accountId, groupId),
    'account:sleep': ({ accountId }) => service.sleepAccount(accountId),
    'account:sleepAllBackground': () => service.sleepAllBackground(),
    'account:markRead': ({ accountId }) => service.markRead(accountId),
    'account:clearData': ({ accountId, scope }) => service.clearAccountData(accountId, scope),
    'group:add': ({ name }) => ({ groupId: service.addGroup(name) }),
    'group:rename': ({ groupId, name }) => service.renameGroup(groupId, name),
    'group:toggle': ({ groupId }) => service.toggleGroup(groupId),
    'group:move': ({ groupId, delta }) => service.moveGroup(groupId, delta),
    'group:delete': ({ groupId, mode }) => service.deleteGroup(groupId, mode),
    'settings:update': ({ patch }) => service.updateSettings(patch),
    'bookmarks:add': ({ parentId, title, url, index, icon, groupId }) => ({
      bookmarkId: bookmarkStore.add({ parentId, title, url, index, icon, groupId: bookmarkGroup(groupId) }).id,
    }),
    'bookmarks:addFolder': ({ parentId, title, index, groupId }) => ({
      bookmarkId: bookmarkStore.addFolder({ parentId, title, index, groupId: bookmarkGroup(groupId) }).id,
    }),
    'bookmarks:addTab': ({ accountId, tabId, icon }) => {
      const tab = service.getRuntime().sessions[accountId]?.tabs.find((item) => item.id === tabId)
      if (!tab || tab.state === 'invalid-url') throw new BookmarkError('This page cannot be bookmarked.')
      const revision = bookmarkStore.getRevision()
      // The page goes onto the bars of the account's group.
      const groupId = bookmarkGroup(service.getConfig().accounts.find((account) => account.id === accountId)?.groupId ?? null)
      const bookmark = bookmarkStore.addPage({ title: tab.title, url: tab.url, icon, groupId })
      return { bookmarkId: bookmark.id, added: bookmarkStore.getRevision() !== revision }
    },
    'bookmarks:update': ({ bookmarkId, title, url, icon }) => bookmarkStore.update(bookmarkId, { title, url, icon }),
    'bookmarks:pageIcon': ({ url, icon }) => {
      bookmarkStore.setPageIcon(url, icon)
    },
    'bookmarks:move': ({ bookmarkId, parentId, index }) => bookmarkStore.move(bookmarkId, parentId, index),
    'bookmarks:delete': ({ bookmarkId }) => ({ removed: bookmarkStore.remove(bookmarkId) }),
    'bookmarks:moveMany': ({ bookmarkIds, parentId, index }) => bookmarkStore.moveMany(bookmarkIds, parentId, index),
    'bookmarks:deleteMany': ({ bookmarkIds }) => ({ removed: bookmarkStore.removeMany(bookmarkIds) }),
    'bookmarks:setGroup': ({ bookmarkIds, groupId }) => bookmarkStore.setGroup(bookmarkIds, bookmarkGroup(groupId)),
    'bookmarks:openAll': ({ bookmarkId }) => {
      const folder = bookmarkStore.get(bookmarkId)
      if (folder?.kind !== 'folder') throw new BookmarkError('This folder no longer exists.')
      const accountId = service.getRuntime().activeAccountId
      if (!accountId) throw new WorkspaceError('Add an account first.')
      const links = childrenOf(bookmarkStore.list(), folder.id).filter((node) => node.kind === 'link' && node.url)
      // The first one is shown; the others open behind it, in order.
      links.forEach((node, index) => void service.openTab(accountId, node.url, { background: index > 0 }))
      return { opened: links.length }
    },
    'bookmarks:open': ({ bookmarkId, newTab }, { sender }) => {
      const url = bookmarkStore.get(bookmarkId)?.url
      if (!url) throw new BookmarkError('This bookmark no longer exists.')
      // The target is decided here, not by the UI: a click right after switching accounts opens in the new one.
      const owner = engine.tabWindowOf(sender)
      if (owner) return service.navigate(owner.accountId, owner.tabId, url)
      const accountId = service.getRuntime().activeAccountId
      if (!accountId) throw new WorkspaceError('Add an account first.')
      const active = service.getActiveTab()
      if (newTab || !active || engine.isInTabWindow(active.tabId)) void service.openTab(accountId, url, { background: Boolean(newTab) })
      else service.navigate(active.accountId, active.tabId, url)
    },
    'bookmarks:import': () => bookmarkFiles.importFromFile(),
    'bookmarks:export': () => bookmarkFiles.exportToFile(),
    'tab:select': ({ accountId, tabId }) => service.selectTab(accountId, tabId),
    'tab:open': ({ accountId, url, background }) => void service.openTab(accountId, url, { background }),
    'tab:close': ({ accountId, tabId }) => service.closeTab(accountId, tabId),
    'tab:reopen': ({ accountId }) => service.reopenClosedTab(accountId),
    'tab:closeSide': ({ accountId, tabId, side }) => service.closeTabsBeside(accountId, tabId, side),
    'tab:navigate': ({ accountId, tabId, input }) => service.navigate(accountId, tabId, input),
    'tab:back': ({ accountId, tabId }) => service.goBack(accountId, tabId),
    'tab:forward': ({ accountId, tabId }) => service.goForward(accountId, tabId),
    'tab:reload': ({ accountId, tabId }) => service.reload(accountId, tabId),
    'tab:stop': ({ accountId, tabId }) => service.stop(accountId, tabId),
    'tab:home': ({ accountId, tabId }) => service.goHome(accountId, tabId),
    'tab:openWindow': ({ accountId, tabId }) => service.openTabWindow(accountId, tabId),
    'tab:returnToMainWindow': ({ accountId, tabId }) => {
      service.returnTabToMainWindow(accountId, tabId)
      engine.focusMainWindow()
      sendIntent({ type: 'show-browser' })
    },
    'tab:focusWindow': ({ accountId, tabId }) => {
      if (service.accountOfTab(tabId) !== accountId || !engine.isInTabWindow(tabId)) {
        throw new WorkspaceError('This tab is no longer in a window of its own.')
      }
      engine.focusTabWindow(tabId)
    },
    'view:layout': ({ bounds, overlay, snapshot }, { sender }) => engine.setLayout(sender, bounds, overlay, snapshot),
    'view:focusPage': (_input, { sender }) => engine.focusShownPage(sender),
    'find:query': ({ text, forward, findNext }, { sender }) => engine.findInPage(sender, text, forward, findNext),
    'find:stop': (_input, { sender }) => engine.stopFind(sender),
    'zoom:change': ({ action }, { sender }) => engine.zoomShown(sender, action),
    'window:toggleFullscreen': (_input, { sender }) => {
      const target = BrowserWindow.fromWebContents(sender)
      if (target && !target.isDestroyed()) target.setFullScreen(!target.isFullScreen())
    },
    'window:close': (_input, { sender }) => {
      // Only tab windows: through 'close', so their page and popups move back first.
      const tabWindow = engine.tabWindowOf(sender) ? BrowserWindow.fromWebContents(sender) : null
      if (tabWindow && !tabWindow.isDestroyed()) tabWindow.close()
    },
    'prompt:respond': ({ promptId, allow, remember }) =>
      loginController.owns(promptId) ? loginController.respond(promptId, allow) : permissions.respond(promptId, allow, remember),
    'permissions:revoke': ({ accountId, origin, permission }) => {
      permissions.revoke(accountId, origin, permission)
      if (permission === 'notifications') accountNotifications.revoke(accountId, origin)
      changed()
    },
    'notifications:enableWindows': () => accountNotifications.enableWindows(),
    'notifications:disableWindows': () => accountNotifications.disableWindows(),
    'download:open': ({ downloadId }) => downloads.open(downloadId),
    'download:showInFolder': ({ downloadId }) => downloads.showInFolder(downloadId),
    'download:cancel': ({ downloadId }) => downloads.cancel(downloadId),
    'download:clear': () => downloads.clear(),
    'backup:export': (options) => backups.exportToFile(options),
    'backup:chooseImport': () => backups.chooseImport(),
    'backup:applyImport': ({ token, password, skipPasswords, restorePermissions }) =>
      backups.applyImport(token, { password, skipPasswords, restorePermissions }),
    'image:download': ({ url }) => images.download(url),
    'logins:fill': ({ accountId, tabId, loginId }, { sender }) =>
      loginController.fill(shownPage(sender, accountId, tabId), accountId, loginId),
    'logins:saveFromPage': ({ accountId, tabId }, { sender }) =>
      loginController.saveFromPage(shownPage(sender, accountId, tabId), accountId),
    'logins:delete': ({ loginId }) => loginController.delete(loginId),
    'logins:reveal': ({ loginId }) => ({ password: loginController.reveal(loginId) }),
    'signin:check': ({ accountId }) => signIns.start(accountId),
    'signin:stop': () => signIns.stop(),
    'signin:open': ({ accountId }) => {
      const account = service.getAccount(accountId)
      if (!account) throw new WorkspaceError('This account no longer exists.')
      const group = service.getConfig().groups.find((item) => item.id === account.groupId)
      if (group?.collapsed) service.toggleGroup(group.id)
      service.selectAccount(accountId)
      // The account may last have shown another website (or none), where the user cannot sign in.
      const session = service.getRuntime().sessions[accountId]
      const shown = session?.tabs.find((tab) => tab.id === session.activeTabId)
      if (!shown || shown.detached || !isSameSite(shown.url, account.homeUrl)) void service.openTab(accountId)
    },
    'adblock:update': () => adblock.update(),
    'performance:memory': () =>
      memoryUsage(
        app.getAppMetrics().map((metric) => ({ pid: metric.pid, kilobytes: metric.memory.privateBytes ?? metric.memory.workingSetSize })),
        engine.accountProcesses(),
      ),
    'app:openDataFolder': async () => {
      await shell.openPath(paths.root)
    },
    'app:createDesktopShortcut': () => {
      if (paths.profile !== 'portable' || process.platform !== 'win32') {
        throw new ShortcutError('Desktop shortcuts are available in the portable Windows build.')
      }
      // Automated tests write to a disposable folder, never to the real desktop.
      const desktopDir = TEST_MODE ? process.env.ZE_TEST_DESKTOP_DIR : app.getPath('desktop')
      if (!desktopDir) throw new ShortcutError('No desktop folder for the shortcut.')
      return createDesktopShortcut({ desktopDir, executable: process.execPath, appId: notificationIdentity(paths.root).appId })
    },
    'updates:check': () => updates.check(),
    'updates:install': () => updates.install(),
    'updates:openRelease': async () => {
      await shell.openExternal(updates.releasePage())
    },
  }
  registerCommandServer({
    isTrustedSender,
    isAllowed,
    handlers,
    isUserError: (error): error is Error =>
      error instanceof WorkspaceError ||
      error instanceof BookmarkError ||
      error instanceof ImageError ||
      error instanceof NotificationSetupError ||
      error instanceof UpdateError ||
      error instanceof LoginError ||
      error instanceof ShortcutError,
    log,
  })

  window.on('enter-full-screen', changed)
  window.on('leave-full-screen', changed)
  const saveWindowState = () => {
    if (!window.isDestroyed() && db.sqlite.isOpen) meta.setJson('windowState', captureWindowState(window))
  }
  window.on('close', (event) => {
    saveWindowState()
    // Closing the main window quits the app (tab windows included) after everything is saved.
    if (phase !== 'stopped') {
      event.preventDefault()
      app.quit()
    }
  })
  window.once('ready-to-show', () => window.show())
  ui.on('render-process-gone', (_event, details) => {
    log.error(`the app window's renderer ended (${details.reason}); reloading`)
    if (!window.isDestroyed()) window.reload()
  })
  app.on('second-instance', () => {
    if (window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  })

  await window.loadURL(uiUrl())
  // Tab windows that were open when the app closed reopen (their pages load), before the
  // start-up account is woken.
  for (const problem of service.restoreTabWindows(savedTabWindows)) log.warn('a tab window could not be reopened', problem)
  service.start()
  log.info('ui-ready')
  if (updateOutcome) notify({ message: updateOutcome.message, tone: updateOutcome.status === 'updated' ? 'success' : 'error' })

  const sleepTimer = setInterval(() => {
    const slept = service.sleepIdleAccounts()
    if (slept.length > 0) log.info(`put ${slept.length} idle account(s) to sleep`)
  }, SLEEP_CHECK_MS)

  const shutdown = async () => {
    clearInterval(sleepTimer)
    signIns.stop()
    prober.dispose()
    // Window positions and the open tab windows as they are now; then the windows disappear while
    // the rest is saved. Closing them must not move pages back, and no page or popup may veto it.
    saveWindowState()
    saveTabWindows()
    engine.prepareForQuit()
    engine.prepareForRestart()
    for (const shown of [window, ...engine.tabWindowList()]) if (!shown.isDestroyed()) shown.hide()
    statePublisher.dispose()
    save()
    try {
      await Promise.race([Promise.all([sessions.flushAll(), copies.flush()]), new Promise((resolve) => setTimeout(resolve, 3000))])
    } catch (error) {
      log.warn('flushing website data failed', error)
    }
    accountNotifications.dispose()
    loginController.dispose()
    db.close()
    log.info('ZE Browser closed')
  }
  app.on('before-quit', (event) => {
    if (phase === 'stopped') return
    // Every quit request waits for the one shutdown; a second request cannot cut it short.
    event.preventDefault()
    if (phase === 'stopping') return
    phase = 'stopping'
    void shutdown().finally(() => {
      phase = 'stopped'
      app.quit()
    })
  })
  // Windows shutdown, restart or sign-out: save synchronously while the process is still alive.
  window.on('session-end', () => {
    phase = 'stopped'
    clearInterval(sleepTimer)
    engine.prepareForQuit()
    saveWindowState()
    saveTabWindows()
    save()
    db.close()
  })
  app.on('window-all-closed', () => app.quit())
}
