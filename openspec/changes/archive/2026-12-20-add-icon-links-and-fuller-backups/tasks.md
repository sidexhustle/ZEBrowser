# Tasks

## 1. Images from links and files (#107)

- [x] 1.1 Add `src/core/domain/images.ts` (link rules, private-address check, `imageInfo` from file signatures and headers); verify with unit tests
- [x] 1.2 Add `ImageDownloader` (dedicated session, manual redirects, DNS check, limits) and the `image:download` command (main window only); verify with desktop end-to-end and security tests
- [x] 1.3 Account form: *Image from link…*; bookmark dialog: icon from a link, from a file, automatic icon (`bookmarks:add`/`bookmarks:update` icon fields); verify with end-to-end tests

## 2. Website icons for bookmarks (#105)

- [x] 2.1 `bookmarks:pageIcon`, the main-window hook, and favicons cleared on navigation to another origin; verify with an end-to-end test

## 3. Fuller backups (#102)

- [x] 3.1 Backup format: bookmarks, tabs, permissions (export, parse with limits); verify with unit tests and a 1.7.0 fixture
- [x] 3.2 Restore: validation of the placed bookmarks, database copy, tabs for new accounts, permissions, bookmarks; chunked tab rows; preview and confirmation texts; what is not exported; verify with integration and end-to-end tests

## 4. Integration

- [x] 4.1 Update REQUIREMENTS 14, PRODUCT, SECURITY, ARCHITECTURE, persistence, CHANGELOG, HANDOFF and the wiki; run `npm run verify`
