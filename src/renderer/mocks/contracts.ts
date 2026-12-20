import type { AccountId, PageState, WorkspaceConfig } from '@core/domain/types'

/**
 * Boundaries between the UI and the platform. The prototype uses the mock
 * implementations in src/mocks; the Electron app will provide real ones (via a preload
 * bridge) without changing the UI. The frontend never imports Electron directly.
 */

export interface PageLoadResult {
  state: PageState
  title: string
  audible?: boolean
  /** Requests blocked by the global adblock while loading. */
  blocked?: number
}

/** Owns the isolated browser sessions (one per account) and their web views. */
export interface BrowserEngine {
  loadPage(accountId: AccountId, url: string, options: { adblock: boolean }): Promise<PageLoadResult>
  /** Recreates the web views of a sleeping account. */
  wakeAccount(accountId: AccountId): Promise<void>
  /** Discards the web views of an account to free memory; its login session is kept. */
  sleepAccount(accountId: AccountId): void
  /** Deletes the isolated session data (cookies, storage) of a deleted account. */
  deleteAccountData(accountId: AccountId): void
}

export interface StoredWorkspace {
  config: WorkspaceConfig
  lastAccountId: AccountId | null
}

/** Persists configuration (never session data). */
export interface ConfigStore {
  load(): StoredWorkspace | null
  save(data: StoredWorkspace): void
  clear(): void
}

/** File dialogs for backup and restore. */
export interface FileService {
  saveText(suggestedName: string, text: string): Promise<boolean>
  openText(accept: string): Promise<{ name: string; text: string } | null>
}

export interface Services {
  engine: BrowserEngine
  config: ConfigStore
  files: FileService
}
