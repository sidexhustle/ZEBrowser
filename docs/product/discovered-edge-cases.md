# Discovered edge cases

Browser and product edge cases found while building ZE Browser, and how each is handled.

**Status:** *Handled* — implemented (with automated evidence unless noted); *Partly* — implemented
with known gaps or without automated evidence; *Open* — not handled yet.

## Web pages and links

| Edge case | How ZE Browser handles it | Status | Evidence / issue |
|---|---|---|---|
| "Sign in with …" popups need `window.opener` | Requests with window features open as real popup windows (children of the main window) in the account's own session; the opener relationship and `postMessage` work. The account does not sleep automatically while a popup is open. | Handled | e2e `accounts-sessions.spec.ts`; [#33] |
| `target=_blank` implies `noopener` | Browsers open such links without an opener. The link still becomes a tab of the same account: the engine adopts the page Chromium created when there is one, otherwise it creates the page in the account's session and loads the address. | Handled | e2e; [#28] |
| `window.open` without window features | Becomes a tab of the same account; the adopted page keeps opener, POST data and window name. | Handled | e2e; [#28] |
| Ctrl+click or middle-click on a link | Chromium reports a "background tab"; it opens as a tab of the same account without switching to it. | Handled | e2e `workspace-ui.spec.ts`; [#28] |
| A page closes itself (`window.close()`) | The tab is removed like a normal close and can be reopened with Ctrl+Shift+T. | Handled (no automated test) | `view-engine.ts` |
| A web page crashes | The tab shows a recovery screen with *Reload page*; other tabs and accounts keep working. If the app's own UI crashes, the window reloads. | Handled | e2e `browser-features.spec.ts`; [#44] |
| Invalid addresses in the address bar | Text that is not a web address shows an "Invalid address" state and loads nothing; such tabs are not saved. `file:` and other non-web schemes are refused. | Handled | e2e and security tests |
| Load errors | Offline, unknown host, no response and invalid certificates are explained in plain language. | Handled | e2e (unreachable address) |
| Links to other applications (`mailto:`, `tel:`, app links) | A confirmation bar asks every time; the answer is never remembered. | Handled | security test; [#29] |
| External protocol abuse ("Follina", `ms-msdt:`) | Dangerous or internal protocols (`ms-msdt:`, `search-ms:`, `search:`, `ms-officecmd:`, `ms-appinstaller:`, `ms-cxh:`, `shell:`, `file:`, `javascript:`, `vbscript:`, `data:`, `blob:` and others) are refused without asking and never handed to Windows. | Handled | security test; [#29] |
| Unread counts only exist for sites that show them in the title | Counts are read from titles starting with "(3)" or "[3]"; websites that use only icon badges, or nothing, show no count. | Partly | unit tests; [#37] |
| Website icons could leak between accounts | Icons are fetched through the account's own session (http/https only, at most 64 KB, 8-second timeout) and handed to the UI as `data:` URLs, which its content policy allows. | Handled | `favicons.ts`; [#18] |
| Permission questions from background accounts | Shown when that account is active; questions of pages that close or sleep are answered "deny" automatically. | Handled | `permissions.ts`, `PromptBar.tsx` |
| Desktop notifications of an unregistered portable app | Optional Windows shortcut setup in Settings; account-labelled notifications route clicks to the account/tab, including wake. Windows settings can still suppress banners. | Handled with OS limits | native E2E, hardened portable test; [#37] |
| A website was allowed to notify, then the account is set to *Badge only* / *Off* or the app-wide switch is turned off | The permission check denies notifications from then on (the website sees `denied`); it is not asked again while pop-ups are off. | Handled | e2e; [#37] |
| HTML full-screen video | The page fills the window and returns to normal on exit. | Handled | e2e `workspace-ui.spec.ts`; [#39] |
| Screen-sharing requests | Refused: Electron 45 cannot restrict legacy desktop capture, so a picker could be bypassed. | Not planned | [#67] |
| Websites that refuse embedded browsers (e.g. Google sign-in) | The default Electron user agent is kept; no identity masking. | Open (owner decision) | [#64], [decision 0008](../decisions/0008-default-user-agent.md) |

## Accounts, sessions and data

| Edge case | How ZE Browser handles it | Status | Evidence / issue |
|---|---|---|---|
| Windows keeps an opened session's files locked | Deleting an account clears its storage, cache and authentication cache at once, records the folder in `pending_profile_deletions`, and removes it at the next start before any session opens (immediately if the session was not used in this run). Account ids are never reused. | Handled | e2e `accounts-sessions.spec.ts`; [#13] |
| Deleting the active account | The next account in sidebar order (or the previous one) becomes active. | Handled | unit and e2e; [#13] |
| Deleting a group that contains accounts | The user chooses: move the accounts to another group, or delete them with their login data. | Handled | unit; [#16] |
| An import removes accounts | The preview names the accounts that will be removed with their logins; confirmation is required; a safety copy is saved first; accounts with the same id stay signed in. | Handled | e2e `browser-features.spec.ts`; [#54] |
| Import files from a newer version, another program, too large or with unsafe ids | Refused with an explanation; nothing changes. | Handled | unit; [#54], [#55] |
| Automatic sleeping during calls, audio, downloads or sign-in | Skipped while a page plays audio, a page was allowed camera or microphone (until it navigates or closes), a download runs, or a popup is open. *Sleep now* is the user's explicit choice and is not blocked. The active account never sleeps. | Handled | unit; [#43] |
| Two accounts of the same website signed in at once | Separate sessions; signing out of one leaves the other signed in. | Handled | e2e |
| Database written by a newer version | Never modified; the app explains and exits. | Handled | integration; [#10] |
| A migration fails | Rolled back; the database keeps its previous version; a copy from before the upgrade is in `data\backups`. | Handled | integration; [#10] |
| Damaged database file | Detected by SQLite (open error or `quick_check`); the newest copy that fully loads is offered (*Restore this copy* / *Start with empty settings* / *Quit*); the damaged file and its journal are kept in `data\backups\damaged`. | Handled | integration, e2e; [#56] |
| Settings file deleted or emptied while copies exist | Treated like damage: the user is asked instead of silently starting empty. | Handled | integration; [#56] |
| Restoring an older copy that lists login data still to be removed | The list is cleared in the restored copy, and removal never runs for accounts that exist. | Handled | integration; [#56] |
| A database handle stays open after a failed start (Windows locks the file) | Every failed open closes its handle, so recovery can move the file. | Handled | integration (found by the recovery tests) |
| Power loss or crash during a save | The whole workspace is saved in one SQLite transaction (`synchronous = FULL`); exports, safety copies and the filter cache are written to a temporary file and then renamed; when Windows shuts down or signs out, the workspace is saved synchronously. | Handled (atomic save tested; power loss not simulated) | integration; [#60] |
| A tab showing "Invalid address" is closed and reopened | It reopens the last real web page of that tab. | Handled | unit |
| Account ids become folder names | Ids are limited to lowercase letters, digits and dashes; login-data deletion refuses any other id. | Handled | unit (backup ids), `profile-cleaner.ts` |
| Saving accounts again must keep remembered permissions | Rows are updated in place instead of deleted and re-created. | Handled | integration |

## Start-up and portability

| Edge case | How ZE Browser handles it | Status | Evidence / issue |
|---|---|---|---|
| Data folder not writable | A write test runs before Chromium starts; the app explains where to move the folder and exits. | Handled (no automated test) | `data-paths.ts` |
| Paths with spaces and non-ASCII characters | Supported; the smoke test runs the real ZIP in a folder named "Prüf Ördner Café". | Handled | portable smoke test |
| Two copies of the portable app | The single-instance lock lives in the data folder, so copies in different folders run independently. | Handled (by design) | [decision 0005](../decisions/0005-portable-data-layout.md) |
| Second start of the same copy | Brings the running window to the front; the second process exits. | Handled | portable smoke test; [#59] |
| First launch with no group | Welcome screen; the first account creates a default group "Accounts". | Handled | unit and UI tests; [#11] |
| Many accounts at start-up | Only the start-up account loads; restored tabs load when first shown. | Handled | unit and e2e; [#41] |
| Saved window position on a monitor that is gone | If the saved bounds are not sufficiently visible on any connected screen, the window opens centred at a default size. | Handled (no automated test) | `main-window.ts`; [#21] |
| The window grows a little on every restart at fractional display scaling (e.g. 110 %) | Windows rounds window sizes, so restoring the saved size naively made the window creep by a few pixels per restart. The size is now requested with the small adjustment that lands closest to the saved size. | Handled | e2e `workspace-ui.spec.ts` (two restarts); [#21] |
| Update while ZE Browser is running | Manual ZIP update refuses running processes; in-app update waits for a validated independent worker and graceful close. Program-only replacement has lock/journal and recoverable rollback. | Handled | native integration, real portable E2E; [#61] |
| Windows detached PowerShell exits without executing | A non-detached bootstrap uses Windows Start-Process to create the independent worker; the app waits for the worker's prepared journal before quitting. | Handled | real portable E2E |
| Brackets and non-ASCII portable paths break shell restart | Literal ProcessStartInfo paths restart the updated GUI executable without wildcard/provider resolution. | Handled | real portable E2E |
| A wrapper file remains locked during rollback | Previous app files are restored; metadata restoration and the journal resume after the lock is released. Personal data is untouched. | Handled | native integration |
| Data folder moved to another PC or Windows user | Accounts and settings are kept; login cookies encrypted for the original Windows user cannot be read, so most websites ask to sign in again. | Handled (by design) | [decision 0005](../decisions/0005-portable-data-layout.md) |
| Going back to an older version after an upgrade | The older version refuses the newer data instead of damaging it. | Handled | integration (newer database) |

## Interface and input

| Edge case | How ZE Browser handles it | Status | Evidence / issue |
|---|---|---|---|
| Menus and dialogs would be hidden behind native page views | The page is hidden while a menu, dialog or the settings page is open (the area is blank). | Handled | [decision 0007](../decisions/0007-native-views-above-ui.md); screenshot `desktop-account-menu.png`; improvement [#65] |
| Tooltips would be hidden behind the page | Native Windows tooltips in the desktop app. | Handled | [decision 0007](../decisions/0007-native-views-above-ui.md) |
| Keyboard shortcuts while a web page has focus | Keys are caught before the page sees them and mapped to the same actions as in the UI. Ctrl+K (find account) is left to websites, which often use it. | Handled | e2e; [#53] |
| Caption buttons in a frameless window | Windows draws them in the 36 px tab-strip row (`titleBarOverlay`); the UI reserves their width with `env(titlebar-area-width)`; their colours follow the theme. | Handled | [#23] |
| Windows display scaling (125 %, 150 %) | The UI was reviewed at these scalings in mock mode; page bounds are device-independent pixels, which match the UI's CSS pixels because the UI is never zoomed. Not automatically tested in the desktop app at non-100 % scaling. | Partly | `tests/ui/viewports.ts` |
| Accounts of the same website look alike | Name always visible; avatar initials unique within a group; account colour; website badge; a short distinguishing suffix stays visible when a name is truncated. | Handled | [#14], [#15] |
| Zoom after a restart | Chromium remembers each account's website zoom independently; no competing app store or schema migration. Profile zoom is not in configuration-only backups. | Handled | native E2E; [#32] |
| Download names that exist or contain unsafe characters | Unique names (`report (1).pdf`), invalid characters replaced, folder parts removed. | Handled | unit and e2e; [#34] |

## Testing

| Edge case | How ZE Browser handles it | Status | Evidence / issue |
|---|---|---|---|
| Playwright's keyboard bypasses Electron's `before-input-event` | Tests press keys inside pages with `webContents.sendInputEvent` (`ze.pressInPage`). | Handled | `tests/e2e/fixtures.ts` |
| Playwright page handles stop working after a renderer crash | Tests run scripts through the main process (`ze.evaluateInView`). | Handled | `tests/e2e/fixtures.ts` |
| Hidden pages and windows are throttled by Chromium | `ZE_TEST=1` disables background throttling so hidden views keep running during tests. | Handled | `src/bootstrap/main.ts` |

[#10]: https://github.com/sidexhustle/ZEBrowser/issues/10
[#11]: https://github.com/sidexhustle/ZEBrowser/issues/11
[#13]: https://github.com/sidexhustle/ZEBrowser/issues/13
[#14]: https://github.com/sidexhustle/ZEBrowser/issues/14
[#15]: https://github.com/sidexhustle/ZEBrowser/issues/15
[#16]: https://github.com/sidexhustle/ZEBrowser/issues/16
[#18]: https://github.com/sidexhustle/ZEBrowser/issues/18
[#21]: https://github.com/sidexhustle/ZEBrowser/issues/21
[#23]: https://github.com/sidexhustle/ZEBrowser/issues/23
[#28]: https://github.com/sidexhustle/ZEBrowser/issues/28
[#29]: https://github.com/sidexhustle/ZEBrowser/issues/29
[#32]: https://github.com/sidexhustle/ZEBrowser/issues/32
[#33]: https://github.com/sidexhustle/ZEBrowser/issues/33
[#34]: https://github.com/sidexhustle/ZEBrowser/issues/34
[#37]: https://github.com/sidexhustle/ZEBrowser/issues/37
[#39]: https://github.com/sidexhustle/ZEBrowser/issues/39
[#41]: https://github.com/sidexhustle/ZEBrowser/issues/41
[#43]: https://github.com/sidexhustle/ZEBrowser/issues/43
[#44]: https://github.com/sidexhustle/ZEBrowser/issues/44
[#53]: https://github.com/sidexhustle/ZEBrowser/issues/53
[#54]: https://github.com/sidexhustle/ZEBrowser/issues/54
[#55]: https://github.com/sidexhustle/ZEBrowser/issues/55
[#56]: https://github.com/sidexhustle/ZEBrowser/issues/56
[#59]: https://github.com/sidexhustle/ZEBrowser/issues/59
[#60]: https://github.com/sidexhustle/ZEBrowser/issues/60
[#64]: https://github.com/sidexhustle/ZEBrowser/issues/64
[#65]: https://github.com/sidexhustle/ZEBrowser/issues/65
[#67]: https://github.com/sidexhustle/ZEBrowser/issues/67
