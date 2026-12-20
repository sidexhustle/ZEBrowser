# Tasks

## 1. Bookmark groups (#109)

- [x] 1.1 Core: `groupOf`, visibility, group handling in moves, `moveNodes`, import placement into "Imported"; verify with unit tests
- [x] 1.2 Storage: `group_id` migration (schema 4), fixture, `BookmarkStore` groups, `moveMany`, `removeMany`, `retainGroups`; verify with integration tests
- [x] 1.3 Main and UI: group in commands and the star, bar and star filtered by the group, "Show in group", labels, filter and note in Settings; verify with end-to-end tests

## 2. Organise in Settings (#110)

- [x] 2.1 Selection, drag and drop and "Delete selected" in Settings › Bookmarks; verify with end-to-end tests

## 3. Open all and closing tabs (#111, #112)

- [x] 3.1 `bookmarks:openAll` and the folder menu item; `tab:closeSide` and the tab menu items; verify with end-to-end and security tests

## 4. Integration

- [x] 4.1 Backups restore bookmarks into "Imported"; docs (PRODUCT, ARCHITECTURE, persistence, CHANGELOG, HANDOFF, wiki); `npm run verify`
