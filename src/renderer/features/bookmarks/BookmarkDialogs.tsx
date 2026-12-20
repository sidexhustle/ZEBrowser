import { useMemo, useState } from 'react'
import { BOOKMARK_LIMITS, bookmarkLabel, bookmarkUrl, folderChoices, subtreeIds, type BookmarkNode } from '@core/domain/bookmarks'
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useBrowserState } from '@/platform/browser-state'
import { useUi, type BookmarkDialog as DialogRequest } from '@/state/ui-store'
import { bookmarkCommand } from './bookmark-actions'

/** Select value of the bookmarks bar (folder ids never look like this). */
const BAR = '__bookmarks-bar__'

/** The bookmarks bar and all folders, indented by level; without `excluding` and what is inside it. */
export function FolderSelect({
  id,
  value,
  onChange,
  excluding,
}: {
  id: string
  value: string | null
  onChange: (parentId: string | null) => void
  excluding?: string
}) {
  const nodes = useBrowserState((state) => state.bookmarks)
  const choices = useMemo(() => folderChoices(nodes, excluding), [nodes, excluding])
  return (
    <Select value={value ?? BAR} onValueChange={(next) => onChange(next === BAR ? null : next)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {choices.map((choice) => (
          <SelectItem key={choice.id ?? BAR} value={choice.id ?? BAR}>
            <span className="truncate" style={{ paddingLeft: `${Math.min(choice.depth, 8) * 12}px` }}>
              {choice.title}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Add or edit a bookmark or folder (from the bar's menu, the star's panel or Settings › Bookmarks). */
export function BookmarkDialog() {
  const dialog = useUi((state) => state.bookmarkDialog)
  const nodes = useBrowserState((state) => state.bookmarks)
  if (!dialog) return null
  const editing = dialog.mode === 'edit' ? nodes.find((node) => node.id === dialog.bookmarkId) : undefined
  if (dialog.mode === 'edit' && !editing) return null
  return <BookmarkForm key={dialog.mode === 'edit' ? dialog.bookmarkId : dialog.mode} dialog={dialog} editing={editing} />
}

function BookmarkForm({ dialog, editing }: { dialog: NonNullable<DialogRequest>; editing: BookmarkNode | undefined }) {
  const isFolder = dialog.mode === 'add-folder' || editing?.kind === 'folder'
  const [title, setTitle] = useState(editing?.title ?? (dialog.mode === 'add-link' ? (dialog.title ?? '') : ''))
  const [url, setUrl] = useState(editing?.url ?? (dialog.mode === 'add-link' ? (dialog.url ?? '') : ''))
  const startFolder = editing ? editing.parentId : dialog.mode === 'edit' ? null : dialog.parentId
  const [parentId, setParentId] = useState<string | null>(startFolder)
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const close = () => useUi.getState().setBookmarkDialog(null)
  const validUrl = isFolder || bookmarkUrl(url, { typed: true }) !== null
  const urlError =
    touched && !validUrl ? (url.trim() ? 'This is not a web address (example: example.com).' : 'Enter the address of the page.') : null
  // Added items go where the user right-clicked, unless another folder was chosen.
  const index = dialog.mode !== 'edit' && parentId === dialog.parentId ? dialog.index : undefined

  const save = async () => {
    setTouched(true)
    if (!validUrl || saving) return
    setSaving(true)
    try {
      if (editing) {
        const patch = { title: title !== editing.title ? title : undefined, url: !isFolder && url !== editing.url ? url : undefined }
        if (
          (patch.title !== undefined || patch.url !== undefined) &&
          (await bookmarkCommand('bookmarks:update', { bookmarkId: editing.id, ...patch })) === null
        )
          return
        if (parentId !== editing.parentId) {
          if ((await bookmarkCommand('bookmarks:move', { bookmarkId: editing.id, parentId, index: BOOKMARK_LIMITS.nodes })) === null) return
        }
      } else if (isFolder) {
        if ((await bookmarkCommand('bookmarks:addFolder', { parentId, title, index })) === null) return
      } else if ((await bookmarkCommand('bookmarks:add', { parentId, title, url, index })) === null) {
        return
      }
      close()
    } finally {
      setSaving(false)
    }
  }

  const what = isFolder ? 'folder' : 'bookmark'
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md" aria-describedby="bookmark-dialog-description" data-testid="bookmark-dialog">
        <DialogHeader>
          <DialogTitle className="text-heading">{editing ? `Edit ${what}` : `Add ${what}`}</DialogTitle>
          <DialogDescription id="bookmark-dialog-description" className="text-ui text-fg-muted">
            Bookmarks are shared by all accounts.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="bookmark-title" className="text-label font-semibold text-fg">
              Name
            </Label>
            <Input id="bookmark-title" value={title} maxLength={1000} autoFocus onChange={(event) => setTitle(event.target.value)} />
          </div>
          {!isFolder && (
            <div className="grid gap-1.5">
              <Label htmlFor="bookmark-url" className="text-label font-semibold text-fg">
                Address
              </Label>
              <Input
                id="bookmark-url"
                value={url}
                maxLength={2048}
                placeholder="example.com"
                aria-invalid={urlError !== null}
                aria-describedby={urlError ? 'bookmark-url-error' : undefined}
                onChange={(event) => setUrl(event.target.value)}
              />
              {urlError && (
                <p id="bookmark-url-error" className="text-label text-unread" role="alert">
                  {urlError}
                </p>
              )}
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="bookmark-folder" className="text-label font-semibold text-fg">
              Folder
            </Label>
            <FolderSelect
              id="bookmark-folder"
              value={parentId}
              onChange={setParentId}
              excluding={editing?.kind === 'folder' ? editing.id : undefined}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Confirms deleting a folder that still contains bookmarks or folders. */
export function DeleteBookmarkDialog() {
  const bookmarkId = useUi((state) => state.deleteBookmarkId)
  const nodes = useBrowserState((state) => state.bookmarks)
  const node = nodes.find((item) => item.id === bookmarkId)
  if (!node) return null
  const inside = subtreeIds(nodes, node.id).size - 1
  const close = () => useUi.getState().setDeleteBookmark(null)
  return (
    <AlertDialog open onOpenChange={(open) => !open && close()}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-heading">Delete the folder “{bookmarkLabel(node)}”?</AlertDialogTitle>
          <AlertDialogDescription className="text-ui text-fg-muted">
            It contains {pluralize(inside, 'bookmark or folder', 'bookmarks and folders')}, which are deleted with it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            data-testid="confirm-delete-bookmark"
            onClick={() => {
              close()
              void bookmarkCommand('bookmarks:delete', { bookmarkId: node.id })
            }}
          >
            Delete folder
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
