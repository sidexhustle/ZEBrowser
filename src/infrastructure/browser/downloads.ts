import { existsSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { shell, type DownloadItem, type Session, type WebContents } from 'electron'
import type { DownloadInfo, Notice } from '@core/ipc/contract'
import type { Logger } from '../platform/logger'
import { uniquePath } from './file-names'

interface Entry {
  info: DownloadInfo
  item: DownloadItem
  path: string
}

const MAX_LISTED = 30

/**
 * Standard downloads: files are saved to the Windows Downloads folder with a unique name,
 * progress is shown in the toolbar and finished files can be opened or shown in Explorer.
 */
export class DownloadManager {
  private readonly entries = new Map<string, Entry>()

  constructor(
    private readonly deps: {
      downloadsDir: () => string
      newId: () => string
      onChange: () => void
      notify: (notice: Notice) => void
      /** True (nothing is saved or listed) for a page that may not download. */
      refuse: (contents: WebContents) => boolean
      log: Logger
    },
  ) {}

  configure(ses: Session, accountId: string): void {
    ses.on('will-download', (event, item, contents) => {
      if (contents && this.deps.refuse(contents)) event.preventDefault()
      else this.track(accountId, item)
    })
  }

  list(): DownloadInfo[] {
    return [...this.entries.values()]
      .map((entry) => ({ ...entry.info }))
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, MAX_LISTED)
  }

  isDownloading(accountId: string): boolean {
    return [...this.entries.values()].some((entry) => entry.info.accountId === accountId && entry.info.state === 'progressing')
  }

  async open(id: string): Promise<void> {
    const entry = this.entries.get(id)
    if (entry?.info.state !== 'completed') return
    const error = await shell.openPath(entry.path)
    if (error) this.deps.notify({ message: `Could not open ${entry.info.fileName}: ${error}`, tone: 'error' })
  }

  showInFolder(id: string): void {
    const entry = this.entries.get(id)
    if (entry && existsSync(entry.path)) shell.showItemInFolder(entry.path)
  }

  cancel(id: string): void {
    const entry = this.entries.get(id)
    if (entry?.info.state === 'progressing') entry.item.cancel()
  }

  /** Removes finished, cancelled and failed downloads from the list (files stay on disk). */
  clear(): void {
    for (const [id, entry] of this.entries) if (entry.info.state !== 'progressing') this.entries.delete(id)
    this.deps.onChange()
  }

  private track(accountId: string, item: DownloadItem): void {
    const path = uniquePath(this.deps.downloadsDir(), item.getFilename())
    item.setSavePath(path)
    const entry: Entry = {
      item,
      path,
      info: {
        id: this.deps.newId(),
        accountId,
        fileName: basename(path),
        state: 'progressing',
        receivedBytes: 0,
        totalBytes: item.getTotalBytes(),
        startedAt: Date.now(),
      },
    }
    this.entries.set(entry.info.id, entry)
    this.deps.log.info(`download started (${extname(path) || 'no extension'})`)
    this.deps.onChange()
    item.on('updated', (_event, state) => {
      entry.info.receivedBytes = item.getReceivedBytes()
      entry.info.totalBytes = item.getTotalBytes()
      entry.info.state = state === 'interrupted' ? 'interrupted' : 'progressing'
      this.deps.onChange()
    })
    item.once('done', (_event, state) => {
      entry.info.receivedBytes = item.getReceivedBytes()
      entry.info.state = state
      this.deps.onChange()
      if (state === 'completed') this.deps.notify({ message: `Downloaded ${entry.info.fileName}`, tone: 'success' })
      else if (state === 'interrupted') this.deps.notify({ message: `Download of ${entry.info.fileName} failed`, tone: 'error' })
    })
  }
}
