# Proposal

## Why

Owner requests of 2026-12-20, from the way the owner organises profile pages per folder and checks them weekly with each account:

- #109: a bookmark belongs to **no group or exactly one account group**; the bookmarks bar shows only the current account's group; no-group bookmarks appear only in Settings. Two groups → copy manually. Imports (files and backups) go into a folder "Imported" with no group; existing bookmarks start with no group; the star adds to the current group.
- #110: drag and drop like Chrome, also several at once, only in Settings › Bookmarks; delete several at once.
- #111: right-click a folder → **Open all**: its direct bookmarks open as new tabs of the current account; no question first.
- #112: right-click a tab → **Close tabs to the left / to the right**.

## What Changes

- Bookmarks get an optional account group (set on items directly on the bar; folder contents follow). The bar and the star consider only the current group (tab windows: their account's group). A deleted group's bookmarks lose their group.
- Settings › Bookmarks: group labels and a filter, a "Show in group" choice, selection (click, Ctrl+click, Shift+click), drag and drop of the selection between items and into folders, "Delete selected".
- Imports of bookmark files and backups: always into a new folder "Imported" without a group (replaces the Chrome placement rules).
- "Open all" on folders of the bookmarks bar; "Close tabs to the left/right" on tabs.

## Capabilities

### Modified Capabilities

- `bookmarks`: groups, organising several bookmarks, Open all, import placement.
- `browsing`: closing tabs on one side.
- `configuration-backup`: restored bookmarks go into "Imported" without a group.

## Impact

- Data: database schema 4 (`bookmarks.group_id`, references `groups`, set to null when the group is deleted); fixture `schema-v4.sql`. Backups carry the group of top-level items (ignored when restoring, by owner decision). Chrome/Edge exports unchanged (all bookmarks).
- Code: bookmark rules and placement (core), `BookmarkStore`, contract (`bookmarks:moveMany`, `bookmarks:deleteMany`, `bookmarks:openAll`, `tab:closeSide`, group fields), main handlers, `WorkspaceService.closeTabsBeside`, renderer bar/star/dialogs/settings/tab menu.
- Docs: PRODUCT decisions, ARCHITECTURE, persistence, CHANGELOG, HANDOFF, wiki.

## Out of Scope

Drag and drop on the bookmarks bar, a bookmark in several groups, confirmation before Open all, tab groups, "Close other tabs".
