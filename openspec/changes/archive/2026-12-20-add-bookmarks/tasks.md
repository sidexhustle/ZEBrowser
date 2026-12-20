# Tasks

## 1. Model and rules (core, #100)

- [x] 1.1 Add `src/core/domain/bookmarks.ts`: model, limits, title and address rules (`bookmarkUrl`), tree helpers, cycle check, move semantics; verify with unit tests in `tests/unit/bookmarks.test.ts`
- [x] 1.2 Add the icon rules (PNG only, ≤ 4 KB, ≤ 64×64 from the PNG header, 2 MB total); verify with unit tests including a tiny PNG that declares a huge image
- [x] 1.3 Add Ctrl+D, Ctrl+Shift+B and Ctrl+Shift+O to `matchShortcut`, the shortcut list and `needsUiFocus`, and the setting `bookmarksBar` (types, `normalizeSettings`, contract); verify with unit tests

## 2. Storage (#100)

- [x] 2.1 Add the `bookmarks` table to `schema.ts` and generate migration `0002_bookmarks` (schema 3); update docs/architecture/persistence.md; verify with an integration test that upgrades `schema-v2.sql` and keeps its data
- [x] 2.2 Add `BookmarkStore` (ordered load; add, add folder, update, move, delete with contents, insert a tree; one transaction per change; memory changes only after the commit); verify with integration tests (restart, cascade, positions, 2,000-item insert, failed write leaves everything unchanged)
- [x] 2.3 Add `tests/fixtures/database/schema-v3.sql` with synthetic bookmarks; verify with an integration test that opens it with the current app

## 3. Main process (#100)

- [x] 3.1 Add the `bookmarks:*` commands to the contract (only `bookmarks:open` for tab windows, acting on their own tab) and their handlers in `src/bootstrap/main.ts`; document them in ARCHITECTURE.md; verify with security end-to-end tests (malformed input refused, tab windows cannot change bookmarks)
- [x] 3.2 Send bookmarks in `AppState` only when they changed (`StatePublisher`), make bookmark changes trigger the automatic database copies, and intercept the bookmark keys only in the main window's pages (`ViewEngine`, no auto-repeat for Ctrl+D); verify with unit tests of the publisher and the end-to-end tests below

## 4. Interface (#100)

- [x] 4.1 Add the bookmarks bar to the main window and tab windows (icons, nested folder menus, "»" menu, empty hint, right-click menu in the main window); verify with desktop end-to-end tests (shared by accounts, click and Ctrl+click, nested menus, overflow, tab window opens in its own page)
- [x] 4.2 Add the star and its panel (rename, folder, Remove, Done) and Ctrl+D; verify with end-to-end tests (adds once, edits when bookmarked, remove)
- [x] 4.3 Add the bookmark dialogs and Settings › Bookmarks (tree, add, edit, move, delete with confirmation, Show bookmarks bar; desktop-only note in the browser mock mode); update CHANGELOG and the wiki user guide; verify with end-to-end tests (move into a folder, delete a folder, hide with Ctrl+Shift+B, restart)

## 5. Import and export (#101)

- [x] 5.1 Add `src/core/domain/bookmark-html.ts` (Chrome-identical writer, tolerant reader, Chrome placement, limits); verify with unit tests using synthetic Chrome-, Edge- and Firefox-style files and hostile input
- [x] 5.2 Add `bookmarks:import` / `bookmarks:export` (native dialogs, size limit, results) and their buttons and messages; update SECURITY.md, CHANGELOG and the wiki; verify with an end-to-end test (import placement, skipped entries, export and re-import unchanged)

## 6. Integration

- [x] 6.1 Run `npm run verify` and verify that it passes

## Workflow follow-up

- Archive the change after verification; release 1.6.0 following docs/releases/README.md.
- Propose follow-ups: bookmarks in configuration backups, website icons for bookmarks without one, drag and drop, importing from an installed Chrome/Edge.
