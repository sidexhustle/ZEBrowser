# Tasks

## 1. Core and workspace logic
- [x] 1.1 `BrowserTab.detached`, `WindowPlacement`, placement helpers and the tolerant `tabWindows`
      reader in `src/core/domain/`; `TAB_WINDOW_COMMANDS` and the new commands in the contract
- [x] 1.2 Ports: `openTabWindow`, `closeTabWindow`, `tabWindowClosed`, `AccountActivity.tabWindows`
- [x] 1.3 `WorkspaceService`: open/return/closed, neighbour selection, never show a detached tab in
      the main window, sleeping rules, links from a tab window; unit tests

## 2. Engine and bootstrap
- [x] 2.1 `ViewEngine` hosts (main window + tab windows): move pages, per-window layout, overlay
      pictures, find, zoom, full screen, intents; popups over the opener's window; quiet closes
- [x] 2.2 Command context with the sender; trusted senders and per-window authorisation
- [x] 2.3 `StatePublisher` with several targets (config sent per target); state per window
- [x] 2.4 Tab window factory, theme updates, placement persistence (`meta` `tabWindows`), restore at
      start-up, quit flow, Windows session end; prompts carry their `tabId`

## 3. Interface
- [x] 3.1 Page target context; `NavButtons`, `AddressField`, `LoginButton`, `FindBar`, `PromptBar`
      use it (main window behaviour unchanged)
- [x] 3.2 `TabWindowApp`: toolbar row with account, navigation, address, passwords, zoom, Move back;
      find bar, question bar, page area, notices, shortcuts, title
- [x] 3.3 Main window: tab context menu (Move to new window / Show window / Move back here / Close),
      *More actions* item, detached marker in the strip, placeholder in the page area

## 4. Tests
- [x] 4.1 End-to-end: move without reload, simultaneous use, navigation and shortcuts in the tab
      window, questions in the right window, close returns, Move back selects, restart restores
      placement, links and popups, sleeping, closing the main window quits
- [x] 4.2 Security: tab window interface limited to its command set and its own tab; hardened like
      the main interface
- [x] 4.3 Red checks for the key regressions; `npm run verify:release`

## 5. Documentation and release
- [x] 5.1 ARCHITECTURE, SECURITY, decision 0015, PRODUCT (owner decision), REQUIREMENTS,
      EXTENDING (window-aware commands), CHANGELOG, HANDOFF, release notes 1.4.0, screenshots
- [x] 5.2 Archive this change before the release pull request (1.4.0 is then released with the
      release checklist, including the wiki user guide)
