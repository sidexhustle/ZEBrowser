import { mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'
import { BACKUP_LIMITS, createBackup, parseBackup, parsePortableLogins, type ProtectedPasswords } from '@core/domain/backup'
import type { PortableLogin } from '@core/domain/logins'
import type { WorkspaceConfig } from '@core/domain/types'
import type { ImportChoice } from '@core/ipc/contract'
import { WorkspaceError, type WorkspaceService } from '@modules/workspace/workspace-service'
import type { LoginStore } from '../persistence/login-store'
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
  /** The accounts on this computer when the preview was shown; the import is refused if they changed. */
  accountsAtPreview: string
  expires: number
}

/**
 * Configuration export and import: groups, accounts (with pictures and icons), settings and —
 * only when the user includes them — saved passwords encrypted with a file password. Never
 * cookies or website data. Imports are validated and previewed first; protected passwords are
 * decrypted before anything changes; a copy of the current configuration is saved to
 * data/backups before the import replaces it.
 */
export class BackupService {
  private readonly pending = new Map<string, PendingImport>()
  private applying = false

  constructor(
    private readonly deps: {
      window: BrowserWindow
      workspace: WorkspaceService
      logins: LoginStore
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
    await writeFile(temporary, JSON.stringify(createBackup(this.deps.workspace.getConfig(), new Date(), passwords), null, 2), 'utf8')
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
    const result = parseBackup(await readFile(file, 'utf8'))
    if (!result.ok) return { status: 'invalid', fileName, errors: result.errors }

    const now = Date.now()
    for (const [token, entry] of this.pending) if (entry.expires < now) this.pending.delete(token)
    const token = this.deps.newToken()
    this.pending.set(token, {
      config: result.config,
      passwords: result.passwords,
      accountsAtPreview: this.accountsKey(),
      expires: now + PENDING_TTL_MS,
    })
    const incoming = new Set(result.config.accounts.map((account) => account.id))
    const current = this.deps.workspace.getConfig().accounts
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
    }
  }

  async applyImport(
    token: string,
    options: { password?: string; skipPasswords?: boolean } = {},
  ): Promise<{ status: 'imported'; passwordsAdded: number; passwordsKept: number }> {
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
      this.pending.delete(token)
      this.saveSafetyCopy()
      this.deps.workspace.importConfig(entry.config)
      this.deps.workspace.saveIfDirty()
      let merged: { added: number; kept: number }
      try {
        merged = this.deps.logins.importMissing(logins)
      } catch (error) {
        this.deps.log.error('saved passwords could not be imported', error)
        throw new WorkspaceError('The accounts were imported, but the saved passwords could not be saved. Details are in the log file.')
      }
      this.deps.log.info(`configuration imported${logins.length ? ` with ${merged.added} saved password(s)` : ''}`)
      return { status: 'imported', passwordsAdded: merged.added, passwordsKept: merged.kept }
    } finally {
      this.applying = false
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
    writeFileSync(temporary, JSON.stringify(createBackup(this.deps.workspace.getConfig()), null, 2), 'utf8')
    renameSync(temporary, target)
  }
}
