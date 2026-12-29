import { create } from 'zustand'
import type { BookmarkNode } from '@core/domain/bookmarks'
import type { SavedLoginInfo } from '@core/domain/logins'
import { NO_SIGN_IN_CHECK, type SignInCheckState } from '@core/domain/sign-in'
import type { AdblockState, AppInfo, DownloadInfo, FindState, PageSnapshot, PermissionDecision, PromptInfo } from '@core/ipc/contract'
import type { DesktopNotificationStatus } from '@core/ipc/notifications'
import type { UpdateState } from '@core/ipc/updates'

/** Desktop-only state pushed by the main process (empty defaults in mock mode). */
export interface BrowserState {
  downloads: DownloadInfo[]
  prompts: PromptInfo[]
  permissions: PermissionDecision[]
  /** Saved passwords (without the passwords) and the tabs that show a sign-in form. */
  logins: SavedLoginInfo[]
  loginFormTabs: string[]
  /** Bookmarks shared by all accounts, in display order within each folder. */
  bookmarks: BookmarkNode[]
  find: FindState | null
  /** Find bar opened by the user (it may have no query yet). */
  findOpen: boolean
  zoomPercent: number
  fullscreen: boolean
  adblock: AdblockState
  app: AppInfo | null
  notificationStatus: DesktopNotificationStatus
  updates: UpdateState
  signInCheck: SignInCheckState
  /** Still picture of the page while a menu or dialog covers it. */
  snapshot: PageSnapshot | null
}

export const useBrowserState = create<BrowserState>()(() => ({
  downloads: [],
  prompts: [],
  permissions: [],
  logins: [],
  loginFormTabs: [],
  bookmarks: [],
  find: null,
  findOpen: false,
  zoomPercent: 100,
  fullscreen: false,
  adblock: { status: 'active', listsUpdatedAt: null },
  app: null,
  notificationStatus: { supported: false, windowsRegistered: false },
  updates: { status: 'idle', canInstall: false },
  signInCheck: NO_SIGN_IN_CHECK,
  snapshot: null,
}))
