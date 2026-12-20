import { statSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'
import { bookmarksFileName, placeImport, readBookmarksFile, writeBookmarksFile } from '@core/domain/bookmark-html'
import { BOOKMARK_LIMITS, BookmarkError } from '@core/domain/bookmarks'
import type { BookmarkImportResult } from '@core/ipc/contract'
import type { BookmarkStore } from '../persistence/bookmark-store'
import type { Logger } from '../platform/logger'

const FILTERS = [
  { name: 'Bookmarks file', extensions: ['html', 'htm'] },
  { name: 'All files', extensions: ['*'] },
]

/**
 * Bookmarks HTML files for Chrome and Edge: export writes Chrome's format, import reads files of
 * Chrome, Edge and other browsers and places them like Chrome. Nothing changes when a file is refused.
 */
export class BookmarkFiles {
  constructor(
    private readonly deps: {
      window: BrowserWindow
      store: BookmarkStore
      newId: () => string
      log: Logger
    },
  ) {}

  async importFromFile(): Promise<BookmarkImportResult> {
    const { canceled, filePaths } = await dialog.showOpenDialog(this.deps.window, {
      title: 'Import bookmarks',
      properties: ['openFile'],
      filters: FILTERS,
    })
    const file = filePaths[0]
    if (canceled || !file) return { status: 'cancelled' }
    if (statSync(file).size > BOOKMARK_LIMITS.fileBytes) throw new BookmarkError('The file is too large to be a bookmarks file.')
    const parsed = readBookmarksFile(await readFile(file, 'utf8'))
    if (!parsed.ok) throw new BookmarkError(parsed.error)
    const placement = placeImport(this.deps.store.list(), parsed.items, this.deps.newId, Date.now())
    this.deps.store.insertAll(placement.nodes)
    this.deps.log.info(`bookmarks imported: ${placement.bookmarks} bookmark(s), ${placement.folders} folder(s), ${parsed.skipped} skipped`)
    return {
      status: 'imported',
      fileName: basename(file),
      bookmarks: placement.bookmarks,
      folders: placement.folders,
      skipped: parsed.skipped,
      onBar: placement.onBar,
      folder: placement.folder,
    }
  }

  async exportToFile(): Promise<{ status: 'saved' | 'cancelled'; fileName?: string; bookmarks?: number }> {
    const { canceled, filePath } = await dialog.showSaveDialog(this.deps.window, {
      title: 'Export bookmarks',
      defaultPath: join(app.getPath('documents'), bookmarksFileName(new Date())),
      filters: FILTERS.slice(0, 1),
    })
    if (canceled || !filePath) return { status: 'cancelled' }
    const nodes = this.deps.store.list()
    const temporary = `${filePath}.tmp`
    await writeFile(temporary, writeBookmarksFile(nodes, Date.now()), 'utf8')
    await rename(temporary, filePath)
    this.deps.log.info('bookmarks exported')
    return { status: 'saved', fileName: basename(filePath), bookmarks: nodes.filter((node) => node.kind === 'link').length }
  }
}
