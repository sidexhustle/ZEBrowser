import { Bookmark, ChevronsRight, Folder, FolderPlus, Globe, Pencil, Plus, SquareArrowOutUpRight, Trash2 } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { barItems, bookmarkLabel, bookmarkUrl, childrenOf, type BookmarkNode } from '@core/domain/bookmarks'
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { isDesktop } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useFixedPageTarget, usePageTarget } from '@/state/page-target'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { bookmarkCommand, deleteBookmark, importBookmarks, openBookmark, wantsNewTab } from './bookmark-actions'

const ITEM = 'flex h-6 max-w-44 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-label text-fg-muted hover:bg-hover hover:text-fg'

export function BookmarkIcon({ node, className }: { node: Pick<BookmarkNode, 'kind' | 'icon'>; className?: string }) {
  if (node.kind === 'folder') return <Folder className={cn('size-3.5 shrink-0 text-fg-muted', className)} aria-hidden />
  if (node.icon) return <img src={node.icon} alt="" className={cn('size-3.5 shrink-0 object-contain', className)} draggable={false} />
  return <Globe className={cn('size-3.5 shrink-0 text-fg-subtle', className)} aria-hidden />
}

/**
 * Bookmarks shared by all accounts, below the toolbar (desktop app). In the main window a click
 * opens a bookmark in the current account's tab; in a tab window, in that window's page (there
 * the bar only opens bookmarks).
 */
export function BookmarksBar() {
  const editable = useFixedPageTarget() === null
  const shown = useWorkspace((state) => state.settings.bookmarksBar)
  const nodes = useBrowserState((state) => state.bookmarks)
  // Only the bookmarks of the group of the account this bar belongs to.
  const groupId = usePageTarget().account?.groupId ?? null
  const items = useMemo(() => barItems(nodes, groupId), [nodes, groupId])
  const rowRef = useRef<HTMLDivElement>(null)
  const [fitting, setFitting] = useState(items.length)

  // Bookmarks that do not fit are hidden on the bar (keeping their place) and listed in the » menu.
  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return
    const measure = () => {
      let count = 0
      for (const child of row.children) {
        const item = child as HTMLElement
        if (item.offsetLeft + item.offsetWidth > row.clientWidth) break
        count += 1
      }
      setFitting(count)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => observer.disconnect()
  }, [items, shown])

  if (!isDesktop || !shown) return null
  const overflow = items.slice(fitting)
  const bar = (
    <div
      role="toolbar"
      aria-label="Bookmarks bar"
      data-testid="bookmarks-bar"
      className="flex h-8 shrink-0 items-center gap-1 border-b border-line bg-toolbar pr-1 pl-1.5"
    >
      <div ref={rowRef} className="relative flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
        {items.length === 0 ? (
          <EmptyBar editable={editable} others={nodes.length > 0} groupId={groupId} />
        ) : (
          items.map((node, index) => <BarItem key={node.id} node={node} nodes={nodes} hidden={index >= fitting} editable={editable} />)
        )}
      </div>
      <div className="flex w-7 shrink-0 justify-end">
        {overflow.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`More bookmarks (${overflow.length})`}
                title="More bookmarks"
                data-testid="bookmarks-more"
                className={cn(ITEM, 'px-1')}
              >
                <ChevronsRight className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[70vh] w-64">
              <MenuEntries nodes={nodes} items={overflow} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  )
  if (!editable) return bar
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{bar}</ContextMenuTrigger>
      <ContextMenuContent className="w-60">
        <AddItems parentId={null} />
        <ContextMenuSeparator />
        <BarItems />
      </ContextMenuContent>
    </ContextMenu>
  )
}

function EmptyBar({ editable, others, groupId }: { editable: boolean; others: boolean; groupId: string | null }) {
  const group = useWorkspace((state) => state.groups.find((item) => item.id === groupId)?.name)
  if (others) {
    return (
      <>
        <span className="truncate px-1.5 text-caption text-fg-subtle">
          No bookmarks for {group ? `the group “${group}”` : 'this group'} yet: bookmark a page with the star, or give bookmarks this group
          in Settings › Bookmarks.
        </span>
        {editable && (
          <button
            type="button"
            className="shrink-0 rounded-md px-1.5 text-caption text-primary hover:underline"
            onClick={() => useUi.getState().openSettings('bookmarks')}
          >
            Bookmark manager
          </button>
        )}
      </>
    )
  }
  return (
    <>
      <span className="truncate px-1.5 text-caption text-fg-subtle">
        For quick access, bookmark pages here: choose the star in the address bar or press Ctrl+D.
      </span>
      {editable && (
        <button
          type="button"
          className="shrink-0 rounded-md px-1.5 text-caption text-primary hover:underline"
          onClick={() => void importBookmarks()}
        >
          Import bookmarks…
        </button>
      )}
    </>
  )
}

function BarItem({ node, nodes, hidden, editable }: { node: BookmarkNode; nodes: BookmarkNode[]; hidden: boolean; editable: boolean }) {
  const label = bookmarkLabel(node)
  const common = {
    type: 'button' as const,
    'data-bookmark-id': node.id,
    tabIndex: hidden ? -1 : undefined,
    'aria-hidden': hidden || undefined,
    className: cn(ITEM, hidden && 'invisible'),
  }
  if (node.kind === 'folder') {
    const trigger = (
      <DropdownMenuTrigger asChild>
        <button {...common} title={label}>
          <BookmarkIcon node={node} />
          <span className="truncate">{label}</span>
        </button>
      </DropdownMenuTrigger>
    )
    return (
      <DropdownMenu>
        {editable ? <ItemMenu node={node}>{trigger}</ItemMenu> : trigger}
        <DropdownMenuContent align="start" className="max-h-[70vh] w-64">
          <MenuEntries nodes={nodes} items={childrenOf(nodes, node.id)} />
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }
  const button = (
    <button
      {...common}
      title={`${label}\n${node.url}`}
      onClick={(event) => openBookmark(node.id, wantsNewTab(event))}
      onAuxClick={(event) => event.button === 1 && openBookmark(node.id, true)}
      // Middle-click must not start the scrolling mode.
      onMouseDown={(event) => event.button === 1 && event.preventDefault()}
    >
      <BookmarkIcon node={node} />
      <span className="truncate">{label}</span>
    </button>
  )
  return editable ? <ItemMenu node={node}>{button}</ItemMenu> : button
}

/** Items of a folder in a menu: bookmarks open, folders open a submenu. */
function MenuEntries({ nodes, items }: { nodes: BookmarkNode[]; items: BookmarkNode[] }) {
  // Ctrl+click on a menu item: Radix reports the choice without the keys that were held.
  const newTab = useRef(false)
  if (items.length === 0) return <DropdownMenuItem disabled>(empty)</DropdownMenuItem>
  return items.map((node) =>
    node.kind === 'folder' ? (
      <DropdownMenuSub key={node.id}>
        <DropdownMenuSubTrigger data-bookmark-id={node.id}>
          <BookmarkIcon node={node} />
          <span className="truncate">{bookmarkLabel(node)}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="max-h-[70vh] w-64">
          <MenuEntries nodes={nodes} items={childrenOf(nodes, node.id)} />
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    ) : (
      <DropdownMenuItem
        key={node.id}
        data-bookmark-id={node.id}
        title={node.url}
        onPointerDown={(event) => {
          newTab.current = wantsNewTab(event)
        }}
        onAuxClick={(event) => event.button === 1 && openBookmark(node.id, true)}
        onSelect={() => {
          openBookmark(node.id, newTab.current)
          newTab.current = false
        }}
      >
        <BookmarkIcon node={node} />
        <span className="truncate">{bookmarkLabel(node)}</span>
      </DropdownMenuItem>
    ),
  )
}

/** Right-click on a bookmark or folder of the bar (main window). */
function ItemMenu({ node, children }: { node: BookmarkNode; children: ReactNode }) {
  const nodes = useBrowserState((state) => state.bookmarks)
  const { setBookmarkDialog } = useUi.getState()
  const index = childrenOf(nodes, node.parentId).findIndex((item) => item.id === node.id)
  const links = node.kind === 'folder' ? childrenOf(nodes, node.id).filter((item) => item.kind === 'link').length : 0
  return (
    <ContextMenu>
      {/* The bar's own menu must not open as well. */}
      <ContextMenuTrigger asChild onContextMenu={(event) => event.stopPropagation()}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-60">
        {node.kind === 'folder' && (
          <>
            <ContextMenuItem disabled={links === 0} onSelect={() => void bookmarkCommand('bookmarks:openAll', { bookmarkId: node.id })}>
              <SquareArrowOutUpRight /> Open all{links > 0 ? ` (${links})` : ''}
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        {node.kind === 'link' && (
          <>
            <ContextMenuItem onSelect={() => openBookmark(node.id, true)}>
              <SquareArrowOutUpRight /> Open in new tab
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem onSelect={() => setBookmarkDialog({ mode: 'edit', bookmarkId: node.id })}>
          <Pencil /> Edit…
        </ContextMenuItem>
        <ContextMenuItem variant="destructive" onSelect={() => deleteBookmark(nodes, node)}>
          <Trash2 /> Delete
        </ContextMenuItem>
        <ContextMenuSeparator />
        <AddItems parentId={node.parentId} index={index + 1} />
        <ContextMenuSeparator />
        <BarItems />
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** "Add bookmark…" (with the current page) and "Add folder…" at a place in a folder. */
function AddItems({ parentId, index }: { parentId: string | null; index?: number }) {
  const { tab, account } = usePageTarget()
  const { setBookmarkDialog } = useUi.getState()
  const page = tab && bookmarkUrl(tab.url) ? { title: tab.title, url: tab.url } : {}
  // Added on this bar: in the group of this bar.
  const groupId = account?.groupId ?? null
  return (
    <>
      <ContextMenuItem onSelect={() => setBookmarkDialog({ mode: 'add-link', parentId, index, groupId, ...page })}>
        <Plus /> Add bookmark…
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => setBookmarkDialog({ mode: 'add-folder', parentId, index, groupId })}>
        <FolderPlus /> Add folder…
      </ContextMenuItem>
    </>
  )
}

function BarItems() {
  const shown = useWorkspace((state) => state.settings.bookmarksBar)
  return (
    <>
      <ContextMenuCheckboxItem
        checked={shown}
        onCheckedChange={(checked) => useWorkspace.getState().updateSettings({ bookmarksBar: checked === true })}
      >
        Show bookmarks bar
        <ContextMenuShortcut>Ctrl+Shift+B</ContextMenuShortcut>
      </ContextMenuCheckboxItem>
      <ContextMenuItem onSelect={() => useUi.getState().openSettings('bookmarks')}>
        <Bookmark /> Bookmark manager
        <ContextMenuShortcut>Ctrl+Shift+O</ContextMenuShortcut>
      </ContextMenuItem>
    </>
  )
}
