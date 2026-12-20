import { mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'
import {
  BACKUP_LIMITS,
  backupBookmarks,
  createBackup,
  parseBackup,
  parsePortableLogins,
  type BackupContent,
  type BackupExtras,
  type BackupTabs,
  type ProtectedPasswords,
} from '@core/domain/backup'
import { placeImport, type ImportPlacement } from '@core/domain/bookmark-html'
import { BookmarkError } from '@core/domain/bookmarks'
import type { PortableLogin } from '@core/domain/logins'
import { normalizeUrl } from '@core/domain/navigation'
import type { WorkspaceConfig } from '@core/domain/types'
import type { CommandResult, ImportChoice } from '@core/ipc/contract'
import { WorkspaceError, type WorkspaceService } from '@modules/workspace/workspace-service'
import type { BookmarkStore } from '../persistence/bookmark-store'
import type { LoginStore } from '../persistence/login-store'
import type { PermissionStore } from '../persistence/stores'
import type { Logger } from '../platform/logger'
import { FILE_PASSWORD_MIN, openPasswords, sealPasswords, VaultError } from './vault'

const PENDING_TTL_MS = 10 * 60 * 1000
const FILTERS = [{ name: 'ZE Browser configuration', extensions: ['json'] }]

function stamp(date = new Date()): string {
  return date.toISOString().slice(0, 19).replace(/[:T]/gu, '-')
}

interface PendingImport {
  config: WorkspaceConfig
  passwords: ProtectedPasswords | null
  content: BackupContent
  /** The accounts on this computer when the preview was shown; the import is refused if they changed. */
  accountsAtPreview: string
  expires: number
}

/**
 * Configuration export and import: groups, accounts (with pictures and icons), settings,
 * bookmarks, open tabs, remembered website permissions and — only when the user includes them —
 * saved passwords encrypted with a file password. Never cookies, website storage, history, zoom
 * levels, window position or downloads. Imports are validated and previewed first; protected
 * passwords are decrypted and the bookmarks' placement checked before anything changes; a database
 * copy and a JSON copy of the current data are saved to data/backups before the import.
 */
export class BackupService {
  private readonly pending = new Map<string, PendingImport>()
  private applying = false

  constructor(
    private readonly deps: {
      window: BrowserWindow
      workspace: WorkspaceService
      logins: LoginStore
      permissions: PermissionStore
      bookmarks: BookmarkStore
      /** Copy of the database made before an import changes anything. */
      copyDatabase: () => Promise<void>
      newBookmarkId: () => string
      /** Automated tests only: saved passwords of the local loopback HTTP test site. */
      allowLoopbackHttp: boolean
      backupsDir: string
      newToken: () => string
      log: Logger
    },
  ) {}

  async exportToFile(options: { includePasswords: boolean; password?: string }): Promise<{
    status: 'saved' | 'cancelled'
    fileName?: string
    passwords?: number
    unreadablePasswords?: number
  }> {
    if (options.includePasswords && (options.password ?? '').length < FILE_PASSWORD_MIN) {
      throw new WorkspaceError(`Choose a file password of at least ${FILE_PASSWORD_MIN} characters.`)
    }
    const { canceled, filePath } = await dialog.showSaveDialog(this.deps.window, {
      title: 'Export configuration',
      defaultPath: join(app.getPath('documents'), `ze-browser-config-${stamp().slice(0, 10)}.json`),
      filters: FILTERS,
    })
    if (canceled || !filePath) return { status: 'cancelled' }
    const { logins, unreadable } = options.includePasswords ? this.deps.logins.exportReadable() : { logins: [], unreadable: 0 }
    const passwords = logins.length > 0 ? await sealPasswords(logins, options.password ?? '') : undefined
    const temporary = `${filePath}.tmp`
    const config = this.deps.workspace.getConfig()
    await writeFile(temporary, JSON.stringify(createBackup(config, new Date(), passwords, this.extras(config)), null, 2), 'utf8')
    await rename(temporary, filePath)
    this.deps.log.info(`configuration exported${passwords ? ' with protected saved passwords' : ''}`)
    return { status: 'saved', fileName: basename(filePath), passwords: logins.length, unreadablePasswords: unreadable }
  }

  async chooseImport(): Promise<ImportChoice> {
    const { canceled, filePaths } = await dialog.showOpenDialog(this.deps.window, {
      title: 'Import configuration',
      properties: ['openFile'],
      filters: FILTERS,
    })
    const file = filePaths[0]
    if (canceled || !file) return { status: 'cancelled' }
    const fileName = basename(file)
    if (statSync(file).size > BACKUP_LIMITS.fileBytes) {
      return { status: 'invalid', fileName, errors: ['The file is too large to be a ZE Browser configuration file.'] }
    }
    const result = parseBackup(await readFile(file, 'utf8'), { allowLoopbackHttp: this.deps.allowLoopbackHttp })
    if (!result.ok) return { status: 'invalid', fileName, errors: result.errors }
    try {
      this.placeBookmarks(result.content)
    } catch (error) {
      if (error instanceof WorkspaceError) return { status: 'invalid', fileName, errors: [error.message] }
      throw error
    }

    const now = Date.now()
    for (const [token, entry] of this.pending) if (entry.expires < now) this.pending.delete(token)
    const token = this.deps.newToken()
    this.pending.set(token, {
      config: result.config,
      passwords: result.passwords,
      content: result.content,
      accountsAtPreview: this.accountsKey(),
      expires: now + PENDING_TTL_MS,
    })
    const incoming = new Set(result.config.accounts.map((account) => account.id))
    const current = this.deps.workspace.getConfig().accounts
    const here = new Set(current.map((account) => account.id))
    const newTabs = Object.entries(result.content.tabs).filter(([accountId]) => !here.has(accountId))
    return {
      status: 'ready',
      token,
      fileName,
      exportedAt: result.preview.exportedAt,
      groups: result.preview.groups,
      accounts: result.preview.accounts,
      warnings: result.warnings,
      keptSignedIn: current.filter((account) => incoming.has(account.id)).length,
      removedAccounts: current.filter((account) => !incoming.has(account.id)).map((account) => account.name),
      passwords: result.preview.passwords,
      bookmarks: result.content.bookmarkCount,
      // Always a new folder "Imported" without a group (owner decision 2026-12-20).
      bookmarksTo: 'folder',
      tabs: newTabs.reduce((sum, [, value]) => sum + value.tabs.length, 0),
      tabsKept: current.filter((account) => incoming.has(account.id)).length,
      permissions: result.content.permissions.length,
    }
  }

  async applyImport(
    token: string,
    options: { password?: string; skipPasswords?: boolean; restorePermissions?: boolean } = {},
  ): Promise<CommandResult<'backup:applyImport'>> {
    if (this.applying) throw new WorkspaceError('An import is already running.')
    this.applying = true
    try {
      const entry = this.current(token)
      let logins: PortableLogin[] = []
      if (entry.passwords && !options.skipPasswords) {
        if (!options.password) throw new WorkspaceError('Enter the file password, or import without saved passwords.')
        if (!this.deps.logins.canStore()) {
          throw new WorkspaceError('Windows cannot encrypt passwords for this user. Import without saved passwords.')
        }
        let opened: unknown
        try {
          opened = await openPasswords(entry.passwords, options.password)
        } catch (error) {
          if (error instanceof VaultError) throw new WorkspaceError(`${error.message} Nothing was imported.`)
          throw error
        }
        const accountIds = new Set(entry.config.accounts.map((account) => account.id))
        const parsed = parsePortableLogins(opened, entry.passwords.count, accountIds, this.deps.allowLoopbackHttp)
        if (!parsed) throw new WorkspaceError('The saved passwords in the file are damaged. Nothing was imported.')
        logins = parsed
        // Decryption took a moment: the preview must still describe this computer.
        this.current(token)
      }
      // Checked again: the bookmarks may have changed since the preview.
      const placement = this.placeBookmarks(entry.content)
      this.pending.delete(token)
      await this.deps.copyDatabase()
      this.saveSafetyCopy()
      this.deps.workspace.importConfig(entry.config, entry.content.tabs)
      this.deps.workspace.saveIfDirty()
      // The accounts are imported; a part that fails now is reported and the others still restored.
      const problems: string[] = []
      const attempt = <T>(what: string, run: () => T, fallback: T): T => {
        try {
          return run()
        } catch (error) {
          this.deps.log.error(`${what} could not be imported`, error)
          problems.push(`The ${what} could not be saved.`)
          return fallback
        }
      }
      const merged = attempt('saved passwords', () => this.deps.logins.importMissing(logins), { added: 0, kept: 0 })
      const permissionsAdded =
        options.restorePermissions === false
          ? 0
          : attempt('website permissions', () => this.deps.permissions.importMissing(entry.content.permissions), 0)
      const bookmarks = attempt(
        'bookmarks',
        () => (this.deps.bookmarks.insertAll(placement.nodes), placement.bookmarks + placement.folders),
        0,
      )
      if (problems.length > 0) problems.push('Details are in the log file; the copy made before the import is in the backups folder.')
      this.deps.log.info(
        `configuration imported: ${merged.added} saved password(s), ${permissionsAdded} permission answer(s), ${bookmarks} bookmark(s) and folder(s)`,
      )
      return {
        status: 'imported',
        passwordsAdded: merged.added,
        passwordsKept: merged.kept,
        bookmarks,
        bookmarkFolder: bookmarks > 0 ? placement.folder : null,
        permissionsAdded,
        problems,
      }
    } finally {
      this.applying = false
    }
  }

  /** Where the file's bookmarks go (like Chrome imports); refuses what the bookmarks could not take. */
  private placeBookmarks(content: BackupContent): ImportPlacement {
    const placement = placeImport(this.deps.bookmarks.list(), content.bookmarks, this.deps.newBookmarkId, Date.now())
    try {
      this.deps.bookmarks.checkInsert(placement.nodes)
    } catch (error) {
      if (error instanceof BookmarkError)
        throw new WorkspaceError(`The bookmarks in the file cannot be added: ${error.message} Nothing was imported.`)
      throw error
    }
    return placement
  }

  /** Bookmarks, open tabs and website permissions of the accounts in `config`. */
  private extras(config: WorkspaceConfig): BackupExtras {
    const accountIds = new Set(config.accounts.map((account) => account.id))
    const tabs: Record<string, BackupTabs> = {}
    for (const [accountId, session] of Object.entries(this.deps.workspace.getRuntime().sessions)) {
      if (!accountIds.has(accountId)) continue
      const saved = session.tabs.filter((tab) => tab.state !== 'invalid-url' && normalizeUrl(tab.url))
      if (saved.length === 0) continue
      tabs[accountId] = {
        tabs: saved.map((tab) => ({ url: tab.url, title: tab.title })),
        active: Math.max(
          0,
          saved.findIndex((tab) => tab.id === session.activeTabId),
        ),
      }
    }
    return {
      bookmarks: backupBookmarks(this.deps.bookmarks.list()),
      tabs,
      permissions: this.deps.permissions.list().filter((decision) => accountIds.has(decision.accountId)),
    }
  }

  /** The pending import of a token, if it has not expired and the accounts have not changed since the preview. */
  private current(token: string): PendingImport {
    const entry = this.pending.get(token)
    if (!entry || entry.expires < Date.now()) throw new WorkspaceError('This import has expired. Choose the file again.')
    if (entry.accountsAtPreview !== this.accountsKey()) {
      this.pending.delete(token)
      throw new WorkspaceError('Your accounts changed after you chose the file. Choose the file again.')
    }
    return entry
  }

  private accountsKey(): string {
    return this.deps.workspace
      .getConfig()
      .accounts.map((account) => account.id)
      .sort()
      .join(',')
  }

  /** Copy of the current configuration in data/backups, written before an import replaces it. */
  private saveSafetyCopy(): void {
    mkdirSync(this.deps.backupsDir, { recursive: true })
    const target = join(this.deps.backupsDir, `before-import-${stamp()}.json`)
    const temporary = `${target}.tmp`
    const config = this.deps.workspace.getConfig()
    writeFileSync(temporary, JSON.stringify(createBackup(config, new Date(), undefined, this.extras(config)), null, 2), 'utf8')
    renameSync(temporary, target)
  }
}
