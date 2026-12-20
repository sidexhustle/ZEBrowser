import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Download, FolderPlus, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { useState } from 'react'
import { bookmarkLabel, childrenOf, type BookmarkNode } from '@core/domain/bookmarks'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { BookmarkIcon } from '@/features/bookmarks/BookmarksBar'
import { bookmarkCommand, deleteBookmark, exportBookmarks, importBookmarks } from '@/features/bookmarks/bookmark-actions'
import { IconButton } from '@/features/browser/IconButton'
import { isDesktop } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SectionTitle, SettingGroup, SettingRow } from '../SettingRow'

/** Settings › Bookmarks: the bookmark manager, the bar switch, and import/export for Chrome and Edge. */
export function BookmarksSection() {
  const shown = useWorkspace((state) => state.settings.bookmarksBar)
  const nodes = useBrowserState((state) => state.bookmarks)
  const { setBookmarkDialog } = useUi.getState()
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <>
      <SectionTitle
        title="Bookmarks"
        description="Bookmarks are shared by all accounts: a bookmark opens in the account you are using. Ctrl+click opens it in a new tab."
      />
      <SettingGroup>
        <SettingRow htmlFor="bookmarks-bar" label="Show bookmarks bar" description="Below the address bar, in every window (Ctrl+Shift+B).">
          <Switch
            id="bookmarks-bar"
            checked={shown}
            onCheckedChange={(value) => useWorkspace.getState().updateSettings({ bookmarksBar: value })}
          />
        </SettingRow>
      </SettingGroup>
      {!isDesktop ? (
        <SettingGroup>
          <SettingRow label="Bookmarks are available in the desktop app." />
        </SettingGroup>
      ) : (
        <>
          <SettingGroup title="Chrome and Edge">
            <SettingRow
              label="Import bookmarks"
              description="From a bookmarks file: in Chrome, Bookmark manager › ⋮ › Export bookmarks; in Edge, Favorites › ⋯ › Export favorites."
            >
              <Button variant="outline" size="sm" onClick={() => void importBookmarks()} data-testid="import-bookmarks">
                <Upload /> Import…
              </Button>
            </SettingRow>
            <SettingRow
              label="Export bookmarks"
              description="Saves a bookmarks file. In Chrome: Import bookmarks and settings › Bookmarks HTML file; in Edge: Import browser data › Favorites or bookmarks HTML file."
            >
              <Button variant="outline" size="sm" onClick={() => void exportBookmarks()} data-testid="export-bookmarks">
                <Download /> Export…
              </Button>
            </SettingRow>
          </SettingGroup>
          <div className="flex items-center justify-between pb-2">
            <h3 className="text-label font-semibold tracking-wide text-fg-subtle uppercase">Bookmarks bar</h3>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setBookmarkDialog({ mode: 'add-link', parentId: null })}>
                <Plus /> Add bookmark…
              </Button>
              <Button variant="outline" size="sm" onClick={() => setBookmarkDialog({ mode: 'add-folder', parentId: null })}>
                <FolderPlus /> Add folder…
              </Button>
            </div>
          </div>
          <SettingGroup>
            {nodes.length === 0 ? (
              <SettingRow
                label="No bookmarks yet"
                description="Choose the star in the address bar or press Ctrl+D on a page, or import bookmarks."
              />
            ) : (
              <ul role="tree" aria-label="Bookmarks" className="divide-y divide-line" data-testid="bookmark-tree">
                <Rows nodes={nodes} parentId={null} depth={0} open={open} toggle={toggle} />
              </ul>
            )}
          </SettingGroup>
        </>
      )}
    </>
  )
}

function Rows({
  nodes,
  parentId,
  depth,
  open,
  toggle,
}: {
  nodes: BookmarkNode[]
  parentId: string | null
  depth: number
  open: ReadonlySet<string>
  toggle: (id: string) => void
}) {
  const items = childrenOf(nodes, parentId)
  return items.map((node, index) => {
    const label = bookmarkLabel(node)
    const expanded = node.kind === 'folder' && open.has(node.id)
    const move = (to: number) => void bookmarkCommand('bookmarks:move', { bookmarkId: node.id, parentId, index: to })
    return (
      <li key={node.id} role="treeitem" aria-expanded={node.kind === 'folder' ? expanded : undefined} aria-label={label}>
        <div
          className="flex min-h-10 items-center gap-2 py-1 pr-2"
          style={{ paddingLeft: `${12 + Math.min(depth, 10) * 20}px` }}
          data-bookmark-row={node.id}
        >
          {node.kind === 'folder' ? (
            <IconButton label={`${expanded ? 'Close' : 'Open'} ${label}`} size="icon-sm" onClick={() => toggle(node.id)}>
              {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </IconButton>
          ) : (
            <span className="w-6 shrink-0" aria-hidden />
          )}
          <BookmarkIcon node={node} />
          <span className="min-w-0 flex-1 truncate">
            <span className="text-ui">{label}</span>
            {node.url && node.title && <span className="pl-2 text-label text-fg-subtle">{node.url}</span>}
          </span>
          <IconButton
            label={`Edit ${label}`}
            size="icon-sm"
            onClick={() => useUi.getState().setBookmarkDialog({ mode: 'edit', bookmarkId: node.id })}
          >
            <Pencil className="size-3.5" />
          </IconButton>
          <IconButton label={`Move ${label} up`} size="icon-sm" disabled={index === 0} onClick={() => move(index - 1)}>
            <ArrowUp className="size-3.5" />
          </IconButton>
          <IconButton label={`Move ${label} down`} size="icon-sm" disabled={index === items.length - 1} onClick={() => move(index + 1)}>
            <ArrowDown className="size-3.5" />
          </IconButton>
          <IconButton label={`Delete ${label}`} size="icon-sm" onClick={() => deleteBookmark(nodes, node)}>
            <Trash2 className="size-3.5" />
          </IconButton>
        </div>
        {expanded && (
          <ul role="group" className="divide-y divide-line border-t border-line">
            {childrenOf(nodes, node.id).length === 0 ? (
              <li className="py-2 text-label text-fg-subtle" style={{ paddingLeft: `${12 + Math.min(depth + 1, 10) * 20 + 32}px` }}>
                Empty folder
              </li>
            ) : (
              <Rows nodes={nodes} parentId={node.id} depth={depth + 1} open={open} toggle={toggle} />
            )}
          </ul>
        )}
      </li>
    )
  })
}
