# Proposal

## Why

Owner request #99 (2026-12-20): "I want add bookmark features, all accounts, groups can see it. Put
it below address bar like chrome/edge, support nested folder level bookmark." and "The bookmark
import/export must match the behavior of chrome/edge, mean i can import/export from/to
chrome/edge." Split into #100 (bookmarks bar) and #101 (import/export).

## What Changes

- **Bookmarks shared by all accounts and groups**, in nested folders, stored in the settings
  database (new table, schema version 3).
- A **bookmarks bar** below the toolbar of the main window (and of tab windows): bookmarks with
  their website icon and name, folders as menus with submenus, a **»** menu for what does not fit.
  Click opens a bookmark in the current account's tab, Ctrl+click or middle-click in a new
  background tab of that account; in a tab window, a click opens it in that window's tab.
- A **star** in the address field and **Ctrl+D** bookmark the current page; a panel renames it,
  moves it to another folder or removes it.
- Right-click menu on the bar; **Settings › Bookmarks** (Ctrl+Shift+O) as the bookmark manager:
  add, edit, move up/down or to another folder, delete; **Show bookmarks bar** (Ctrl+Shift+B).
- **Import and export of bookmarks HTML files** in the format Chrome and Edge use, with Chrome's
  placement rules for imports (an **Imported** folder when the bar is not empty).
- New UI commands (`bookmarks:*`; tab windows may only open a bookmark in their own tab), a new
  setting `bookmarksBar`, three keyboard shortcuts.

## Capabilities

### New Capabilities

- `bookmarks`: bookmarks and folders shared by all accounts — bar, opening, star, editing, manager, import and export.

### Modified Capabilities

- `browsing`: the tab window shows the bookmarks bar and opens bookmarks in its own tab.

## Impact

- Code: `src/core/domain` (bookmark model, limits, rules, HTML format), `src/core/ipc/contract.ts`,
  `src/core/shortcuts.ts`, persistence (`schema.ts`, migration `0002`, `BookmarkStore`),
  `src/bootstrap/main.ts` (commands, state, automatic copies), `StatePublisher`, `ViewEngine` (keys),
  renderer (bar, star panel, dialogs, settings section, shortcuts).
- Data: database schema 3 (new table only; older data unchanged); fixture `schema-v3.sql`.
  Configuration backups are unchanged.
- Docs: ARCHITECTURE, persistence, SECURITY, PRODUCT, CHANGELOG, HANDOFF, wiki.

## Out of Scope

- Bookmarks in configuration backups (*Backup and restore*), drag and drop, website icons fetched
  by the app itself, importing directly from an installed Chrome/Edge, search engines and other
  data of bookmark files, syncing, per-account bookmarks.
