# Testing

How ZE Browser is tested, what each suite proves, and how to run and write tests. Decision
record: [0010](../decisions/0010-test-strategy.md).

## Rules

- **Synthetic data only.** Never use real websites, real accounts or credentials. Websites are
  played by the [local test site](#the-local-test-site); accounts have made-up names.
- **Test the real thing.** Electron behaviour (sessions, views, popups, permissions) is verified in
  the built desktop app. Fakes are used only at port boundaries (`BrowserEngine`,
  `WorkspaceRepository`), never to replace the code under test.
- **Never weaken, skip or delete a test to make it pass.** Fix the code or explain the change.
- **Every bug fix gets a regression test** that fails without the fix.
- Tests leave no traces: each test uses its own temporary data folder; nothing touches personal data.

## Suites

| Suite | What it proves | Command | Location |
|---|---|---|---|
| Unit | Pure rules: backup format, settings, addresses, shortcuts, data-folder resolution, download names, the UI command contract, camera/microphone rules and popup bounds (security-focused ones in `tests/unit/security.test.ts` and `security-rules.test.ts`), memory per account; `WorkspaceService` (lazy loading, one-click switching, tabs, tab windows, unread counts, sleeping, deletion, clearing data, import, saving) with a fake engine; tab window placement | `npm run test` | `tests/unit/` |
| Integration | Real SQLite files in temporary folders: new database, atomic saves, permissions, upgrades with backup, failed upgrade leaves data unchanged, newer database untouched, historical fixtures; damage detection, verified automatic copies, restoring the newest usable copy (skipping damaged ones), starting fresh | `npm run test:integration` | `tests/integration/` |
| End-to-end | The built desktop app (`out/`) with a disposable data folder: isolated persistent logins, one-click switching without reload, lazy loading, popups, new tabs and Ctrl+click tabs in the same session, sleeping, editing, moving and deleting accounts, tabs and address bar, downloads, uploads, find/zoom/shortcuts inside pages, crash recovery, adblock, permissions, export/import, window position after restarts, video full screen, audio indicator, clearing one account's data, page picture under menus, memory per account, Mark of the Web on downloads, tabs in their own windows (move without reload, simultaneous use, own navigation/shortcuts/questions, return on close, restore after restart, quit by closing the main window) | `npm run test:e2e` (builds first) | `tests/e2e/` |
| Security | Sandbox and isolation of every page, no Node.js or bridge in pages, no local files, the UI cannot be navigated or open windows and runs under its CSP, malformed IPC commands rejected, permissions denied unless allowed, dangerous protocols refused, the app itself contacts no servers (Chromium network log), popups cannot be disguised, camera and microphone are separate, screen capture refused (also legacy desktop capture), no electron-log IPC and no client certificates | part of `npm run test:e2e`; `npm run test:security` (also runs the security unit tests) | `tests/security/` |
| UI (mock mode) | The approved prototype behaviour in Microsoft Edge: welcome flow, switching, tabs, groups, settings, backup dialogs, themes, keyboard use (screenshot captures tagged `@capture` are excluded) | `npm run test:ui` | `tests/ui/` |
| Visual capture | Screenshots of the real app for review (synthetic workspace) | `npm run capture:desktop` | `tests/visual/` → `docs/screenshots/desktop-*.png` (git-ignored) |
| Mock-mode screens | Screenshots of the mock mode at several screen sizes and scalings (tests tagged `@capture`, own config `playwright.capture.config.ts`) | `npm run capture:screens` | `tests/ui/screens.capture.spec.ts` → `docs/screenshots/` (git-ignored) |
| Portable smoke test | The real ZIP extracted into a folder whose path has spaces and non-ASCII characters: licence and third-party notices present, data next to the app, nothing written into `app\`, second start hands over, clean exit (packaging also fails if mock-mode code reaches the desktop bundle) | `npm run package -- --smoke-test` | `scripts/smoke-portable.mjs` |
| Performance | Start-up, switching, sleeping, crash recovery and memory with 30 synthetic accounts | `npm run test:performance` | `scripts/benchmark.ts` → `docs/benchmarks/` |
| Portable updates | Actual hardened executable, on-demand GitHub-shaped local fixtures, verified download, readiness handoff, program replacement, automatic restart and preserved synthetic logins; corrupted download refused | part of `npm run test:e2e` | `tests/e2e/portable-update.spec.ts` |
| Windows updater safety | Real native PowerShell replacement/recovery with disposable files, unsafe archives, checksum failures, genuine file locks during rollback and transient/persistent locks of program files | `npm run test:integration` | `tests/integration/portable-updater.test.ts` |
| Release artifacts | Actual ZIP size/SHA-256, manifest and SHA256SUMS, with optional clean stable-source publication gate | `npm run release:verify` | `scripts/release-artifacts.mjs` |

Combined runs:

| Command | Runs |
|---|---|
| `npm run verify` | Formatting check, lint + architecture boundaries, type check, unit, integration, end-to-end (incl. security) and UI tests, with a summary. Must pass before every commit. |
| `npm run verify:release` | Early personal-data guard and PowerShell syntax, all checks above, portable package/manifest/checksums and smoke test |
| CI ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)) | The same steps plus package and smoke test on a GitHub-hosted Windows runner, for pushes to `main`/`develop` and pull requests |

The UI tests use the installed Microsoft Edge (Playwright channel `msedge`). Performance numbers
depend on the machine: compare runs on the same computer only.

## Running from WSL

Dependencies are Windows-native (Electron, Playwright browsers), so tests run with **Windows
Node.js 24+**. From WSL, use the wrapper — never run Linux `npm` in this folder:

```bash
scripts/win-npm.sh run verify
scripts/win-npm.sh run test:e2e
scripts/win-npm.sh run test:e2e -- tests/e2e/accounts-sessions.spec.ts   # one file (arguments go to Playwright)
```

## The local test site

[`tests/test-site/server.ts`](../../tests/test-site/server.ts) is a small deterministic web server on
`127.0.0.1` (random port), started once per Playwright worker. It is never packaged (an architecture
rule forbids `src` from importing `tests`). Run it on its own for manual checks with
`node tests/test-site/server.ts [port]` (default 8765).

Every account page shows which synthetic user is signed in **in the current account session**
through three independent mechanisms — a persistent cookie, localStorage and IndexedDB — so a test
can prove isolation and persistence with `ze.identity(page)`. Pages take an account marker from the
`acct` query parameter.

| Path | Used for |
|---|---|
| `/account`, `/login`, `/logout` | Sign in and out (sets or clears the `user` cookie) |
| `/links` | `target=_blank`, a plain link for Ctrl+click, `window.open` with and without window features, `mailto:` and a custom protocol |
| `/popup` | Sign-in popup that reports back to its opener |
| `/title?count=N` | Title "(N) Inbox" for unread counts |
| `/download`, `/upload` | Downloads and file uploads |
| `/notify` | Notification permission request |
| `/audio`, `/tone.wav` | A page playing audio |
| `/fullscreen` | An element that requests HTML full screen |
| `/ads`, `/filters.txt` | A script blocked by the test filter list (`ZE_ADBLOCK_LISTS`) |
| `/slow`, `/heavy`, `/unsaved` | Slow responses, a busy page with a live title, a form that warns before leaving |

## How end-to-end tests work

[`tests/e2e/fixtures.ts`](../../tests/e2e/fixtures.ts) provides the `ze` fixture (`ZeApp`):

- Each test launches the built app with Playwright's `_electron`, a new temporary data folder
  (`ZE_DATA_DIR`), `ZE_TEST=1` (keeps hidden pages running at full speed), a local filter list
  (`ZE_ADBLOCK_LISTS`) and a disposable downloads folder (`ZE_DOWNLOADS_DIR`). Test-only variables
  other than the data folder are ignored without `ZE_TEST=1`.
- Tests run one at a time (`workers: 1`); traces are kept for failed tests in `test-results/e2e/`.
- Helpers: `addAccount`, `selectAccount`, `page(marker)`, `signIn`, `identity`, `visibleUrls`
  (which page views are visible), `pressInPage`, `evaluateInView`, `restart`.

### Tips

- **Every `WebContentsView` and popup is a Playwright page.** `ze.webPages()` lists the test-site
  pages; `ze.page('acct=A')` waits for one. The app's own UI is `ze.ui`.
- **Shortcuts inside web pages:** Playwright's keyboard bypasses Electron's `before-input-event`,
  so app shortcuts would not see it. Use `ze.pressInPage(marker, keyCode, modifiers)`, which focuses
  the page, waits until it really has focus (a key sent earlier can be dropped) and sends native
  input with `webContents.sendInputEvent`. Keys in the app's UI can use `ze.ui.keyboard`.
- **After a renderer crash** Playwright's page handle no longer works; use
  `ze.evaluateInView(marker, script)`, which runs the script through the main process.
- **Native dialogs** (save/open file) are replaced inside the main process with
  `ze.app.evaluate(({ dialog }) => { dialog.showSaveDialog = … })`. The settings-recovery question
  appears before any window exists, so tests answer it up front with
  `ze.launch({ ZE_TEST_RECOVERY: 'restore' | 'fresh' | 'quit' })`.
- **Extra Chromium switches:** `ze.launch(env, args)`, for example `--log-net-log=<file>` to record
  every network connection (used by the privacy test).
- **Visibility:** `ze.visibleUrls()` returns the URLs of visible page views — exactly one while a
  page is shown, none while a menu or dialog covers the page area.
- Prefer roles and labels for locators; `data-testid` attributes exist where roles are ambiguous.

## Portable release verification

Portable-update tests launch the hardened executable **directly**, not through Playwright's
Electron main-process inspector. Renderer-only CDP is explicitly enabled on a temporary loopback
port in disposable test copies; production fuses and normal launch defaults remain unchanged.
The candidate is generated by electron-builder with synthetic version metadata, never published.
`@electron/fuses` 2.1.3 verifies the production fuse configuration; no test weakens the release binary.

Native-notification routing tests exercise the real main-process native objects' handlers while
substituting Windows banner delivery (which Focus Assist/CI can suppress). A hardened portable
test separately checks its preload and notification route reaches the correct main process.

## Visual capture

`npm run capture:desktop` builds the app, seeds a synthetic workspace (15 accounts in three groups,
one of them on the local test site) in a git-ignored folder under `.local/`, and writes
`docs/screenshots/desktop-*.png` (main window at three sizes, light theme, narrow sidebar, menus,
prompts, settings pages). Using a folder inside the repository keeps personal paths out of the
screenshots. The folder is git-ignored: the images are for local review only and are never
committed or published (owner decision 2026-12-20).

## Portable smoke test

`npm run package -- --smoke-test` builds the ZIP and runs
[`scripts/smoke-portable.mjs`](../../scripts/smoke-portable.mjs) **without any test settings**:

1. extracts the ZIP into a temporary folder named `Prüf Ördner Café` (spaces and non-ASCII characters);
2. checks the package contains the app, `Start.bat` and `Update.bat`, and no `data` folder;
3. starts `app\ZE Browser.exe` and waits for the `ui-ready` log line;
4. checks `data\application.db` and `data\browser` were created next to `app\` and nothing was
   written into `app\`;
5. starts a second instance, which must hand over and exit;
6. closes the window and checks the log ends with `ZE Browser closed`.

## Writing a test

1. Pick the lowest suite that can prove the behaviour (unit for rules, integration for files and
   SQL, end-to-end for anything involving Chromium or Electron).
2. Add a page or route to the test site if a website behaviour is needed — keep it synthetic.
3. Assert what the user would observe (rows, visible pages, files on disk), not internal calls.
4. Run the suite, then `npm run verify` before committing.
