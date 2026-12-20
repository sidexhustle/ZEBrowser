import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Download, FolderPlus, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { BOOKMARK_LIMITS, bookmarkLabel, childrenOf, type BookmarkNode } from '@core/domain/bookmarks'
import { pluralize } from '@core/domain/identity'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { BookmarkIcon } from '@/features/bookmarks/BookmarksBar'
import { bookmarkCommand, deleteBookmark, exportBookmarks, importBookmarks } from '@/features/bookmarks/bookmark-actions'
import { IconButton } from '@/features/browser/IconButton'
import { cn } from '@/lib/utils'
import { isDesktop } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SectionTitle, SettingGroup, SettingRow } from '../SettingRow'

/** Filter values besides group ids. */
const ALL = '__all__'
const NO_GROUP = '__no-group__'

/** Where a dragged selection would land relative to a row. */
type DropZone = 'before' | 'after' | 'into'

interface Row {
  node: BookmarkNode
  depth: number
}

/** Whether a top-level item matches the group filter. */
function matches(node: BookmarkNode, filter: string): boolean {
  return filter === ALL || (filter === NO_GROUP ? node.groupId === undefined : node.groupId === filter)
}

/** The rows shown: top-level items matching the filter, and the contents of open folders. */
function visibleRows(nodes: readonly BookmarkNode[], open: ReadonlySet<string>, filter: string): Row[] {
  const rows: Row[] = []
  const visit = (parentId: string | null, depth: number) => {
    for (const node of childrenOf(nodes, parentId)) {
      if (parentId === null && !matches(node, filter)) continue
      rows.push({ node, depth })
      if (node.kind === 'folder' && open.has(node.id)) visit(node.id, depth + 1)
    }
  }
  visit(null, 0)
  return rows
}

/**
 * Settings › Bookmarks: the bookmark manager (groups, selection, drag and drop, several at once),
 * the bar switch, and import/export for Chrome and Edge.
 */
export function BookmarksSection() {
  const shown = useWorkspace((state) => state.settings.bookmarksBar)
  const groups = useWorkspace((state) => state.groups)
  const nodes = useBrowserState((state) => state.bookmarks)
  const { setBookmarkDialog } = useUi.getState()
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [filter, setFilter] = useState(ALL)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [anchor, setAnchor] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [drop, setDrop] = useState<{ id: string; zone: DropZone } | null>(null)
  const dragging = useRef<string[]>([])
  const openTimer = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null)

  const rows = useMemo(() => visibleRows(nodes, open, filter), [nodes, open, filter])
  // Items that no longer exist (or are hidden by the filter) are not part of the selection.
  const selection = useMemo(() => rows.filter((row) => selected.has(row.node.id)).map((row) => row.node.id), [rows, selected])
  const selectedTopLevel = selection.filter((id) => nodes.find((node) => node.id === id)?.parentId === null)
  const withoutGroup = childrenOf(nodes, null).filter((node) => node.groupId === undefined).length
  const groupName = (groupId: string | undefined) => groups.find((group) => group.id === groupId)?.name

  const toggleOpen = (id: string, value?: boolean) =>
    setOpen((current) => {
      const next = new Set(current)
      if (value ?? !next.has(id)) next.add(id)
      else next.delete(id)
      return next
    })

  /** Click: only this row; Ctrl+click: add or remove it; Shift+click: the rows from the last click to this one. */
  const select = (event: MouseEvent, id: string) => {
    if (event.shiftKey && anchor) {
      const from = rows.findIndex((row) => row.node.id === anchor)
      const to = rows.findIndex((row) => row.node.id === id)
      if (from >= 0 && to >= 0) {
        const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1).map((row) => row.node.id)
        setSelected(new Set(event.ctrlKey || event.metaKey ? [...selection, ...range] : range))
        return
      }
    }
    if (event.ctrlKey || event.metaKey) {
      const next = new Set(selection)
      if (!next.delete(id)) next.add(id)
      setSelected(next)
    } else {
      setSelected(new Set([id]))
    }
    setAnchor(id)
  }

  const clearDrag = () => {
    if (openTimer.current) clearTimeout(openTimer.current.timer)
    openTimer.current = null
    dragging.current = []
    setDrop(null)
  }

  const onDragStart = (event: DragEvent, id: string) => {
    // Dragging a row that is not selected drags only that row.
    const ids = selection.includes(id) ? selection : [id]
    if (!selection.includes(id)) {
      setSelected(new Set([id]))
      setAnchor(id)
    }
    dragging.current = ids
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-ze-bookmarks', ids.join(','))
  }

  const zoneOf = (event: DragEvent, node: BookmarkNode): DropZone => {
    const box = event.currentTarget.getBoundingClientRect()
    const y = (event.clientY - box.top) / Math.max(1, box.height)
    if (node.kind === 'folder') return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'into'
    return y < 0.5 ? 'before' : 'after'
  }

  const onDragOver = (event: DragEvent, node: BookmarkNode) => {
    if (dragging.current.length === 0 || dragging.current.includes(node.id)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const zone = zoneOf(event, node)
    if (drop?.id !== node.id || drop.zone !== zone) setDrop({ id: node.id, zone })
    // A closed folder opens after a moment of hovering over it.
    if (zone === 'into' && !open.has(node.id)) {
      if (openTimer.current?.id !== node.id) {
        if (openTimer.current) clearTimeout(openTimer.current.timer)
        openTimer.current = { id: node.id, timer: setTimeout(() => toggleOpen(node.id, true), 600) }
      }
    } else if (openTimer.current) {
      clearTimeout(openTimer.current.timer)
      openTimer.current = null
    }
  }

  const onDrop = (event: DragEvent, node: BookmarkNode) => {
    event.preventDefault()
    const ids = dragging.current
    const zone = zoneOf(event, node)
    clearDrag()
    if (ids.length === 0 || ids.includes(node.id)) return
    if (zone === 'into') {
      void bookmarkCommand('bookmarks:moveMany', { bookmarkIds: ids, parentId: node.id, index: BOOKMARK_LIMITS.nodes })
      return
    }
    // Below an open folder the line sits above its first item: the items go there, like in Chrome.
    if (zone === 'after' && node.kind === 'folder' && open.has(node.id)) {
      void bookmarkCommand('bookmarks:moveMany', { bookmarkIds: ids, parentId: node.id, index: 0 })
      return
    }
    // The position among the target's neighbours once the moved items have been taken out.
    const neighbours = childrenOf(nodes, node.parentId).filter((item) => !ids.includes(item.id))
    const index = neighbours.findIndex((item) => item.id === node.id) + (zone === 'after' ? 1 : 0)
    void bookmarkCommand('bookmarks:moveMany', { bookmarkIds: ids, parentId: node.parentId, index })
  }

  const deleteSelected = async () => {
    setConfirmDelete(false)
    const result = await bookmarkCommand('bookmarks:deleteMany', { bookmarkIds: selection })
    if (result) {
      setSelected(new Set())
      useUi.getState().toast(`Deleted ${pluralize(result.removed, 'bookmark or folder', 'bookmarks and folders')}.`, 'success')
    }
  }

  return (
    <>
      <SectionTitle
        title="Bookmarks"
        description="A bookmark or folder on the bookmarks bar shows for the accounts of its group; without a group it is only listed here. A bookmark opens in the account you are using; Ctrl+click opens it in a new tab."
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
              description="From a bookmarks file: in Chrome, Bookmark manager › ⋮ › Export bookmarks; in Edge, Favorites › ⋯ › Export favorites. They arrive in a new folder “Imported” without a group."
            >
              <Button variant="outline" size="sm" onClick={() => void importBookmarks()} data-testid="import-bookmarks">
                <Upload /> Import…
              </Button>
            </SettingRow>
            <SettingRow
              label="Export bookmarks"
              description="Saves all bookmarks as a bookmarks file. In Chrome: Import bookmarks and settings › Bookmarks HTML file; in Edge: Import browser data › Favorites or bookmarks HTML file."
            >
              <Button variant="outline" size="sm" onClick={() => void exportBookmarks()} data-testid="export-bookmarks">
                <Download /> Export…
              </Button>
            </SettingRow>
          </SettingGroup>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <h3 className="text-label font-semibold tracking-wide text-fg-subtle uppercase">Your bookmarks</h3>
              <Select value={filter} onValueChange={setFilter}>
                <SelectTrigger size="sm" aria-label="Show bookmarks of" className="w-44" data-testid="bookmark-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All groups</SelectItem>
                  <SelectItem value={NO_GROUP}>No group</SelectItem>
                  {groups.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setBookmarkDialog({ mode: 'add-link', parentId: null, groupId: filter === ALL || filter === NO_GROUP ? null : filter })
                }
              >
                <Plus /> Add bookmark…
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setBookmarkDialog({ mode: 'add-folder', parentId: null, groupId: filter === ALL || filter === NO_GROUP ? null : filter })
                }
              >
                <FolderPlus /> Add folder…
              </Button>
            </div>
          </div>
          {withoutGroup > 0 && (
            <p className="pb-2 text-label text-fg-muted" data-testid="no-group-note">
              {pluralize(withoutGroup, 'item', 'items')} on the bookmarks bar {withoutGroup === 1 ? 'has' : 'have'} no group and{' '}
              {withoutGroup === 1 ? 'is' : 'are'} not shown on any bookmarks bar: select {withoutGroup === 1 ? 'it' : 'them'} and choose a
              group.
            </p>
          )}
          {selection.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pb-2" data-testid="bookmark-selection">
              <span className="text-label font-semibold">{selection.length} selected</span>
              {selectedTopLevel.length === selection.length && (
                <Select
                  // Always shows "Set group…": choosing applies the group to the selection.
                  value=""
                  onValueChange={(value) =>
                    void bookmarkCommand('bookmarks:setGroup', {
                      bookmarkIds: selectedTopLevel,
                      groupId: value === NO_GROUP ? null : value,
                    })
                  }
                >
                  <SelectTrigger size="sm" aria-label="Set the group of the selected items" className="w-48" data-testid="set-group">
                    <SelectValue placeholder="Set group…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_GROUP}>No group (only here)</SelectItem>
                    {groups.map((group) => (
                      <SelectItem key={group.id} value={group.id}>
                        {group.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Button variant="outline" size="sm" onClick={() => setConfirmDelete(true)} data-testid="delete-selected">
                <Trash2 /> Delete selected…
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                <X /> Clear selection
              </Button>
              <span className="text-label text-fg-subtle">Drag the selection onto a folder or between items to move it.</span>
            </div>
          )}
          <SettingGroup>
            {nodes.length === 0 ? (
              <SettingRow
                label="No bookmarks yet"
                description="Choose the star in the address bar or press Ctrl+D on a page, or import bookmarks."
              />
            ) : rows.length === 0 ? (
              <SettingRow label="No bookmarks in this group" />
            ) : (
              <ul
                role="tree"
                aria-label="Bookmarks"
                aria-multiselectable
                className="divide-y divide-line select-none"
                data-testid="bookmark-tree"
                onKeyDown={(event) => event.key === 'Escape' && selection.length > 0 && (event.stopPropagation(), setSelected(new Set()))}
              >
                {rows.map(({ node, depth }) => {
                  const label = bookmarkLabel(node)
                  // Up and down skip items the group filter hides.
                  const siblings = childrenOf(nodes, node.parentId)
                  const shown = node.parentId === null ? siblings.filter((item) => matches(item, filter)) : siblings
                  const position = shown.findIndex((item) => item.id === node.id)
                  const others = siblings.filter((item) => item.id !== node.id)
                  const isSelected = selected.has(node.id)
                  const expanded = node.kind === 'folder' && open.has(node.id)
                  const zone = drop?.id === node.id ? drop.zone : null
                  const moveNext = (step: -1 | 1) => {
                    const target = shown[position + step]
                    if (!target) return
                    const index = others.findIndex((item) => item.id === target.id) + (step === 1 ? 1 : 0)
                    void bookmarkCommand('bookmarks:move', { bookmarkId: node.id, parentId: node.parentId, index })
                  }
                  return (
                    <li
                      key={node.id}
                      role="treeitem"
                      aria-level={depth + 1}
                      aria-selected={isSelected}
                      aria-expanded={node.kind === 'folder' ? expanded : undefined}
                      aria-label={label}
                      data-bookmark-row={node.id}
                      draggable
                      onDragStart={(event) => onDragStart(event, node.id)}
                      onDragOver={(event) => onDragOver(event, node)}
                      onDragLeave={() => drop?.id === node.id && setDrop(null)}
                      onDrop={(event) => onDrop(event, node)}
                      onDragEnd={clearDrag}
                      onClick={(event) => select(event, node.id)}
                      className={cn(
                        'relative flex min-h-10 cursor-default items-center gap-2 py-1 pr-2',
                        isSelected && 'bg-primary/15',
                        zone === 'into' && 'bg-primary/25 ring-2 ring-primary ring-inset',
                        zone === 'before' && 'shadow-[inset_0_2px_0_0_var(--color-primary)]',
                        zone === 'after' && 'shadow-[inset_0_-2px_0_0_var(--color-primary)]',
                      )}
                      style={{ paddingLeft: `${12 + Math.min(depth, 10) * 20}px` }}
                    >
                      {node.kind === 'folder' ? (
                        <IconButton
                          label={`${expanded ? 'Close' : 'Open'} ${label}`}
                          size="icon-sm"
                          onClick={(event) => {
                            event.stopPropagation()
                            toggleOpen(node.id)
                          }}
                        >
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
                      {node.parentId === null && (
                        <span
                          className={cn(
                            'shrink-0 rounded-full border px-2 text-caption',
                            node.groupId ? 'border-line text-fg-muted' : 'border-dashed border-line text-fg-subtle',
                          )}
                          data-testid="bookmark-group-label"
                        >
                          {groupName(node.groupId) ?? 'No group'}
                        </span>
                      )}
                      <span className="flex shrink-0 items-center" onClick={(event) => event.stopPropagation()}>
                        <IconButton
                          label={`Edit ${label}`}
                          size="icon-sm"
                          onClick={() => useUi.getState().setBookmarkDialog({ mode: 'edit', bookmarkId: node.id })}
                        >
                          <Pencil className="size-3.5" />
                        </IconButton>
                        <IconButton label={`Move ${label} up`} size="icon-sm" disabled={position <= 0} onClick={() => moveNext(-1)}>
                          <ArrowUp className="size-3.5" />
                        </IconButton>
                        <IconButton
                          label={`Move ${label} down`}
                          size="icon-sm"
                          disabled={position === shown.length - 1}
                          onClick={() => moveNext(1)}
                        >
                          <ArrowDown className="size-3.5" />
                        </IconButton>
                        <IconButton label={`Delete ${label}`} size="icon-sm" onClick={() => deleteBookmark(nodes, node)}>
                          <Trash2 className="size-3.5" />
                        </IconButton>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </SettingGroup>
          <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
            <AlertDialogContent className="sm:max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-heading">
                  Delete {pluralize(selection.length, 'selected item', 'selected items')}?
                </AlertDialogTitle>
                <AlertDialogDescription className="text-ui text-fg-muted">
                  Folders are deleted together with everything inside them.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" data-testid="confirm-delete-selected" onClick={() => void deleteSelected()}>
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </>
  )
}
