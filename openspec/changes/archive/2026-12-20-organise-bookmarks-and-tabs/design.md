# Design

## Decisions

1. **Group model.** `BookmarkNode.groupId?` is meaningful only for items directly on the bar (`parentId === null`); `groupOf(nodes, id)` returns the group of an item's top-level ancestor. Moving into a folder clears an item's own group; moving onto the bar gives it the group it showed in before. Visibility on a bar: top-level items whose `groupId` equals the account's group. Stored in `bookmarks.group_id` (FK → `groups.id`, `ON DELETE SET NULL`, migration `0003`); the workspace is saved before a group is assigned so the group row exists; when groups change, `BookmarkStore.retainGroups` clears groups that no longer exist in memory too.
2. **Star / Ctrl+D**: `bookmarks:addTab` puts the page at the end of the bar in the tab's account group and is idempotent only within that group (the same page may be bookmarked in another group).
3. **Several at once**: pure `moveNodes(nodes, ids, parentId, index)` — keeps tree order, drops items whose ancestor is also moved, refuses moving a folder into itself or below the depth limit, index = position among the target's items without the moved ones. `bookmarks:moveMany` and `bookmarks:deleteMany` change everything in one transaction.
4. **Settings drag and drop** uses the browser's native drag and drop (no new library): rows are draggable (the selection, or the dragged row alone if it is not selected); the drop position is before/after a row (upper/lower quarter, or half for bookmarks) or into a folder (middle); a closed folder opens after 600 ms of hovering; Chromium scrolls the settings page near its edges. Selection: click, Ctrl+click, Shift+click over the visible rows in tree order; Escape clears it.
5. **Imports** (`placeImport`): always a new folder "Imported" ("Imported (n)" by the names of top-level folders) without a group, containing the file's bookmarks-bar items followed by its other items. The same for backups.
6. **Open all** (`bookmarks:openAll`, main window): the folder's direct links open as tabs of the active account; the first becomes the shown tab.
7. **Close to one side** (`tab:closeSide`, main window): closes the account's tabs left or right of the given tab one by one, so each can be reopened with Ctrl+Shift+T.

## Risks / Trade-offs

- [After the update all bars are empty] → owner decision; Settings shows a note how to assign groups.
- [Opening many bookmarks at once loads many pages] → owner decision (no question); tabs of sleeping accounts are not involved.
