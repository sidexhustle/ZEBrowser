import { Star } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BOOKMARK_LIMITS, bookmarkUrl, findInGroup, type BookmarkNode } from '@core/domain/bookmarks'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { isDesktop } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { usePageTarget } from '@/state/page-target'
import { BOOKMARK_PAGE_EVENT, bookmarkCommand, smallIcon } from './bookmark-actions'
import { FolderSelect } from './BookmarkDialogs'

/**
 * The star at the end of the address field (main window): bookmarks the current page — once per
 * address — and opens a panel to rename it, choose its folder or remove it. Ctrl+D does the same.
 */
export function BookmarkStar() {
  const { account, tab, inTabWindow, elsewhere } = usePageTarget()
  const nodes = useBrowserState((state) => state.bookmarks)
  const [panel, setPanel] = useState<{ bookmarkId: string; added: boolean } | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const url = tab?.url ?? ''
  // Bookmarked on the bars of this account's group.
  const bookmarked = url ? findInGroup(nodes, url, account?.groupId ?? null) : undefined
  const usable = Boolean(account && tab && !elsewhere && tab.state !== 'invalid-url' && bookmarkUrl(url))
  // The panel opens once the new bookmark has arrived in the state.
  const node = panel ? nodes.find((item) => item.id === panel.bookmarkId) : undefined

  const star = useCallback(async () => {
    if (!account || !tab || busy.current) return
    busy.current = true
    try {
      const icon = await smallIcon(tab.favicon)
      const result = await bookmarkCommand('bookmarks:addTab', { accountId: account.id, tabId: tab.id, icon })
      if (result) setPanel({ bookmarkId: result.bookmarkId, added: result.added })
    } finally {
      busy.current = false
    }
  }, [account, tab])

  useEffect(() => {
    const onShortcut = () => {
      if (usable) void star()
    }
    window.addEventListener(BOOKMARK_PAGE_EVENT, onShortcut)
    return () => window.removeEventListener(BOOKMARK_PAGE_EVENT, onShortcut)
  }, [usable, star])

  if (!isDesktop || inTabWindow) return null
  const label = bookmarked ? 'Edit bookmark' : 'Bookmark this page'
  return (
    <Popover open={node !== undefined} onOpenChange={(open) => !open && setPanel(null)}>
      <PopoverAnchor asChild>
        <button
          ref={anchor}
          type="button"
          data-testid="bookmark-star"
          aria-label={label}
          title={`${label} (Ctrl+D)`}
          aria-pressed={bookmarked !== undefined}
          disabled={!usable}
          onClick={() => (node ? setPanel(null) : void star())}
          className="-mr-1 flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-hover disabled:opacity-35"
        >
          <Star className={cn('size-3.5', bookmarked ? 'fill-current text-primary' : 'text-fg-subtle')} />
        </button>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        // A click on the star itself closes the panel through its own handler.
        onInteractOutside={(event) => {
          if (anchor.current?.contains(event.target as Node)) event.preventDefault()
        }}
      >
        {node && panel && (
          <StarPanel key={node.id} node={node} added={panel.added} groupId={account?.groupId ?? null} onClose={() => setPanel(null)} />
        )}
      </PopoverContent>
    </Popover>
  )
}

function StarPanel({ node, added, groupId, onClose }: { node: BookmarkNode; added: boolean; groupId: string | null; onClose: () => void }) {
  const [title, setTitle] = useState(node.title)
  const [parentId, setParentId] = useState(node.parentId)
  const done = async () => {
    if (title !== node.title && (await bookmarkCommand('bookmarks:update', { bookmarkId: node.id, title })) === null) return
    if (
      parentId !== node.parentId &&
      (await bookmarkCommand('bookmarks:move', { bookmarkId: node.id, parentId, index: BOOKMARK_LIMITS.nodes })) === null
    ) {
      return
    }
    onClose()
  }
  const remove = async () => {
    await bookmarkCommand('bookmarks:delete', { bookmarkId: node.id })
    onClose()
  }
  return (
    <form
      className="flex flex-col gap-3"
      data-testid="bookmark-panel"
      onSubmit={(event) => {
        event.preventDefault()
        void done()
      }}
    >
      <h2 className="text-ui font-semibold">{added ? 'Bookmark added' : 'Edit bookmark'}</h2>
      <div className="grid gap-1.5">
        <Label htmlFor="bookmark-panel-name" className="text-label font-semibold text-fg">
          Name
        </Label>
        <Input id="bookmark-panel-name" value={title} maxLength={1000} autoFocus onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="bookmark-panel-folder" className="text-label font-semibold text-fg">
          Folder
        </Label>
        <FolderSelect id="bookmark-panel-folder" value={parentId} onChange={setParentId} inGroup={groupId} />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" onClick={() => void remove()}>
          Remove
        </Button>
        <Button type="submit">Done</Button>
      </div>
    </form>
  )
}
