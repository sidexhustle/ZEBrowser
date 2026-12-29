# Architecture

ZE Browser is an Electron desktop app for Windows. Each account is an isolated, persistent
Chromium session; each tab is a native web view; one service in the main process owns the whole
workspace, and a sandboxed React UI mirrors it — in the main window and in tab windows (one tab
moved into its own window, for example on a second monitor). This document is the map: layers, processes,
data flows, lifecycle and contracts, plus an index of the [decision records](docs/decisions/README.md).

Mandatory rules: [REQUIREMENTS.md](REQUIREMENTS.md). Owner decisions: [PRODUCT.md](PRODUCT.md).
Change an accepted decision only with a demonstrated need and owner approval ([AGENTS.md](AGENTS.md)).

**Stack:** Electron 45.8.2 (Chromium 156, Node.js 24.24) · electron-vite 6 / Vite 8 · React 19 ·
TypeScript 6 (strict) · Tailwind CSS 4 · shadcn/ui (Radix) · lucide icons · Zustand · zod 4 ·
SQLite through `node:sqlite` + Drizzle ORM / drizzle-kit · Ghostery adblocker engine ·
electron-log · electron-context-menu · Vitest 5 · Playwright 1.66 · electron-builder 26 ·
ESLint 10 + typescript-eslint · Prettier · dependency-cruiser.

## System overview

```mermaid
flowchart LR
  user((User))
  subgraph app["ZE Browser"]
    ui["UI renderer<br/>React, sandboxed<br/>app://ui"]
    main["Main process<br/>WorkspaceService + adapters"]
    pages["Web pages<br/>one WebContentsView per tab<br/>session persist:accountId"]
    popups["Popup windows<br/>same account session"]
    tabwin["Tab windows<br/>app UI + one tab's page"]
  end
  data[("data folder<br/>application.db, browser,<br/>logs, backups, adblock")]
  sites["Websites"]
  lists["Filter lists<br/>raw.githubusercontent.com"]

  user --> ui
  user --> pages
  ui <-->|"window.ze: commands and state"| main
  main -->|"create, show, hide, close"| pages
  pages -->|"events: title, load, crash, new window"| main
  main --> popups
  user --> tabwin
  tabwin <-->|"window.ze: own tab only"| main
  main -->|"move a page in and out"| tabwin
  main <--> data
  pages <--> sites
  main --> lists
```

## Layers and boundaries

The owner-defined structure under `src/` is a layered modular monolith
([decision 0002](docs/decisions/0002-layered-modular-monolith.md)):

```mermaid
flowchart TB
  bootstrap["bootstrap<br/>composition root, lifecycle, window, app:// protocol"]
  infra["infrastructure<br/>Electron views and sessions, permissions, downloads,<br/>SQLite, files, adblock, logging, IPC server"]
  modules["modules<br/>WorkspaceService, sleep policy, unread counts<br/>ports: BrowserEngine, EngineEvents, WorkspaceRepository"]
  core["core<br/>domain types and rules, IPC contract, shortcuts (pure)"]
  preload["preload<br/>window.ze bridge"]
  renderer["renderer<br/>React UI"]

  bootstrap --> infra
  bootstrap --> modules
  bootstrap --> core
  infra --> modules
  infra --> core
  modules --> core
  preload --> core
  renderer --> core
  renderer -.->|"IPC through window.ze only"| preload
```

| Layer | Contains | May import |
|---|---|---|
| `src/core` | Domain types and pure rules (`domain/`), the typed IPC contract (`ipc/`), keyboard shortcuts | Nothing else — no Electron, Node.js built-ins or React |
| `src/modules` | Application logic: `workspace/` (service and ports), `sign-in/`, `sleep/`, `notifications/`, `performance/` | `core` — no Electron, Node.js built-ins, React or adblock library |
| `src/infrastructure` | Adapters: `browser/`, `adblock/`, `backup/`, `bookmarks/`, `images/`, `ipc/`, `persistence/`, `platform/` | `core`, `modules`, Electron, Node.js, libraries — not `bootstrap`, `preload`, `renderer` |
| `src/bootstrap` | `main.ts` (composition root), `main-window.ts`, `app-protocol.ts` | The layers it wires |
| `src/preload` | `index.ts`: UI `window.ze`; `notifications.ts`: closed-over notification-only API for registered remote main frames | `core` and Electron's bridge APIs |
| `src/renderer` | React UI: `app/`, `features/`, `components/ui/`, `state/`, `platform/`, `mocks/` | `core` and UI libraries — no Electron, Node.js built-ins or other layers |

[`.dependency-cruiser.cjs`](.dependency-cruiser.cjs) enforces these rules on every `npm run lint`
(together with ESLint rules for the renderer and separate TypeScript projects), and also forbids
circular dependencies and imports from `tests` into `src`.

## Runtime processes

| Process | Code | Privileges |
|---|---|---|
| Main | `out/main`: bootstrap, infrastructure, modules, core | Node.js and Electron; owns data, sessions, windows and pages |
| UI renderer | `out/renderer` served on `app://ui`; preload `out/preload/index.cjs` | Sandboxed, context-isolated, no Node.js; only `window.ze` |
| Web pages | One `WebContentsView` per tab, in the account's partition | Sandboxed, context-isolated, no Node.js or `window.ze`; restricted notification preload |
| Popup windows | Child windows of the window that shows their opener tab, in the opener's partition | Same as web pages |
| Tab windows | The UI renderer on `app://ui/index.html?window=tab&tab=<id>` (same preload) plus the tab's `WebContentsView` | Like the UI renderer, but only `TAB_WINDOW_COMMANDS` for its own tab and only that tab's state |
| Chromium helpers | GPU, network and utility processes | Managed by Electron |

Chromium decides how pages map to operating-system processes; related pages (for example a popup
and its opener) may share one.

## Main data flows

### UI command → main process → pages → state

```mermaid
sequenceDiagram
  participant UI as UI (renderer)
  participant Server as Command server
  participant WS as WorkspaceService
  participant Engine as ViewEngine
  participant Pub as StatePublisher
  UI->>Server: window.ze.invoke('account:select', { accountId })
  Server->>Server: check sender (main window, app origin) and zod schema
  Server->>WS: selectAccount(accountId)
  WS->>Engine: createTab (only if the account was asleep), showTab
  WS-->>Pub: change → schedule (at most one push per 40 ms)
  Pub-->>UI: ze:state (AppState, configuration only if changed)
  WS-->>WS: dirty → saved 400 ms later in one transaction
```

- **Page events:** `ViewEngine` listens to every page (title, loading, navigation, load errors,
  crashes, audio, icons, find results, full screen, new windows) and reports through
  `EngineEvents` (`tabChanged`, `tabOpenedByPage`, `tabClosedByPage`). `WorkspaceService` updates
  tab state and unread counts (parsed from titles) and publishes the new state.
- **Page area:** the UI of each window reports where its page goes (`view:layout`: bounds, and
  whether a menu or dialog covers it); the engine positions that window's visible view or hides it
  ([decision 0007](docs/decisions/0007-native-views-above-ui.md)). Commands about "the shown page"
  (`view:*`, `find:*`, `zoom:change`, `window:toggleFullscreen`) act on the sender's window.
- **Tab windows** ([decision 0015](docs/decisions/0015-tab-windows.md)): `tab:openWindow` →
  `WorkspaceService.openTabWindow` (the tab gets a page, the engine opens the window, then the tab
  is marked `detached` and the main window moves on to the nearest other tab) → `ViewEngine`
  re-parents the page's view into a window made by `createTabWindow` (bootstrap), which loads the
  UI as `TabWindowApp`. The main window never shows a detached tab (placeholder with *Show window* /
  *Move back here*). Closing the window (X, Alt+F4, Ctrl+W) moves the view back and reports
  `tabWindowClosed`; `tab:returnToMainWindow` also selects it there. Questions carry the `tabId` of
  the page (or of the tab that opened a sign-in popup) and are shown in that tab's window; popups
  open over it and follow it; links that open tabs open them in the main window. Open tab windows
  are remembered in `meta` `tabWindows` and reopened at start-up.
- **Shortcuts inside pages:** `before-input-event` → `matchShortcut` (`src/core/shortcuts.ts`) →
  the intent is sent to the UI on `ze:intent`, which performs it exactly like a key pressed in the
  UI. Ctrl+K stays with the website.
- **Persistence:** persistent changes mark the workspace dirty; it is saved 400 ms later and at
  shutdown in one transaction. Permission answers and pending deletions are written immediately.
  Details: [docs/architecture/persistence.md](docs/architecture/persistence.md).
- **Selection:** the main process changes the native page immediately and pushes authoritative
  account/tab selection. The UI does not optimistically select and then revert on an older push.
- **Zoom:** Chromium's persistent per-host zoom map is the authority in each isolated account
  session. Tests cover independent accounts, host navigation, sleeping, restart, reset and Ctrl+wheel.
- **Notifications:** a small main-frame preload supports bounded notification creation/closure
  only. The main derives account/origin from the registered sender, rechecks permission, labels
  native notifications and retains routes for sleeping accounts and Windows activation. Unsupported
  frames/workers cannot fall back to unlabelled notifications. Optional Windows shortcut setup is
  an explicit UI command; identities are stable and separate per data root.
- **Updates:** `UpdateService` starts no network work until `updates:check`. `GitHubUpdateSource`
  sends GETs through a dedicated in-memory session (`ze-updates`: no cookies, cache or account data)
  that follows GitHub's redirect to its download CDN; the session's request filter admits only
  `isTrustedUpdateUrl` addresses (core/domain/releases) on every hop. A GET whose connection fails
  before any response is retried once; a download stops only after 60 s without data. Stable GitHub metadata,
  manifest size/SHA-256 and the ZIP are validated. A private job descriptor starts an independent
  Windows worker; the app waits for its journalled readiness before graceful shutdown. Same-volume
  program replacement and wrapper rollback leave personal data intact; `Start.bat` honours recovery.
- **Saved passwords:** `LoginController` registers `preload/logins.cjs` for every account session.
  The preload (isolated world, main frame, nothing exposed to pages) handshakes synchronously; the
  main process accepts only an account session's main frame on an exact HTTPS origin (URL and
  security origin) and hands out a per-document token. Pages report sign-in form presence and
  trusted sign-in submissions (→ PromptBar "Save password?"); `logins:fill`/`logins:saveFromPage`
  act only on the page shown in the sender's window (the active tab of the active account, or a tab window's own tab) and only on the saved origin; the preload checks
  `location.origin` again. `LoginStore` keeps DPAPI ciphertext (safeStorage) in `saved_logins`;
  `BackupService` seals/opens exported passwords with `vault.ts` (scrypt + AES-256-GCM).
- **Still picture under overlays:** when a menu or dialog covers part of the page, `view:layout`
  carries `snapshot: true`; the engine captures the page (≤ 250 ms), pushes it on `ze:snapshot` to
  the UI only, then hides the live page. The full settings page requests no picture.
- **Clearing an account's data:** `account:clearData` → `WorkspaceService.clearAccountData` →
  `BrowserEngine.clearAccountData` (cache only, or cookies + storage + caches with its popups closed)
  → open pages reload after signing out. Other accounts, permissions and zoom are untouched.
- **Duplicating an account:** `account:duplicate` → `WorkspaceService.duplicateAccount` (rules in
  `core/domain/account-copy.ts`: name "… (copy)", the next colour its group does not use, placed
  directly below the original) → the handler saves the workspace and `PermissionStore.copyAccount`
  copies the remembered answers in one transaction, before any page of the copy can ask. The copy's
  partition `persist:<new id>` starts empty (signed out); saved passwords and tabs stay with the original.
- **Bookmarks** (per account group, desktop app only): `BookmarkStore`
  (`src/infrastructure/persistence/bookmark-store.ts`) keeps the tree in memory and writes each
  change in one transaction (rules in `src/core/domain/bookmarks.ts`); `StatePublisher` sends
  `AppState.bookmarks` to a window only when the bookmark revision changed for it (tab windows get
  them too). The UI shows `BookmarksBar`, `BookmarkStar` and Settings › Bookmarks
  (`src/renderer/features/bookmarks/`). `bookmarks:open` takes only the bookmark id: the main process
  reads the address and the target from the sender — a tab window's own tab, or the active tab of
  the active account at that moment. Bookmark files: `src/core/domain/bookmark-html.ts` (Chrome's
  export format, a tolerant reader without an HTML engine, Chrome's placement rules) and
  `BookmarkFiles` (`src/infrastructure/bookmarks/`, native dialogs). Ctrl+D, Ctrl+Shift+B and
  Ctrl+Shift+O act in the main window only; `ViewEngine` leaves them to pages of tab windows.
  Groups: items directly on the bar carry `groupId` (`group_id` → `groups`, set null when the group is
  deleted; `BookmarkStore.retainGroups` follows config changes); `groupOf`/`barItems`/`findInGroup`
  decide what a bar and the star show (tab windows: their account's group). Settings › Bookmarks
  selects several items and moves them with native drag and drop (`bookmarks:moveMany`, pure
  `moveNodes`) or deletes them (`bookmarks:deleteMany`); `bookmarks:setGroup`. Imports go into a new
  folder "Imported" without a group (`placeImport`). `bookmarks:openAll` opens a folder's direct
  links as tabs of the active account; `tab:closeSide` → `WorkspaceService.closeTabsBeside`.
  Bookmarks without an icon get the website icon of their page: the main window's UI
  (`useBookmarkPageIcons`) watches all tabs in the state and sends `bookmarks:pageIcon` once per
  address and icon; `ViewEngine` clears a tab's icon when it moves to another origin.
- **Images from links** (account pictures, bookmark icons): `image:download` (main window only) →
  `ImageDownloader` (`src/infrastructure/images/`) fetches in its own session without cookies; its
  `webRequest.onBeforeRequest` checks every request and redirect (rules and private-address checks
  in `src/core/domain/images.ts`, plus a DNS lookup); the bytes are accepted by their signature and
  header size (`imageInfo`). The UI fits the returned `data:` URL with a canvas (`avatarFromImage`,
  `smallIcon`) and keeps it only when the form is saved.
- **Sign-in check** (Settings › Manage accounts, main window only): `signin:check` → `SignInCheck`
  (`src/modules/sign-in/`; three accounts at a time, results in memory, pushed as
  `AppState.signInCheck`) → `SignInProber` reads the open page of an awake account
  (`ViewEngine.openPageOn`) or loads the home page in a hidden `BrowserWindow` of the account's
  session and destroys it afterwards. The page is read in an isolated world; the rules (labels,
  sign-in addresses, how long a finding must hold) are in `src/core/domain/sign-in.ts`. Hidden pages
  are refused every permission, download, popup, dialog and passkey. `SignInCheck.forget` runs before
  an account's data is deleted or cleared; `signin:open` shows the account's website.
- **Backups** (`BackupService`): export adds bookmarks (`backupBookmarks`), the open tabs from the
  runtime and the permission answers; import places the bookmarks with `placeImport` and checks
  them with `BookmarkStore.checkInsert` before anything changes, makes a database copy
  (`AutomaticCopies.copyNow`) and the JSON safety copy, then `WorkspaceService.importConfig(config,
  tabs)` (tabs only for accounts new here), passwords, `PermissionStore.importMissing`, bookmarks.
- **Screen capture:** refused. Electron 45 reports `getDisplayMedia()` and legacy
  `getUserMedia({ chromeMediaSource })` alike as `display-capture`, and the legacy request would
  bypass any picker, so the permission is denied and the display-media handler returns no stream.
- **Memory:** `performance:memory` maps the processes of each account's pages, popups and frames
  (`ViewEngine.accountProcesses`) onto `app.getAppMetrics()` with `memoryUsage()` in
  `src/modules/performance/`.
- **Lazy loading:** at start-up every account is restored *asleep* with its saved tabs but no
  pages. `start()` wakes only the start-up account (last used or first, per setting) and creates a
  page for its active tab only; other tabs get a page when first shown.
- **Sleeping:** every 60 seconds `sleepIdleAccounts()` asks the sleep policy
  (`src/modules/sleep/sleep-policy.ts`) for background accounts idle longer than the setting
  (15 minutes by default, 0 = never) that are not marked "never sleep" and not busy (audio, camera
  or microphone allowed, a download, a popup). Sleeping closes the account's pages and popups; the
  session stays on disk. Selecting a sleeping account wakes it and loads only its active tab.
- **Session setup:** `AccountSessions.use(...)` registers setups (permissions, downloads, adblock)
  that run once for every account session when it is first opened
  ([decision 0006](docs/decisions/0006-global-adblock-ghostery-engine.md)).

## Lifecycle

**Start-up** ([`src/bootstrap/main.ts`](src/bootstrap/main.ts)):

1. Register the privileged `app://` scheme; set the Windows app id (and test switches with `ZE_TEST=1`).
2. **Data paths:** resolve the data folder, check that it is writable, and point Chromium's user
   data, session data, crash dumps and logs into it — before Chromium touches any storage. On
   failure: error dialog, exit.
3. **Single instance:** request the lock (per data folder). A second instance exits; the running
   one brings its window to the front.
4. **Logging** to `data\logs\main.log`; `<webview>` attachment is blocked for all web contents.
5. **App ready:** no application menu; the UI's own session may only write to the clipboard; the
   built UI is served on `app://ui` (during `npm run dev` the Vite dev server is used).
6. **Database:** open `application.db` and run SQLite's `quick_check`; back it up and migrate if
   needed, or refuse a newer database. If the file is damaged (SQLite reports corruption), or
   missing while automatic copies exist, the newest copy that opens, upgrades and loads completely
   is staged and the user chooses: restore it (one rename; the damaged file and its journal are kept
   in `data\backups\damaged`), start with empty settings, or quit
   ([`database-recovery.ts`](src/bootstrap/database-recovery.ts),
   [`recovery.ts`](src/infrastructure/persistence/recovery.ts)).
7. **Load the workspace** (groups, accounts, tabs, settings), remembered permissions and the
   window position.
8. **Retry pending login-data deletions**, before any account session is opened — never for an
   account that exists in the loaded settings.
9. **Main window** (frameless, hidden until ready).
10. **Services:** permissions, downloads and adblock as session setups; `ViewEngine`;
    `WorkspaceService`; `BackupService`; `StatePublisher`; save scheduling with automatic copies
    of the settings (60 seconds after a configuration change, newest five kept); settings listeners
    (title-bar colours, adblock switch).
11. **IPC command server** with the trusted-sender check.
12. **Window and app events:** full screen, save the window position on close (closing the main
    window quits the app, tab windows included), reload the UI if its renderer crashes, focus on a
    second start.
13. **Load the UI**, reopen the tab windows that were open (`meta` `tabWindows`, one change; their
    pages load), then `WorkspaceService.start()` wakes the start-up account; log `ui-ready`.
14. Start the sleep timer (every 60 seconds).

**Shutdown** (`before-quit`; one coordinator `running → stopping → stopped`, so later quit
requests wait for it): stop the sleep timer → save the window position and the open tab windows →
hide the windows; closing them no longer returns pages, and no page or popup can veto the quit →
stop state pushes → save the workspace → flush cookies and storage of every opened session and make a
pending automatic copy of the settings (together at most 3 seconds) → close the database → log `ZE Browser closed` → quit. When Windows shuts down or signs
out (`session-end`), the window position, the tab windows and the workspace are saved
synchronously and the database is closed.

## Contracts

### IPC contract — [`src/core/ipc/contract.ts`](src/core/ipc/contract.ts)

UI → main process on one channel (`ze:command`); every payload is validated by its zod schema.
Senders are the main window's interface or a tab window's (which may only send
`TAB_WINDOW_COMMANDS`, naming its own tab and its own questions); handlers receive the sender
(`CommandContext`):

| Area | Commands |
|---|---|
| State | `state:get` |
| Accounts | `account:select`, `account:add`, `account:duplicate`, `account:update`, `account:delete`, `account:move`, `account:moveToGroup`, `account:sleep`, `account:sleepAllBackground`, `account:markRead`, `account:clearData` |
| Groups | `group:add`, `group:rename`, `group:toggle`, `group:move`, `group:delete` |
| Settings | `settings:update` |
| Tabs | `tab:select`, `tab:open`, `tab:close`, `tab:closeSide` (left or right of a tab), `tab:reopen`, `tab:navigate`, `tab:back`, `tab:forward`, `tab:reload`, `tab:stop`, `tab:home` |
| Tab windows | `tab:openWindow`, `tab:returnToMainWindow`, `tab:focusWindow` |
| Page area | `view:layout`, `view:focusPage`, `find:query`, `find:stop`, `zoom:change`, `window:toggleFullscreen`, `window:close` (tab windows: Ctrl+W, like the X button) |
| Prompts | `prompt:respond`, `permissions:revoke` |
| Downloads | `download:open`, `download:showInFolder`, `download:cancel`, `download:clear` |
| Backup | `backup:export` (optionally with protected saved passwords), `backup:chooseImport`, `backup:applyImport` (file password or skip; restore permissions or not) |
| Images | `image:download` (main window: an image the user pasted the link of) |
| Saved passwords | `logins:fill`, `logins:saveFromPage` (only the page shown in the sender's window: the active tab of the active account, or a tab window's own tab), `logins:delete`, `logins:reveal` (Show/Copy in the main window's UI) |
| Bookmarks | `bookmarks:add`, `bookmarks:addFolder`, `bookmarks:addTab`, `bookmarks:update` (also the icon), `bookmarks:pageIcon`, `bookmarks:move`, `bookmarks:moveMany`, `bookmarks:delete`, `bookmarks:deleteMany`, `bookmarks:setGroup`, `bookmarks:openAll`, `bookmarks:import`, `bookmarks:export` (main window); `bookmarks:open` (also tab windows, in their own tab) |
| Sign-in check | `signin:check` (all accounts, or one again), `signin:stop`, `signin:open` (main window) |
| Other | `adblock:update`, `app:openDataFolder`, `app:createDesktopShortcut` (portable Windows build), `performance:memory` |
| Windows notifications | `notifications:enableWindows`, `notifications:disableWindows` |
| Manual updates | `updates:check`, `updates:install`, `updates:openRelease` |

Main process → UI: `ze:state` (`AppState` built per window — a tab window gets only its own
account, tab, questions and saved logins; revisions, configuration when it changed, accounts'
runtime sessions and tabs, downloads, prompts (incl. "Save password?"), remembered permissions,
saved passwords without the passwords, tabs showing a sign-in form, find, zoom and full screen of
the receiving window,
adblock status, app info, notification registration and update state), `ze:intent` (`ShortcutIntent`),
`ze:notice` (a short message) and `ze:snapshot` (a still picture of the page under an overlay).
Replies have the form `{ ok: true, value }` or `{ ok: false, message }`.

**Adding a command** (and every other kind of extension): see
[docs/development/EXTENDING.md](docs/development/EXTENDING.md).

### Ports — [`src/modules/workspace/ports.ts`](src/modules/workspace/ports.ts)

| Port | Purpose | Implemented by |
|---|---|---|
| `BrowserEngine` | Create, navigate, show and close tab pages; open and close tab windows; discard an account's pages; delete its login data; report activity (audio, camera/microphone, downloads, popups, tab windows) | `ViewEngine` (`src/infrastructure/browser/view-engine.ts`); a fake in `tests/unit/workspace-service.test.ts` |
| `EngineEvents` | Page → service: `tabChanged`, `tabOpenedByPage`, `tabClosedByPage`, `tabWindowClosed` | `WorkspaceService` |
| `WorkspaceRepository` | Atomic save of the whole workspace | `SqliteWorkspaceRepository` (`src/infrastructure/persistence/workspace-repository.ts`) |
| `Clock`, `IdGenerator` | Time and ids (deterministic in tests) | `src/bootstrap/main.ts` |

### Data formats

The database schema and migrations, the settings keys and the `ze-browser-config` backup format
(version 1), with their evolution rules: [docs/architecture/persistence.md](docs/architecture/persistence.md).

## Security model

Websites are untrusted: pages are sandboxed and context-isolated, without Node.js or the privileged UI bridge; each
account has its own persistent session; navigation is limited to web addresses; permissions are
denied unless the user allows them per account and website; links to other applications need
confirmation and dangerous protocols are refused. The UI runs on `app://ui` under a strict CSP and
talks to the main process only through the validated contract. Packaged builds use hardened
Electron fuses and cookie encryption. Details, privacy and vulnerability reporting:
[SECURITY.md](SECURITY.md).

## Packaging and distribution

`npm run package` bundles everything with electron-vite, builds an unpacked Windows app with
electron-builder (asar, fuses, no `node_modules`) and assembles the portable folder
`release\verified\ZE Browser\` (`app\` with `LICENSE.txt` and generated `THIRD-PARTY-NOTICES.txt`,
`Start.bat`, `Update.bat`, `README.txt`, `VERSION.txt`) plus a ZIP,
versioned manifest and SHA256SUMS. Temporary builder output never deletes `dist` or unrelated release files.
`Build-Portable.bat` does all of this from a clean checkout. `Update.bat` replaces `app\` from a
newer ZIP and keeps `data\`. Builds are unsigned. See
[decision 0011](docs/decisions/0011-portable-packaging.md).
Current notification/update decisions: [0012](docs/decisions/0012-notifications-and-manual-updates.md).
Publication is owner-gated: [release procedure](docs/releases/README.md).

## Testing

Unit tests (pure rules, the service with fakes), integration tests (real SQLite), end-to-end and
security tests (the built app against a local test site), UI tests (mock mode in Microsoft Edge),
visual capture, a portable smoke test and benchmarks. `npm run verify` runs the checks before every
commit; CI runs them on Windows. See [docs/testing/README.md](docs/testing/README.md) and
[decision 0010](docs/decisions/0010-test-strategy.md).

## Approved decisions

| Topic | Decision | Record |
|---|---|---|
| Platform and web content | Electron; one `WebContentsView` per tab; one persistent partition per account | [0001](docs/decisions/0001-electron-views-and-account-partitions.md) |
| Code structure | Layered modular monolith; boundaries enforced by dependency-cruiser and ESLint | [0002](docs/decisions/0002-layered-modular-monolith.md) |
| State and IPC | Main process is the single source of truth; typed, validated IPC; browser mock mode | [0003](docs/decisions/0003-main-process-source-of-truth.md) |
| Storage | SQLite via `node:sqlite`, Drizzle schema and migrations, own transactional runner (replaces the JSON-file plan) | [0004](docs/decisions/0004-sqlite-with-node-sqlite-and-drizzle.md) |
| Data folder | Portable layout, single instance per data folder, separate development and test data, cookie encryption | [0005](docs/decisions/0005-portable-data-layout.md) |
| Ad blocking | One global switch; Ghostery core engine, network requests only, lists cached weekly | [0006](docs/decisions/0006-global-adblock-ghostery-engine.md) |
| Native views | Pages hidden (with a still picture) under menus and dialogs, native tooltips, bars that shrink the page area, frameless window with Windows caption buttons | [0007](docs/decisions/0007-native-views-above-ui.md) |
| User agent | Default Electron user agent, no identity masking | [0008](docs/decisions/0008-default-user-agent.md) |
| Tooling | TypeScript 6, ESLint + typescript-eslint, Prettier, dependency-cruiser | [0009](docs/decisions/0009-typescript-and-linting.md) |
| Tests | Real app, local test site, synthetic data; suites from unit tests to the portable smoke test | [0010](docs/decisions/0010-test-strategy.md) |
| Packaging | electron-builder "dir" + own portable folder + ZIP + `Update.bat`; unsigned; fuses | [0011](docs/decisions/0011-portable-packaging.md) |
| UI technology and layout | React, TypeScript, Tailwind, shadcn/ui (Radix), lucide, small Zustand stores; layout "Workbench" approved in v0.1 | [PRODUCT.md](PRODUCT.md) |
| Sleeping | Close the account's pages and keep its session; automatic after idle time with protections; never the active account | [Main data flows](#main-data-flows) |
| Unread counts | Parsed from page titles ("(3) …", "[3] …"); no site-specific code | `src/modules/notifications/unread.ts` |
| Specifications | OpenSpec: current behaviour in `openspec/specs/`, changes in `openspec/changes/` | [AGENTS.md](AGENTS.md) |
| Licence | MIT; third-party notices generated from the bundles into `app\` | [0013](docs/decisions/0013-mit-licence-and-third-party-notices.md) |
| Tab windows | Main window plus windows that show one tab each; window-aware commands and state | [0015](docs/decisions/0015-tab-windows.md) |

## Open proposals and future work

No proposal is open at v1.0. Ideas that were considered and set aside, to be reopened only with a
new issue and a demonstrated need:

| Topic | Today | Possible direction |
|---|---|---|
| Cosmetic ad filtering | Network requests only | Only if it can be done safely for many sessions |
| User-chosen data folder | Next to `app\` (or `--data-dir`) | Only if needed |
| Sign-in providers refusing embedded browsers | Honest default user agent ([0008](docs/decisions/0008-default-user-agent.md)) | Per-website exception only with owner approval |
| Performance | Measured with 30 synthetic accounts ([docs/benchmarks](docs/benchmarks/)) | Re-measure after Electron upgrades |

## Where to find things

| Looking for | Go to |
|---|---|
| Domain model and rules (accounts, ordering, identity, sites, settings, backup format, addresses) | `src/core/domain/` |
| UI ↔ main contract and channel names | `src/core/ipc/contract.ts`, `src/core/ipc/channels.ts` |
| Keyboard shortcuts | `src/core/shortcuts.ts`; UI side: `src/renderer/app/intents.ts` |
| Workspace logic (accounts, groups, tabs, lazy loading, sleeping, unread, import, clearing data) | `src/modules/workspace/workspace-service.ts`, `ports.ts` |
| Memory per account | `src/modules/performance/memory-usage.ts` |
| Popup bounds, camera/microphone rules | `src/core/domain/popup-bounds.ts`, `src/core/domain/media-permissions.ts` |
| Sleep rules · unread parsing | `src/modules/sleep/sleep-policy.ts` · `src/modules/notifications/unread.ts` |
| Pages, tabs, popups, tab windows (hosts), navigation guard, find, zoom, crash state | `src/infrastructure/browser/view-engine.ts` |
| Tab windows: window factory, placement, interface | `src/bootstrap/main-window.ts`, `src/core/domain/window-placement.ts`, `src/renderer/app/TabWindowApp.tsx`, `src/renderer/features/browser/TabWindowToolbar.tsx`, `src/renderer/state/page-target.ts` |
| Account sessions, permissions, downloads, favicons, login-data deletion | `src/infrastructure/browser/` |
| Adblock | `src/infrastructure/adblock/adblock-service.ts` |
| Export and import | `src/core/domain/backup.ts`, `src/infrastructure/backup/backup-service.ts` |
| Images from links (rules, download, fitting) | `src/core/domain/images.ts`, `src/infrastructure/images/image-downloader.ts`, `src/renderer/features/images/ImageLinkField.tsx`, `src/renderer/features/accounts/avatar-image.ts` |
| Accounts that are not signed in (rules, queue, hidden pages, list) | `src/core/domain/sign-in.ts`, `src/modules/sign-in/sign-in-check.ts`, `src/infrastructure/browser/sign-in-prober.ts`, `src/renderer/features/settings/sections/SignInCheckRows.tsx` |
| Bookmarks (tree rules, Chrome/Edge files, store, bar, star, manager) | `src/core/domain/bookmarks.ts`, `src/core/domain/bookmark-html.ts`, `src/infrastructure/persistence/bookmark-store.ts`, `src/infrastructure/bookmarks/`, `src/renderer/features/bookmarks/`, `src/renderer/features/settings/sections/BookmarksSection.tsx` |
| Database, migrations, repositories | `src/infrastructure/persistence/` |
| Data folder and logging | `src/infrastructure/platform/` |
| Command server and state push | `src/infrastructure/ipc/` |
| Start-up, shutdown, window, `app://` protocol | `src/bootstrap/` |
| Bridge | `src/preload/index.ts` |
| Account notification delivery | `src/infrastructure/browser/notifications.ts`, `src/preload/notifications.ts`, `src/core/ipc/notifications.ts` |
| Saved passwords (save, fill, store, protected export) | `src/preload/logins.ts`, `src/infrastructure/browser/logins.ts`, `src/infrastructure/persistence/login-store.ts`, `src/infrastructure/backup/vault.ts`, `src/core/domain/logins.ts`, `src/core/ipc/login-channels.ts` |
| Update source and orchestration | `src/infrastructure/updates/`, `src/core/domain/releases.ts`, `resources/portable/tools/update.ps1` |
| UI: shell, features, components, stores, desktop/mock switch, mock data | `src/renderer/app/`, `features/`, `components/ui/`, `state/`, `platform/`, `mocks/` |
| Tests, test site, historical fixtures | `tests/` ([docs/testing](docs/testing/README.md)) |
| Build and packaging | `electron.vite.config.ts`, `vite.shared.ts`, `electron-builder.yml`, `scripts/` (incl. `third-party-notices.mjs`, `check-desktop-bundle.mjs`), `resources/portable/` |
| How to extend the app | [docs/development/EXTENDING.md](docs/development/EXTENDING.md) |
| Lint and boundaries | `eslint.config.js`, `.dependency-cruiser.cjs` |
| Continuous integration | `.github/workflows/ci.yml` |
| Specifications of current behaviour | `openspec/specs/` |
| Edge cases and reference behaviours | `docs/product/` |
| Current state of the work | [docs/development/HANDOFF.md](docs/development/HANDOFF.md), [GitHub Project](https://github.com/users/sidexhustle/projects/3) |

Project modules (field in the GitHub Project) and where their code lives:

| Module | Main code |
|---|---|
| Accounts | `src/core/domain/`, `src/modules/workspace/`, `src/renderer/features/accounts/`, `src/renderer/features/groups/` |
| Sidebar & UI | `src/renderer/app/`, `src/renderer/features/sidebar/`, `src/renderer/features/browser/`, `src/renderer/components/ui/`, `src/renderer/styles/` |
| Navigation & Tabs | `src/modules/workspace/`, `src/infrastructure/browser/view-engine.ts`, `src/core/shortcuts.ts`, bookmarks (`src/core/domain/bookmarks.ts`, `src/renderer/features/bookmarks/`) |
| Web Platform | `src/infrastructure/browser/` (popups, permissions, downloads, favicons) |
| Performance | `src/modules/sleep/`, lazy loading in `workspace-service.ts`, `scripts/benchmark.ts` |
| Privacy & Adblock | `src/infrastructure/adblock/`, `src/infrastructure/browser/permissions.ts`, `account-sessions.ts` |
| Settings | `src/renderer/features/settings/`, `src/core/domain/settings.ts` |
| Backup & Compatibility | `src/core/domain/backup.ts`, `src/infrastructure/backup/`, `src/infrastructure/persistence/`, `tests/fixtures/` |
| Distribution | `scripts/`, `resources/portable/`, `electron-builder.yml`, `src/bootstrap/` |
| Engineering | Configuration files, `tests/`, `.github/workflows/` |
| Documentation | `*.md`, `docs/` |

[#32]: https://github.com/sidexhustle/ZEBrowser/issues/32
[#37]: https://github.com/sidexhustle/ZEBrowser/issues/37
[#45]: https://github.com/sidexhustle/ZEBrowser/issues/45
[#61]: https://github.com/sidexhustle/ZEBrowser/issues/61
