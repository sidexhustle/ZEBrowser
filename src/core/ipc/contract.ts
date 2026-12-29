import { z } from 'zod'
import {
  ACCOUNT_COLORS,
  CLEAR_DATA_SCOPES,
  SIDEBAR_WIDTH,
  SITE_ICONS,
  type AccountId,
  type AccountSession,
  type WorkspaceConfig,
} from '../domain/types'
import { BACKUP_LIMITS } from '../domain/backup'
import { BOOKMARK_LIMITS, type BookmarkNode } from '../domain/bookmarks'
import type { SavedLoginInfo } from '../domain/logins'
import type { SignInCheckState } from '../domain/sign-in'
import type { ShortcutIntent } from '../shortcuts'
import type { DesktopNotificationStatus } from './notifications'
import type { UpdateState } from './updates'

/**
 * Typed contract between the UI (renderer) and the main process.
 *
 * - The UI sends commands with `invoke(command, payload)`; the main process validates every
 *   payload with the schemas below and checks that the sender is the app's own UI.
 * - The main process pushes the complete `AppState` (throttled) and keyboard intents.
 * Websites never get access to this bridge.
 */
export { IPC_CHANNELS, type CommandReply } from './channels'

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9~_-]{0,127}$/u)
const text = (max: number) => z.string().max(max)
const delta = z.union([z.literal(-1), z.literal(1)])
const tabRef = z.object({ accountId: id, tabId: id })

const avatar = z.union([
  z.object({ kind: z.literal('initials'), text: text(2).optional() }),
  z.object({
    kind: z.literal('image'),
    src: z
      .string()
      .max(BACKUP_LIMITS.avatarBytes)
      .regex(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/u),
  }),
])

export const accountDraftSchema = z.object({
  /** Empty before the first group exists: the account then goes to a new default group. */
  groupId: z.union([id, z.literal('')]),
  name: z.string().trim().min(1).max(BACKUP_LIMITS.nameLength),
  homeUrl: text(BACKUP_LIMITS.urlLength),
  color: z.enum(ACCOUNT_COLORS),
  avatar,
  icon: z.enum(SITE_ICONS).optional(),
  neverSleep: z.boolean(),
  notifications: z.enum(['all', 'badge-only', 'off']),
})
export type AccountDraftInput = z.infer<typeof accountDraftSchema>

const settingsPatch = z
  .object({
    adblock: z.boolean(),
    sleepAfterMinutes: z
      .number()
      .int()
      .min(0)
      .max(24 * 60),
    notifications: z.boolean(),
    badgeStyle: z.enum(['count', 'dot']),
    startup: z.enum(['last-account', 'first-account']),
    theme: z.enum(['dark', 'light']),
    sidebarWidth: z.number().int().min(SIDEBAR_WIDTH.min).max(SIDEBAR_WIDTH.max),
    savePasswords: z.boolean(),
    bookmarksBar: z.boolean(),
  })
  .partial()

const rect = z.object({
  x: z.number().min(0).max(100_000),
  y: z.number().min(0).max(100_000),
  width: z.number().min(0).max(100_000),
  height: z.number().min(0).max(100_000),
})

const empty = z.object({}).strict()
const bookmarkTitle = text(1000)
const bookmarkIndex = z.number().int().min(0).max(BOOKMARK_LIMITS.nodes)

export const commandSchemas = {
  'state:get': empty,

  'account:select': z.object({ accountId: id }),
  'account:add': z.object({ draft: accountDraftSchema }),
  /** A copy directly below the account: its setup and remembered website permissions, never its login or saved passwords. */
  'account:duplicate': z.object({ accountId: id }),
  'account:update': z.object({ accountId: id, patch: accountDraftSchema.partial() }),
  'account:delete': z.object({ accountId: id }),
  'account:move': z.object({ accountId: id, delta }),
  'account:moveToGroup': z.object({ accountId: id, groupId: id }),
  'account:sleep': z.object({ accountId: id }),
  'account:sleepAllBackground': empty,
  'account:markRead': z.object({ accountId: id }),
  'account:clearData': z.object({ accountId: id, scope: z.enum(CLEAR_DATA_SCOPES) }),

  'group:add': z.object({ name: text(BACKUP_LIMITS.nameLength) }),
  'group:rename': z.object({ groupId: id, name: text(BACKUP_LIMITS.nameLength) }),
  'group:toggle': z.object({ groupId: id }),
  'group:move': z.object({ groupId: id, delta }),
  'group:delete': z.object({
    groupId: id,
    mode: z.union([z.object({ kind: z.literal('move-accounts'), targetGroupId: id }), z.object({ kind: z.literal('delete-accounts') })]),
  }),

  'settings:update': z.object({ patch: settingsPatch }),

  /**
   * Bookmarks (main window only; see `bookmarks:open`). Folder null: the bookmarks bar; `groupId`:
   * the account group of an item added directly on the bar (null or missing: no group).
   */
  'bookmarks:add': z.object({
    parentId: id.nullable(),
    title: bookmarkTitle,
    url: text(BACKUP_LIMITS.urlLength),
    index: bookmarkIndex.optional(),
    icon: text(BOOKMARK_LIMITS.iconChars).optional(),
    groupId: id.nullable().optional(),
  }),
  'bookmarks:addFolder': z.object({
    parentId: id.nullable(),
    title: bookmarkTitle,
    index: bookmarkIndex.optional(),
    groupId: id.nullable().optional(),
  }),
  /** Bookmarks the page of a tab, once per address; `icon` is its website icon made small by the UI. */
  'bookmarks:addTab': tabRef.extend({ icon: text(BOOKMARK_LIMITS.iconChars).optional() }),
  /** `icon`: a small PNG image, or null for the automatic icon (the website's icon when its page is opened). */
  'bookmarks:update': z.object({
    bookmarkId: id,
    title: bookmarkTitle.optional(),
    url: text(BACKUP_LIMITS.urlLength).optional(),
    icon: text(BOOKMARK_LIMITS.iconChars).nullable().optional(),
  }),
  /** The website icon of a page that finished loading: given to bookmarks of that address that have none. */
  'bookmarks:pageIcon': z.object({ url: text(BACKUP_LIMITS.urlLength), icon: text(BOOKMARK_LIMITS.iconChars) }),
  /** Downloads an image the user pasted the link of (account picture, bookmark icon); nothing is stored. */
  'image:download': z.object({ url: text(4096) }),
  /** `index`: the position among the folder's items once the item has been taken out of its old place. */
  'bookmarks:move': z.object({ bookmarkId: id, parentId: id.nullable(), index: bookmarkIndex }),
  'bookmarks:delete': z.object({ bookmarkId: id }),
  /** Several items at once, keeping their order; `index` as for `bookmarks:move` (without the moved items). */
  'bookmarks:moveMany': z.object({
    bookmarkIds: z.array(id).min(1).max(BOOKMARK_LIMITS.nodes),
    parentId: id.nullable(),
    index: bookmarkIndex,
  }),
  'bookmarks:deleteMany': z.object({ bookmarkIds: z.array(id).min(1).max(BOOKMARK_LIMITS.nodes) }),
  /** The account group of items on the bookmarks bar (null: no group — shown only in Settings). */
  'bookmarks:setGroup': z.object({ bookmarkIds: z.array(id).min(1).max(BOOKMARK_LIMITS.nodes), groupId: id.nullable() }),
  /** Opens the bookmarks directly in a folder as new tabs of the current account. */
  'bookmarks:openAll': z.object({ bookmarkId: id }),
  /**
   * Opens a bookmark in the page shown in the sender's window (a tab window: its own tab) or, with
   * `newTab`, in a new background tab of the current account. The main process reads the address.
   */
  'bookmarks:open': z.object({ bookmarkId: id, newTab: z.boolean().optional() }),
  /** Adds the bookmarks of a bookmarks HTML file (Chrome, Edge, …) the user chooses, placed like Chrome does. */
  'bookmarks:import': empty,
  /** Saves all bookmarks as a bookmarks HTML file in the format of Chrome's export (Chrome and Edge import it). */
  'bookmarks:export': empty,

  'tab:select': tabRef,
  'tab:open': z.object({ accountId: id, url: text(BACKUP_LIMITS.urlLength).optional(), background: z.boolean().optional() }),
  'tab:close': tabRef,
  'tab:reopen': z.object({ accountId: id }),
  /** Closes the account's tabs left or right of a tab (each can be reopened). */
  'tab:closeSide': tabRef.extend({ side: z.enum(['left', 'right']) }),
  'tab:navigate': tabRef.extend({ input: text(BACKUP_LIMITS.urlLength) }),
  'tab:back': tabRef,
  'tab:forward': tabRef,
  'tab:reload': tabRef,
  'tab:stop': tabRef,
  'tab:home': tabRef,
  /** Moves a tab into its own window (for example on a second monitor). */
  'tab:openWindow': tabRef,
  /** Moves a tab shown in its own window back into the main window and shows it there. */
  'tab:returnToMainWindow': tabRef,
  /** Brings the window of a tab shown in its own window to the front. */
  'tab:focusWindow': tabRef,

  /**
   * Where the active web page is drawn (CSS pixels of the UI) and whether a menu/dialog covers it.
   * `snapshot`: the overlay covers only part of the page, so show a still picture of it meanwhile.
   */
  'view:layout': z.object({ bounds: rect.nullable(), overlay: z.boolean(), snapshot: z.boolean().optional() }),
  'view:focusPage': empty,
  'find:query': z.object({ text: text(500), forward: z.boolean(), findNext: z.boolean() }),
  'find:stop': empty,
  'zoom:change': z.object({ action: z.enum(['in', 'out', 'reset']) }),
  'window:toggleFullscreen': empty,
  /** A tab window closes itself like its X button (Ctrl+W): its page and popups go back to the main window. */
  'window:close': empty,

  'prompt:respond': z.object({ promptId: id, allow: z.boolean(), remember: z.boolean() }),
  'permissions:revoke': z.object({ accountId: id, origin: text(2048), permission: text(64) }),
  'notifications:enableWindows': empty,
  'notifications:disableWindows': empty,

  'download:open': z.object({ downloadId: id }),
  'download:showInFolder': z.object({ downloadId: id }),
  'download:cancel': z.object({ downloadId: id }),
  'download:clear': empty,

  'backup:export': z.object({ includePasswords: z.boolean(), password: text(1024).optional() }),
  'backup:chooseImport': empty,
  'backup:applyImport': z.object({
    token: id,
    password: text(1024).optional(),
    skipPasswords: z.boolean().optional(),
    /** Restore the file's remembered website permissions (answers given on this computer are kept). */
    restorePermissions: z.boolean().optional(),
  }),

  /** Saved passwords: explicit toolbar actions on the shown page of the active account. */
  'logins:fill': tabRef.extend({ loginId: id }),
  'logins:saveFromPage': tabRef,
  'logins:delete': z.object({ loginId: id }),
  /** The password of a saved login, for Show and Copy in the app's own UI (never pushed with the state). */
  'logins:reveal': z.object({ loginId: id }),

  /** Finds accounts that are not signed in: all of them, or one again. The result arrives with the state. */
  'signin:check': z.object({ accountId: id.optional() }),
  'signin:stop': empty,
  /** Shows the account's website, so the user can sign in there. */
  'signin:open': z.object({ accountId: id }),

  'adblock:update': empty,
  'performance:memory': empty,
  'app:openDataFolder': empty,
  /** Portable Windows build: a desktop shortcut with the ZE icon that starts this copy. */
  'app:createDesktopShortcut': empty,
  'updates:check': empty,
  'updates:install': empty,
  'updates:openRelease': empty,
} as const

export type CommandName = keyof typeof commandSchemas

/**
 * The only commands the interface of a tab window may send; a command naming a tab must name the
 * window's own tab, and `prompt:respond` must answer a question of that tab (checked by the main
 * process). Everything else — accounts, settings, backups, showing saved passwords — stays with
 * the main window.
 */
export const TAB_WINDOW_COMMANDS: ReadonlySet<CommandName> = new Set<CommandName>([
  'state:get',
  'tab:navigate',
  'tab:back',
  'tab:forward',
  'tab:reload',
  'tab:stop',
  'tab:home',
  'tab:returnToMainWindow',
  'view:layout',
  'view:focusPage',
  'find:query',
  'find:stop',
  'zoom:change',
  'window:toggleFullscreen',
  'window:close',
  'prompt:respond',
  'logins:fill',
  'logins:saveFromPage',
  'bookmarks:open',
])
/** What the UI sends. */
export type CommandPayload<C extends CommandName> = z.input<(typeof commandSchemas)[C]>
/** What the main process receives after validation. */
export type CommandInput<C extends CommandName> = z.output<(typeof commandSchemas)[C]>

export type ImportChoice =
  | { status: 'cancelled' }
  | { status: 'invalid'; fileName: string; errors: string[] }
  | {
      status: 'ready'
      token: string
      fileName: string
      exportedAt: string | null
      groups: number
      accounts: number
      warnings: string[]
      /** Accounts that already exist on this computer and stay signed in. */
      keptSignedIn: number
      /** Current accounts that are not in the file: removed together with their saved logins. */
      removedAccounts: string[]
      /** Number of saved passwords in the file (protected by the file password), or null. */
      passwords: number | null
      /** Bookmarks and folders in the file, and where they will go. */
      bookmarks: number
      bookmarksTo: 'bar' | 'folder'
      /** Open tabs restored for accounts that are new on this computer. */
      tabs: number
      /** Accounts already here that keep their open tabs. */
      tabsKept: number
      /** Remembered website permission answers in the file. */
      permissions: number
    }

interface CommandResults {
  'state:get': AppState
  'account:add': { accountId: string }
  'account:duplicate': { accountId: string }
  'group:add': { groupId: string }
  'bookmarks:add': { bookmarkId: string }
  'bookmarks:addFolder': { bookmarkId: string }
  /** `added` is false when the address was already bookmarked (that bookmark is returned). */
  'bookmarks:addTab': { bookmarkId: string; added: boolean }
  'bookmarks:delete': { removed: number }
  'bookmarks:deleteMany': { removed: number }
  'bookmarks:openAll': { opened: number }
  'bookmarks:import': BookmarkImportResult
  'bookmarks:export': { status: 'saved' | 'cancelled'; fileName?: string; bookmarks?: number }
  'backup:export': { status: 'saved' | 'cancelled'; fileName?: string; passwords?: number; unreadablePasswords?: number }
  'backup:chooseImport': ImportChoice
  'backup:applyImport': {
    status: 'imported'
    passwordsAdded: number
    passwordsKept: number
    bookmarks: number
    /** New folder that received the bookmarks, or null when they went onto the empty bookmarks bar. */
    bookmarkFolder: string | null
    permissionsAdded: number
    /** Parts that could not be restored after the accounts were imported (explained in the message). */
    problems: string[]
  }
  'image:download': { dataUrl: string }
  'logins:fill': { status: 'filled' | 'no-form' }
  'logins:saveFromPage': { status: 'saved' | 'updated' | 'unchanged' | 'no-password'; username?: string }
  'logins:reveal': { password: string }
  'performance:memory': MemoryUsage
  'app:createDesktopShortcut': { fileName: string }
}
export type CommandResult<C extends CommandName> = C extends keyof CommandResults ? CommandResults[C] : void

/** Result of importing a bookmarks file. */
export type BookmarkImportResult =
  | { status: 'cancelled' }
  | {
      status: 'imported'
      fileName: string
      bookmarks: number
      folders: number
      /** Entries that are not web addresses the app can open. */
      skipped: number
      /** Whether items went directly onto the bookmarks bar, and the new folder that received the others. */
      onBar: boolean
      folder: string | null
    }

/** Memory used by the app right now, measured on request (Settings › Performance). */
export interface MemoryUsage {
  /** Awake accounts with live pages, largest first. */
  accounts: { accountId: string; megabytes: number; processes: number }[]
  /** The app's interface, GPU, network and helper processes, shared by all accounts. */
  sharedMegabytes: number
  totalMegabytes: number
}

export interface DownloadInfo {
  id: string
  accountId: string
  fileName: string
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted'
  receivedBytes: number
  totalBytes: number
  startedAt: number
}

export type PromptInfo = (
  | {
      id: string
      kind: 'permission'
      accountId: string
      origin: string
      /** Electron permission name, e.g. "notifications", "media", "geolocation". */
      permission: string
      /** Plain-language description, e.g. "use your camera and microphone". */
      description: string
    }
  | { id: string; kind: 'external'; accountId: string; origin: string; url: string; protocol: string }
  /** "Save password?" after a sign-in; never carries the password itself. */
  | { id: string; kind: 'save-login'; accountId: string; origin: string; username: string; update: boolean }
) & {
  /** The tab whose page asked (also for its sign-in popups); the question is shown in that tab's window. */
  tabId?: string
}

export interface PermissionDecision {
  accountId: string
  origin: string
  permission: string
  allow: boolean
}

export interface FindState {
  tabId: string
  text: string
  activeMatch: number
  matches: number
}

export interface AdblockState {
  status: 'off' | 'loading' | 'active' | 'unavailable'
  /** When the filter lists in use were downloaded (ISO date), if known. */
  listsUpdatedAt: string | null
  error?: string
}

export interface AppInfo {
  version: string
  electron: string
  chrome: string
  dataDir: string
  portable: boolean
}

/** Frequently changing part of the workspace: tabs, loading states, unread counts. */
export interface WorkspaceRuntime {
  sessions: Record<AccountId, AccountSession>
  activeAccountId: AccountId | null
  /** Requests blocked by the global adblock since the app started. */
  blockedCount: number
  /** No workspace yet: the welcome screen is shown. */
  firstLaunch: boolean
}

/** Everything the UI shows; pushed by the main process whenever it changes. */
export interface AppState {
  revision: number
  /** Changes whenever groups, accounts or settings change. */
  configRevision: number
  /** Groups, accounts and settings; omitted when unchanged since the previous state sent. */
  config?: WorkspaceConfig
  runtime: WorkspaceRuntime
  downloads: DownloadInfo[]
  prompts: PromptInfo[]
  permissions: PermissionDecision[]
  /** Saved passwords without the passwords themselves. */
  logins: SavedLoginInfo[]
  /** Bookmarks shared by all accounts; omitted when unchanged since the previous state sent. */
  bookmarks?: BookmarkNode[]
  /** Tabs whose page shows a sign-in form. */
  loginFormTabs: string[]
  /** Find in the page shown in the receiving window. */
  find: FindState | null
  /** Zoom of the page shown in the receiving window, in percent. */
  zoomPercent: number
  /** The receiving window is in full screen. */
  fullscreen: boolean
  adblock: AdblockState
  notificationStatus: DesktopNotificationStatus
  updates: UpdateState
  /** Accounts that are not signed in, as found by the latest check (main window only). */
  signInCheck: SignInCheckState
  app: AppInfo
}

export interface Notice {
  message: string
  tone: 'info' | 'success' | 'error'
}

/** API exposed to the UI as `window.ze` by the preload script. */
/** Still picture of the active page, shown in its place while a menu or dialog covers it. */
export interface PageSnapshot {
  tabId: string
  /** JPEG image as a data: URL (allowed by the UI's content security policy). */
  dataUrl: string
}

export interface ZeBridge {
  invoke<C extends CommandName>(command: C, payload: CommandPayload<C>): Promise<CommandResult<C>>
  onState(listener: (state: AppState) => void): () => void
  onIntent(listener: (intent: ShortcutIntent) => void): () => void
  onNotice(listener: (notice: Notice) => void): () => void
  /** A picture of the page to show under an overlay, or null when the live page is shown again. */
  onSnapshot(listener: (snapshot: PageSnapshot | null) => void): () => void
}
