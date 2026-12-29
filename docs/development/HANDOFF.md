# Development handoff

Concise state for the next agent or developer. Update at every meaningful checkpoint.
Last update: 2026-12-29, v1.9.0 (find accounts that are not signed in).

## Where things are

- Branches: `main` (released source) and `develop` (work in progress; merged into `main` through
  pull requests with passing CI). Tags `vX.Y.Z` mark published releases.
- Run everything with **Windows Node.js 24+** (from WSL: `scripts/win-npm.sh run <script>`).
- `npm run verify` = formatting, lint + architecture boundaries, type check, unit, integration,
  end-to-end (desktop app, incl. security) and UI tests. `npm run verify:release` adds the portable
  package, licence/notices checks and real portable-update tests. CI runs the same on
  `windows-latest` for every push and pull request.
- Product state per issue: GitHub Project "ZE Browser" (project 3 of `sidexhustle`). Specs of current behaviour:
  `openspec/specs/`; verified changes are archived under `openspec/changes/archive/`.
- Owner-facing information: the wiki page **ZE Browser** (see AGENTS.md § 14). Keep it in sync.

## Current phase

**v1.9.0 (current)** — *Find accounts that are not signed in* (#114; OpenSpec `add-sign-in-check`).
Rules `src/core/domain/sign-in.ts`, queue `src/modules/sign-in/`, pages
`src/infrastructure/browser/sign-in-prober.ts` (open page of an awake account, else a hidden window).
Pitfalls: `executeJavaScriptInIsolatedWorld` waits until the main frame finished loading;
`collectSignals` is sent to the page as source code and must not use anything from its file;
`SignInCheck.forget` must run before account data is deleted. Verified with synthetic websites only —
if the owner reports a website judged wrongly, add its kind of page to `tests/test-site` (without
naming it) and extend the general rules. 30 synthetic accounts: 35 s, about +70 MB while checking.

**v1.8.0** — *Organising bookmarks and tabs* (#109–#112; OpenSpec
`organise-bookmarks-and-tabs`). Bookmarks: `groupId` on items directly on the bar (schema 4,
`group_id` → `groups` ON DELETE SET NULL; migration `0003` was hand-corrected because drizzle-kit
dropped the ON DELETE clause of the added column; fixture `schema-v4.sql`); `groupOf`, `barItems`,
`findInGroup`, `moveNodes`, `removeNodes` in `src/core/domain/bookmarks.ts`; bars and the star filter
by the account's group; the workspace is saved before a group is assigned (FK). Imports (files and
backups) → new folder "Imported" without a group. Settings › Bookmarks: selection, native drag and
drop (`bookmarks:moveMany`), `bookmarks:deleteMany`, `bookmarks:setGroup`, filter and labels.
`bookmarks:openAll`, `tab:closeSide`. Owner declined: tab groups, duplicating an account with its
login, confirmation before Open all.

**v1.7.0** — *Images from links and fuller backups* (#107, #102, #105; OpenSpec
`add-icon-links-and-fuller-backups`). `image:download` → `ImageDownloader` (own cookieless session,
every request/redirect checked in `onBeforeRequest` incl. DNS, 5 MB / 15 s / 5 redirects, content
recognised by signature, ≤ 4096 px — `src/core/domain/images.ts`); the UI fits images with a canvas
and keeps nothing until Save. Backups (format still 2) add `bookmarks`, `tabs`, `permissions`;
import checks the placed bookmarks first, makes a database copy (`AutomaticCopies.copyNow`), restores
tabs only for accounts new here, adds missing permission answers (option in the preview) and adds
bookmarks like Chrome. Bookmarks without icon get the page's favicon (`useBookmarkPageIcons`,
`bookmarks:pageIcon`); `ViewEngine` clears favicons on cross-origin navigation. Test pitfall: calling
`state:get` from a test marks the state as delivered to the UI — assert on the UI instead. Remaining
risk: DNS rebinding between the address check and the download (documented in SECURITY).

**v1.6.0** — *Bookmarks* shared by all accounts (#99 → #100 bar, #101 Chrome/Edge files;
OpenSpec `add-bookmarks`). Data: table `bookmarks` (schema 3, fixture `schema-v3.sql`),
`BookmarkStore` (write-through, one transaction per change, memory after commit, triggers automatic
copies). Rules: `src/core/domain/bookmarks.ts` (limits: 10,000 nodes, 32 levels, PNG icons ≤ 4 KB /
64 px / 2 MB total), files: `bookmark-html.ts` (Chrome's export layout; tolerant single-pass
reader that must stay linear on any input, since it runs in the main process; Chrome's three
placement rules verified against Chromium 159 `profile_writer.cc`; ZE keeps empty folders and
escapes `&` in `HREF`, which Chrome decodes). `bookmarks:open` sends only the id; the main process
picks the tab (tab windows: their own). Ctrl+D/Ctrl+Shift+B/Ctrl+Shift+O are main-window only.
Not done (ideas #102–#105): bookmarks in configuration backups, drag and drop, direct import from
installed browsers, icons for bookmarks without one. A real Chrome/Edge import of a ZE export was
not automated (headless Edge skips `--import-from-file`); the format is checked against Chromium's
source in unit tests.

**v1.5.0** — *Duplicate account* (#96, OpenSpec `add-account-duplicate`): right-click an
account → *Duplicate account*. Rules in `src/core/domain/account-copy.ts` (name "… (copy N)" within
`ACCOUNT_NAME_MAX` = 60, the next colour its group does not use, placed directly below the
original); `WorkspaceService.duplicateAccount` shares `openNewAccount` with `addAccount`; the
`account:duplicate` handler saves the workspace, then `PermissionStore.copyAccount` copies the
remembered answers (allowed and blocked — owner decision). Login session, saved passwords and tabs
are never copied. Also in 1.5.0: fewer websites recognized by name (#97). Owner decisions of
2026-12-20: no images or screenshots in the repository, wiki or releases (`docs/screenshots/` is
git-ignored), and the websites the owner uses are never named in code, tests, docs, issues or releases.

**v1.4.1** — the project moved to a fresh repository, `sidexhustle/ZEBrowser` (#89):
new history starting at 1.4.1, issues #1–#88 imported as closed records in their original numbers
(see AGENTS.md § 2), update source `RELEASE_REPOSITORY` = `sidexhustle/ZEBrowser`. Websites recognized by name are Instagram, LinkedIn, eBay and X (shortened again after 1.4.1);
accounts saved with a site id that is no longer known are re-identified from their address when
loaded (`currentSiteId`). Demo and test data are neutral and in English. Installations older than
1.4.1 look for updates in the previous location: they update once by hand (ZIP onto `Update.bat`).
Project board recreated as project 3 (same fields, options, views and item values as before;
issues #1–#89 that were tracked) and wiki page *ZE Browser* published for 1.4.1.

**v1.4.0** — tabs in their own windows (#86, OpenSpec `add-tab-windows`, decision 0015):
right-click a tab → *Move to new window*; the page moves without reloading, the tab window has its
own toolbar (account, navigation, address, find, zoom, saved passwords, Move back) and questions;
closing it returns the page; open tab windows reopen after a restart (`meta` `tabWindows`).
Engine: `ViewEngine` hosts (main window + tab windows); commands about the shown page act on the
sender's window; tab windows may only send `TAB_WINDOW_COMMANDS` and get a state limited to their
tab; one quit coordinator in `main.ts` (closing the main window quits the app).
Known gaps (not requested): download notices and the downloads list stay in the main window; the
cookie flush does not run at Windows session end (pre-existing — only the synchronous saves do).

**v1.3.0** places `ZE Browser.ico` next to Start.bat and adds *Create desktop shortcut* (#84).
Follow-up when the owner runs ≥ 1.3.0: the ZIP may also carry `ZE Browser.ico` at its top level
(add it in `scripts/package.mjs`); older updaters (1.0–1.2) would refuse such a ZIP.
Open owner question: an installer instead of the portable folder (asked 2026-12-20, not decided).

**v1.2.0** adds Show/Copy for saved passwords (#81, OpenSpec `show-saved-passwords`).

**v1.1.0 — Stable personal release.** Saved passwords per account and an export that
brings everything (owner request #77–#79, decision 0014, OpenSpec `add-saved-passwords`).

**v1.0.1 — Stable personal release.** On 2026-12-19 the owner merged draft PR #69 and delegated
completion: finish all backlog items, publish a release, close every issue, keep repository
Markdown for agents and the wiki page for the owner. Decisions taken under that delegation are in
PRODUCT.md (licence MIT, honest user agent, idea #46 included, #67 withdrawn for security). All milestones v0.1–v1.0 are
complete; the GitHub Project has no open items.

Added in the completion round: clear one account's website data (#50), still page picture under
menus/dialogs (#65), mock mode removed from the desktop bundle (#66), memory per account (#46),
pre-release security review and fixes (#51; the screen sharing picker #67 was withdrawn because
Electron 45 lets legacy desktop capture bypass it), build-tool advisories
reduced (#68), MIT licence and generated third-party notices (#3), long-term engineering principles
(AGENTS.md § 13) and the extension guide (docs/development/EXTENDING.md).

**v1.0.1** fixes the in-app update: GitHub serves release downloads through a 302 redirect to
`release-assets.githubusercontent.com`, and Electron's `net.fetch(…, { redirect: 'manual' })`
rejects redirects ("Redirect was cancelled"), so 1.0.0 could not check or download. Updates now
run in a filtered in-memory session (OpenSpec `fix-update-download-redirects`). The local release
server redirects like GitHub; `npm run release:check-live` proves each publication against the
real GitHub.

State after the delegation (2026-12-19): releases v1.0.1 (latest) and v1.0.0 (marked superseded) are
published; all 69 issues are closed (#67 as not planned, #74 = the updater fix) with project Status
Released/Cancelled; milestones v0.1–v1.0 are closed; the wiki page *ZE Browser* describes 1.0.1.

## How to continue

- New owner requests arrive as GitHub Issues (often only a title): triage them (AGENTS.md § 5).
- Next version: set `package.json` to `1.10.0-dev` on `develop` when the first change lands, add
  entries under `[Unreleased]` in CHANGELOG, and release it with the **Release checklist** in
  docs/releases/README.md (every change the owner notices is released once merged).
- Keep `docs/security/dependencies.md` current when dependencies change; repeat a security review
  after larger changes to IPC, permissions, windows or updates.

## Environment notes

- Windows `tar.exe` cannot handle non-ASCII paths; the smoke test extracts to an ASCII folder and renames.
- Playwright keyboard events bypass `before-input-event`: use `ze.pressInPage` (waits for focus).
- Intermittent, seen once (2026-12-20, local `verify:release`): `addAccountViaUi` created an account whose
  address had lost its last character (`/signin?acct=` instead of `…acct=A`); 20 repeats passed. If it
  recurs, make the helper fill until both fields hold the full text, like `signInToTestSite`.
- Intermittent, seen once (2026-12-29, local `verify:release`): two tests in `bookmarks.spec.ts` hovered a folder
  in a bookmarks menu and its submenu did not open; 20 repeats on the branch and 20 on `main` passed. Cause
  not found (possibly the real mouse over the test window): leave the mouse alone during local runs.
- Tab windows in tests: `ze.moveTabToWindow()`, `ze.tabWindow()` (its interface as a Playwright
  page), `ze.viewWindows()`. A closing window's web contents may already be destroyed while
  `BrowserWindow.isDestroyed()` is still false — guard both in `app.evaluate` helpers.
- Tab windows close through the `window:close` command (Ctrl+W), never with `window.close()` in
  their interface: that closes the window **without** a `close` event (only `closed`), after Windows
  has already destroyed its popups.
- Native dialogs: replace `dialog.*` via `ze.app.evaluate`; settings recovery uses `ZE_TEST_RECOVERY`.
- Hosted runners can pass a PowerShell 7 module path to Windows PowerShell 5.1. Portable update
  hashing and WMI queries must not depend on `Get-FileHash` or `Get-CimInstance` being available.
- Windows may launch through an 8.3 directory alias while the data folder has its long name.
  Keep alias-aware identity and process matching, the live-app preflight regression, and rejection
  of junction/symlink launches; do not replace these with text-only or unrestricted realpath checks.
- The packaged app refuses remote debugging unless `ZE_TEST=1`; the hardened portable tests set it.
- `tests/fixtures/portable-process.ps1 -Close` waits until the copy's window exists, closes it and
  waits until every process of that copy has exited (fails loudly otherwise): an app restarted by
  the updater may not show its window yet, and a second start would then lose the single-instance
  lock (main CI flake of 2026-12-20).
- After publishing a release run `npm run release:check-live` (real GitHub; not part of `verify`).
- Intermittent, seen once (2026-12-19, local full run): right after the first account was added, its
  page had no viewport (`element is outside of the viewport`); 12 isolated repeats and the next full
  run passed. Failed E2E tests now write `windows.json` (window/view visibility and bounds) and
  `main.log` to their `test-results` folder (CI uploads it) — read them before changing layout code.
- Update tests derive the app version and a newer candidate from `package.json`
  (`tests/e2e/versions.ts`); no test hard-codes the current version.
- OpenSpec from WSL: `OPENSPEC_TELEMETRY=0 npx -y @fission-ai/openspec@2.4.1 <command>`.
- The GitHub wiki is `https://github.com/sidexhustle/ZEBrowser.wiki.git` (branch `master`).
