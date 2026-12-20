import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { ID_PATTERN } from '@core/domain/backup'
import type { ClearDataScope } from '@core/domain/types'
import type { PendingDeletions } from '../persistence/stores'
import type { Logger } from '../platform/logger'
import type { AccountSessions } from './account-sessions'

/**
 * Deletes the local login data of removed accounts.
 *
 * Chromium keeps an opened session's files locked until the app exits, so deletion is recorded
 * first and the folder is removed either immediately (session never opened in this run) or at
 * the next start, before any session is opened. The account id is never reused.
 */
export class ProfileCleaner {
  constructor(private readonly deps: { browserDir: string; pending: PendingDeletions; sessions: AccountSessions; log: Logger }) {}

  folderOf(accountId: string): string {
    return join(this.deps.browserDir, 'Partitions', accountId)
  }

  /**
   * Call at start-up before any account session is opened. Login data of accounts that exist in
   * the loaded settings is never removed (for example after restoring an older copy).
   */
  async retryPending(existing: ReadonlySet<string>): Promise<void> {
    for (const accountId of await this.deps.pending.list()) {
      if (existing.has(accountId)) {
        this.deps.pending.remove(accountId)
        this.deps.log.warn(`kept login data of an existing account that was listed for removal (${accountId})`)
      } else if (this.removeFolder(accountId)) this.deps.pending.remove(accountId)
      else this.deps.log.warn(`login data of a deleted account is still locked; retrying at next start (${accountId})`)
    }
  }

  /**
   * Clears website data of an existing account. Its session folder stays; 'everything' signs it
   * out of all websites (cookies, storage, service workers, caches), 'cache' keeps its logins.
   * Remembered website permissions and zoom levels are application settings and are kept.
   */
  async clearSiteData(accountId: string, scope: ClearDataScope): Promise<void> {
    if (!ID_PATTERN.test(accountId)) throw new Error('Unexpected account id.')
    const ses = this.deps.sessions.get(accountId)
    if (scope === 'everything') {
      await ses.clearStorageData()
      await ses.clearAuthCache()
    }
    await ses.clearCache()
    await ses.clearCodeCaches({})
    if (scope === 'everything') await ses.cookies.flushStore()
    this.deps.log.info(`cleared website data of an account (${scope})`)
  }

  deleteAccountData(accountId: string): void {
    if (!ID_PATTERN.test(accountId)) {
      this.deps.log.error('refusing to delete login data: unexpected account id')
      return
    }
    this.deps.pending.add(accountId)
    const opened = this.deps.sessions.peek(accountId)
    void (async () => {
      if (opened) {
        try {
          await opened.clearStorageData()
          await opened.clearCache()
          await opened.clearAuthCache()
        } catch (error) {
          this.deps.log.warn('clearing login data failed; the folder is removed at next start', error)
        }
      }
      if (!opened && this.removeFolder(accountId)) this.deps.pending.remove(accountId)
    })()
  }

  private removeFolder(accountId: string): boolean {
    const folder = this.folderOf(accountId)
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 })
    } catch {
      // Locked files: retried at the next start.
    }
    return !existsSync(folder)
  }
}
