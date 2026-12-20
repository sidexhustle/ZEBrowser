import { BOOKMARK_LIMITS, childrenOf, type BookmarkNode } from '@core/domain/bookmarks'
import { pluralize } from '@core/domain/identity'
import type { CommandName, CommandPayload, CommandResult } from '@core/ipc/contract'
import { bridge } from '@/platform/bridge'
import { useUi } from '@/state/ui-store'

/** Bookmark the page of the current tab (Ctrl+D): the star in the address field listens for it. */
export const BOOKMARK_PAGE_EVENT = 'ze:bookmark-page'

/** Sends a bookmark command; a problem is shown as a message and gives null. */
export async function bookmarkCommand<C extends CommandName>(command: C, payload: CommandPayload<C>): Promise<CommandResult<C> | null> {
  if (!bridge) return null
  try {
    return await bridge.invoke(command, payload)
  } catch (error) {
    useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
    return null
  }
}

/** Opens a bookmark in the page shown in this window, or with `newTab` in a new background tab. */
export function openBookmark(bookmarkId: string, newTab = false): void {
  void bookmarkCommand('bookmarks:open', { bookmarkId, newTab })
}

/** Ctrl+click or middle-click: a new background tab, like in Chrome and Edge. */
export function wantsNewTab(event: { ctrlKey: boolean; metaKey: boolean; button: number }): boolean {
  return event.ctrlKey || event.metaKey || event.button === 1
}

/**
 * The website icon of a tab as a small PNG for a bookmark (bookmarks keep icons small), or
 * undefined when it cannot be made small enough.
 */
export async function smallIcon(favicon: string | null | undefined): Promise<string | undefined> {
  if (!favicon) return undefined
  try {
    const image = new Image()
    image.src = favicon
    await image.decode()
    for (const size of [32, 16]) {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const context = canvas.getContext('2d')
      if (!context) return undefined
      context.drawImage(image, 0, 0, size, size)
      const png = canvas.toDataURL('image/png')
      if (png.length <= BOOKMARK_LIMITS.iconChars) return png
    }
  } catch {
    // An icon that cannot be read: the bookmark gets the generic icon.
  }
  return undefined
}

/** Deletes a bookmark or an empty folder; a folder with contents is confirmed first. */
export function deleteBookmark(nodes: readonly BookmarkNode[], node: BookmarkNode): void {
  if (node.kind === 'folder' && childrenOf(nodes, node.id).length > 0) useUi.getState().setDeleteBookmark(node.id)
  else void bookmarkCommand('bookmarks:delete', { bookmarkId: node.id })
}

/** Lets the user choose a bookmarks HTML file of Chrome, Edge or another browser and adds its bookmarks. */
export async function importBookmarks(): Promise<void> {
  const result = await bookmarkCommand('bookmarks:import', {})
  if (result?.status !== 'imported') return
  const what = [pluralize(result.bookmarks, 'bookmark'), result.folders ? pluralize(result.folders, 'folder') : '']
    .filter(Boolean)
    .join(' and ')
  const where = [result.onBar ? 'onto the bookmarks bar' : '', result.folder ? `into the folder “${result.folder}”` : '']
    .filter(Boolean)
    .join(' and ')
  const skipped = result.skipped
    ? ` ${pluralize(result.skipped, 'entry', 'entries')} that ${result.skipped === 1 ? 'is' : 'are'} not a web address ${result.skipped === 1 ? 'was' : 'were'} skipped.`
    : ''
  useUi.getState().toast(`Imported ${what}${where ? ` ${where}` : ''}.${skipped}`, 'success')
}

/** Saves all bookmarks as a bookmarks HTML file that Chrome and Edge can import. */
export async function exportBookmarks(): Promise<void> {
  const result = await bookmarkCommand('bookmarks:export', {})
  if (result?.status === 'saved')
    useUi.getState().toast(`Exported ${pluralize(result.bookmarks ?? 0, 'bookmark')} to ${result.fileName}.`, 'success')
}
