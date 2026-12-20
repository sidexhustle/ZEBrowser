/**
 * Core domain model of the multi-account browser.
 *
 * Identifiers are opaque strings that stay stable when an account is renamed, moved to
 * another group or pointed at another site. Persistent configuration (Account,
 * AccountGroup, AppSettings) is kept separate from runtime state (AccountSession), so
 * configuration can be exported/imported without any session data.
 */

export type AccountId = string
export type GroupId = string
export type TabId = string
/** Known site id (e.g. "linkedin") or "custom:<host>" for any other website. */
export type SiteId = string

export const ACCOUNT_COLORS = [
  'red',
  'orange',
  'amber',
  'lime',
  'green',
  'teal',
  'cyan',
  'blue',
  'indigo',
  'violet',
  'pink',
  'slate',
] as const
export type AccountColor = (typeof ACCOUNT_COLORS)[number]

/** Generic icon set used for websites (no third-party brand assets). */
export const SITE_ICONS = [
  'users',
  'messages',
  'camera',
  'briefcase',
  'globe',
  'shopping',
  'newspaper',
  'video',
  'mail',
  'gamepad',
  'music',
] as const
export type SiteIconKey = (typeof SITE_ICONS)[number]

/** Which locally generated mock page layout represents a site in the prototype. */
export type PageTemplate = 'social' | 'forum' | 'gallery' | 'professional' | 'generic'

export interface SiteProfile {
  id: SiteId
  name: string
  domain: string
  icon: SiteIconKey
  color: AccountColor
  template: PageTemplate
}

export type AccountAvatar = { kind: 'initials'; text?: string } | { kind: 'image'; src: string }

export interface AccountGroup {
  id: GroupId
  name: string
  collapsed: boolean
}

export type NotificationMode = 'all' | 'badge-only' | 'off'

/** Longest account name the account form accepts (backups and the UI contract allow longer ones). */
export const ACCOUNT_NAME_MAX = 60

export interface Account {
  id: AccountId
  groupId: GroupId
  siteId: SiteId
  name: string
  homeUrl: string
  color: AccountColor
  avatar: AccountAvatar
  /** Website icon chosen by the user; defaults to the detected site's icon. */
  icon?: SiteIconKey
  neverSleep: boolean
  notifications: NotificationMode
}

export type ThemePreference = 'dark' | 'light'

export interface AppSettings {
  /** Global adblock: applies to every account and every site. */
  adblock: boolean
  /** Put background accounts to sleep after this many minutes; 0 = never. */
  sleepAfterMinutes: number
  notifications: boolean
  badgeStyle: 'count' | 'dot'
  startup: 'last-account' | 'first-account'
  theme: ThemePreference
  /** Sidebar width in pixels (below the rail threshold only avatars are shown). */
  sidebarWidth: number
  /** Offer to save the password after signing in on a website. */
  savePasswords: boolean
  /** Show the bookmarks bar below the toolbar. */
  bookmarksBar: boolean
}

export const SIDEBAR_WIDTH = { default: 248, min: 64, max: 420 } as const

export type PageState = 'ready' | 'loading' | 'unavailable' | 'crashed' | 'invalid-url'

export interface BrowserTab {
  id: TabId
  url: string
  title: string
  state: PageState
  audible: boolean
  canGoBack: boolean
  canGoForward: boolean
  /** Website icon as a data: URL (fetched through the account's own session), if known. */
  favicon: string | null
  /** Plain-language reason when the page could not be loaded. */
  error?: string
  /** Shown in its own window instead of the main window (never saved). */
  detached?: boolean
}

/** A recently closed tab that can be reopened (Ctrl+Shift+T). */
export interface ClosedTab {
  id: TabId
  url: string
  title: string
}

export interface AccountSession {
  accountId: AccountId
  sleeping: boolean
  /** True while a sleeping account is being woken up (loading). */
  waking: boolean
  tabs: BrowserTab[]
  activeTabId: TabId | null
  closedTabs: ClosedTab[]
  /** Direct notifications (shown as a count). */
  unread: number
  /** Indirect activity without a count (shown as a dot). */
  activity: boolean
  lastActiveAt: number
}

/** Everything that is saved and can be exported (no session data). */
export interface WorkspaceConfig {
  groups: AccountGroup[]
  accounts: Account[]
  settings: AppSettings
}

export interface WorkspaceSnapshot extends WorkspaceConfig {
  sessions: Record<AccountId, AccountSession>
  activeAccountId: AccountId | null
  /** Requests blocked by the global adblock since the app started. */
  blockedCount: number
}

/** What "Clear website data" removes for one account: the cache only, or everything (signs it out). */
export const CLEAR_DATA_SCOPES = ['cache', 'everything'] as const
export type ClearDataScope = (typeof CLEAR_DATA_SCOPES)[number]

export const DEFAULT_SETTINGS: AppSettings = {
  adblock: true,
  sleepAfterMinutes: 15,
  notifications: true,
  badgeStyle: 'count',
  startup: 'last-account',
  theme: 'dark',
  sidebarWidth: SIDEBAR_WIDTH.default,
  savePasswords: true,
  bookmarksBar: true,
}
