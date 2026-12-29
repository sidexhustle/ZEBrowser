# Security

ZE Browser keeps many website accounts signed in at once, so its data folder is as sensitive as a
browser profile. This document describes how the app protects it, what it deliberately does not
do, and how to report a vulnerability. Architecture: [ARCHITECTURE.md](ARCHITECTURE.md).

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

1. Report privately through GitHub: the repository's **Security** tab → **Report a vulnerability**
   (<https://github.com/sidexhustle/ZEBrowser/security/advisories/new>).
2. If that option is not available, open a short public issue asking for a private contact —
   without any details of the problem.

Please include the version or commit, steps to reproduce (with made-up accounts only), the
impact, and whether the problem is already public. Never send real cookies, passwords or account
data. ZE Browser is a personal open-source project without a bug bounty; reports are handled as
quickly as possible, and fixes and advisories are coordinated with the reporter.

**Supported versions:** only the latest release on
[GitHub Releases](https://github.com/sidexhustle/ZEBrowser/releases) receives security fixes. Fixes
are developed on `develop` and published as a new version.

## Principles

1. **Websites are untrusted.** Every page and popup runs in Chromium's sandbox with context
   isolation and without Node.js. A restricted notification-only preload never exposes the
   privileged UI bridge, files, account choices or arbitrary IPC.
2. **Deny by default.** Permissions, devices, navigation outside the web and new windows of the
   app's own UI are refused unless explicitly allowed; screen capture is always refused.
3. **One narrow, validated door** between the UI and the main process.
4. **Everything stays on this computer.** No cloud, no account, no telemetry.
5. **Verified, not assumed.** Security behaviour is tested in the running app (`tests/security`).

## What the app protects

| Area | Protection | Code | Verified by |
|---|---|---|---|
| Account isolation | Each account has its own persistent Chromium session (`persist:<accountId>`); cookies, storage, cache and service workers are never shared. Popups and new tabs stay in the opener's account. | `src/infrastructure/browser/account-sessions.ts`, `view-engine.ts` | End-to-end tests |
| Web pages and popups | `sandbox`, `contextIsolation`, no Node.js (also in frames and workers), `webSecurity` on, no insecure content on secure pages, no `<webview>`, `safeDialogs`; notification-only main-frame preload. Developer tools are off in packaged builds. | `view-engine.ts`, `notifications.ts` | `tests/security` and portable tests |
| App interface | Served from the private origin `app://ui` (only files of the built UI); strict Content-Security-Policy as header and meta tag (scripts only from the app, no inline scripts, no frames, plugins or form submissions); the UI cannot navigate away or open windows; its preload script exposes only the typed `window.ze` bridge. | `src/bootstrap/app-protocol.ts`, `main-window.ts`, `vite.shared.ts` | `tests/security` |
| UI ↔ main process messages | One channel. The sender must be the top frame of the app's own interface on the app origin — the main window's, or an open tab window's (identified by its registered web contents, never by its address). A tab window may only send `TAB_WINDOW_COMMANDS` naming its own tab and its own questions (no account, settings, backup or password-reveal commands) and receives only its own tab's state. Every payload is validated against a zod schema; unknown commands are rejected; internal errors are logged, not returned. | `src/infrastructure/ipc/command-server.ts`, `src/core/ipc/contract.ts` | `tests/security` |
| Navigation | Pages may navigate only to `http:`/`https:` addresses; `file:` and other schemes are refused; the address bar accepts only web addresses; `<webview>` attachment is blocked everywhere. | `view-engine.ts`, `src/core/domain/navigation.ts` | `tests/security` |
| Website permissions | Asked per account and website: notifications, camera, microphone (separately — allowing one never allows the other), location, reading the clipboard — optionally remembered and revocable in Settings › Website permissions; *Duplicate account* gives the copy the original's remembered answers (owner decision 2026-12-20; the copy never gets its login or saved passwords). Screen, window and tab capture is refused (`getDisplayMedia` and legacy desktop capture). Granted without asking: full screen, writing to the clipboard, pointer lock, encrypted-media playback. Everything else is denied, including device access (USB, HID, serial, Bluetooth) and requests from non-web origins. Client certificates are never sent. The app's own UI may only write to the clipboard. | `src/infrastructure/browser/permissions.ts`, `src/bootstrap/main.ts` | `tests/security`, end-to-end tests |
| Popup windows | Built by the app from a fixed option set: always framed and closable, never full screen, kiosk, modal, transparent or always on top; size and position kept on screen; the website's host first in the title. | `view-engine.ts`, `src/core/domain/popup-bounds.ts` | `tests/security`, unit tests |
| Links to other applications | `mailto:`, `tel:`, app links: confirmed every time, never remembered. Protocols abused to run code or internal to the app (`ms-msdt:`, `search-ms:`, `ms-officecmd:`, `ms-appinstaller:`, `shell:`, `file:`, `javascript:` and others) are never handed to Windows. | `permissions.ts` | `tests/security` |
| Downloads | Saved to the Windows Downloads folder under a cleaned, unique name (folder parts and invalid characters removed; existing files never overwritten), with the Windows Mark of the Web. Files are opened only when you click *Open*. | `src/infrastructure/browser/downloads.ts`, `file-names.ts` | Unit and end-to-end tests |
| Imports | Configuration files are size-limited (64 MB) and validated (format, version, ids used as folder names, addresses, pictures, bookmarks with the bookmark rules, tab addresses without user names or passwords, permission answers only for known permissions and exact `https://` origins) before a preview is shown; session data in a file is ignored. Restored permission answers are listed in the preview and can be left out; answers given on this computer are kept. A database copy is made before an import. | `src/core/domain/backup.ts`, `src/infrastructure/backup/backup-service.ts` | Unit, integration and end-to-end tests |
| Images from links | Downloaded only when the user pastes a link and chooses *Use* (account picture, bookmark icon), in a separate session without cookies or website data. Every request — also each redirect — is checked before it is sent: `http(s)` only, no user name or password, no `localhost`/`.local` names and no private, loopback, link-local or multicast addresses, also after resolving the host name (remaining risk: DNS rebinding between that check and the connection; the request carries no login). At most 5 redirects, 15 s and 5 MB; only PNG, JPEG, GIF, WebP or ICO recognised by their content, at most 4096×4096 pixels read from the header before anything decodes them; SVG is refused. Nothing is stored until the form is saved. | `src/core/domain/images.ts`, `src/infrastructure/images/image-downloader.ts` | Unit, end-to-end and security tests |
| Sign-in check | Only when the user clicks *Show accounts not signed in*: each account's own website is read in its open page, or loaded in a hidden sandboxed window of the account's session that is destroyed afterwards. The app reads whether the page asks to sign in from an isolated JavaScript world; it types, clicks and sends nothing. Hidden pages are refused every permission, notification, download, popup, dialog, passkey request and app link without asking. Results stay in memory. | `src/core/domain/sign-in.ts`, `sign-in-prober.ts`, `permissions.ts`, `downloads.ts` | End-to-end tests, `tests/security` (commands) |
| Bookmarks | Shared by all accounts. Bookmark files (Chrome/Edge HTML) are read as text by a small tokenizer — no HTML engine; nothing in a file runs or is loaded. Kept only: absolute `http:`/`https:` addresses the app can open, without user name or password, up to 2,048 characters; names on one line, up to 300 characters; icons only as PNG data up to 4 KB and 64×64 pixels (size read from the PNG header), 2 MB of icons in total. Files over 50 MB, deeper than 32 folder levels or bringing more than 10,000 bookmarks and folders are refused and change nothing. A bookmark opens through `bookmarks:open` with its id only: the main process reads the address and chooses the tab (a tab window: its own tab). Tab windows cannot change, import or export bookmarks. The app fetches no icons for bookmarks by itself: icons come from the tab's website icon (fetched through that account's session, cleared when the tab moves to another website), from files, or from an image link the user pastes (see *Images from links*). | `src/core/domain/bookmarks.ts`, `src/core/domain/bookmark-html.ts`, `src/infrastructure/bookmarks/`, `src/bootstrap/main.ts` | Unit (hostile and oversized files), `tests/security` |
| Electron binary | Fuses: run-as-Node off, `NODE_OPTIONS` ignored, `--inspect` arguments ignored, cookie encryption on, app code only from the asar archive, no extra privileges for `file://`. Remote-debugging switches are refused outside automated tests; electron-log's IPC channel is closed. | `electron-builder.yml`, `src/bootstrap/main.ts`, `logger.ts` | Portable fixture checks, unmodified-binary smoke test, `tests/security` |
| Website notifications | Strict bounded messages and per-document tokens; account/origin derived from the main-frame sender and session. Permission/preferences are rechecked. No image paths or toast XML are accepted from websites; notification bodies are not logged or stored in the application database. Unsupported frames/workers are denied. | `notifications.ts`, `permissions.ts`, `src/preload/notifications.ts` | Unit, security, native routing and hardened portable tests |
| Portable updates | Fixed official GitHub release source; requests in a dedicated in-memory session whose request filter checks every redirect hop (only the release API, this repository's release downloads and GitHub's download CDN, HTTPS), no website cookies, bounded metadata and SHA-256 checks. Archive traversal, duplicates, links, device names, data and excessive size are refused. Exclusive update lock/journal, same-volume replacement and recoverable wrapper rollback preserve personal data. | `src/infrastructure/updates`, `resources/portable/tools/update.ps1` | Unit, integration and real portable-update tests |
| Saved passwords | Login preload in the main frame only (isolated world, nothing exposed to pages); handshake and every message checked against session → account, main frame, document token, exact HTTPS origin (URL and security origin); trusted events only; fill only from the toolbar of the window that shows the page (the active tab of the active account, or a tab window's own tab); plaintext reaches the app UI only through `logins:reveal` (Show/Copy, never in the pushed state); DPAPI at rest; protected export with fixed scrypt parameters | `src/preload/logins.ts`, `src/infrastructure/browser/logins.ts`, `persistence/login-store.ts`, `backup/vault.ts` | `tests/security/logins.spec.ts`, E2E and integration tests |
| Data locality | All data in the data folder next to the app (plus `ZE Browser.ico` next to Start.bat, and a desktop shortcut only when the user creates it); development and tests use separate folders; an account's login data is deleted with the account. | `src/infrastructure/platform/data-paths.ts`, `profile-cleaner.ts` | Unit, end-to-end and portable smoke tests |

## Credentials

- **Saved passwords** (decision 0014): after a sign-in on an HTTPS website ZE Browser asks whether
  to save the password for that account and website. Saved passwords are encrypted for your Windows
  user (DPAPI) in `data\application.db`, shown in the app only when you choose Show (hidden again after
  30 seconds) or copied when you choose Copy, never given to another account or
  another website (exact origin), and filled only when you choose *Fill* in the toolbar — never
  because of something a page does. Sign-in forms inside frames are ignored. A page's own script can
  submit its form and so make the app *ask*; nothing is saved without your answer. Passwords leave
  the computer only in an export you protect with a file password (AES-256-GCM, scrypt).
- Login state exists only in Chromium's storage of each account,
  `data\browser\Partitions\<account id>`. Cookies — where most websites keep their login — are
  encrypted with a key protected by your Windows user account (DPAPI): a copied data folder does
  not reveal them on another PC or to another Windows user, and websites ask you to sign in again
  there. Other website storage (local storage, IndexedDB, cache) is not encrypted by Chromium, and
  some websites keep login tokens there.
- The settings database and configuration exports contain no cookies, sessions or history; saved
  passwords appear in them only encrypted (Windows user key, or the export's file password).
- Deleting an account deletes its login data — immediately, or at the next start if Windows still
  locks the files.
- Anyone (or any malware) running under *your* Windows account can use these sessions. Protect the
  data folder like a browser profile and do not put it on a shared drive.

## Privacy

- No telemetry, analytics or usage statistics. Electron's crash reporter is not started; nothing is
  uploaded. No app account, no cloud sync, no own server.
- No automatic update checks. The About button contacts GitHub only when clicked; downloading
  and restarting requires another explicit user action.

Network traffic:

| Traffic | When | Notes |
|---|---|---|
| The websites you open and what they load | While you browse | Through the account's own session; ads and trackers are blocked when the global blocker is on |
| The websites of your accounts | Only when you choose *Show accounts not signed in* or *Check again* | Through each account's own session, like opening the account |
| Website icons (favicons) | When a page announces its icon | Fetched through the same account's session |
| `raw.githubusercontent.com` — Ghostery adblocker repository (EasyList, EasyPrivacy, Peter Lowe's list, uBlock Origin filters, and the stand-in scripts and images used by redirect rules) | When ad blocking is on and no lists are cached, when the cache is older than 7 days, or when you click *Update now* | Not sent through an account session (no account cookies); an HTTP error never replaces cached lists |
| Your default browser or another application | Only when you choose *Open link in default browser* or confirm a link to another application | Handed to Windows |
| GitHub Releases API, this repository's release downloads and GitHub's download CDN (`release-assets.githubusercontent.com`) | Only when you choose Check for updates or Download and restart | HTTPS, separate in-memory session without cookies or credentials; every redirect hop checked; manifest and artifact checksums verified |

Nothing else is contacted by the app itself — no automatic update checks, crash reports or spell-check
dictionary downloads. A security test verifies this in every test run: it records Chromium's
network log for a whole session (adding an account, typing misspelled words, opening Settings) and
fails if any server other than the local test site was contacted (test mode loads the filter lists
from that site).
Update tests separately prove zero update requests before the action, explicit checks/retries,
no website cookies, refusal of untrusted redirects before contact, rejection of corrupted/foreign
artifacts and data-preserving restart. After each publication `npm run release:check-live` updates
an old build from the real GitHub release (docs/releases/README.md).

Windows notification registration is optional and explicit. It creates/removes one app-owned
Start Menu shortcut for the portable data root, with a stable identity and Toast Activator CLSID.
It requires no installer or administrator privileges. Windows may still suppress banners.

**Logs** (`data\logs\main.log`, rotated at 1 MB) record website origins only (for example
`https://www.example.com`), never full addresses, page content, cookies or form data. They can
contain local folder paths and internal account ids — check before sharing a log.

## Known limitations

- **Unsigned builds:** Windows SmartScreen warns on first start. Build the app yourself or get it
  only from the official repository.
- **Manual updates:** ZE Browser bundles its own Chromium. Security fixes in Chromium reach you
  only with a new ZE Browser version, so keep it updated.
- **Honest user agent:** ZE Browser does not disguise itself as Chrome; some sign-in providers
  (notably Google) may refuse it ([decision 0008](docs/decisions/0008-default-user-agent.md)).
- **Screen sharing is not available:** Electron 45 cannot restrict legacy desktop capture once screen
  capture is allowed, so every capture request is refused (see the
  [review record](docs/security/review-2026-12-19.md)). Use Chrome or Edge for calls that share a screen.
- **Ad blocking** filters network requests only; it is a convenience, not a security boundary.
- **Same account, same session:** all tabs and popups of one account share its session by design.
- **Development builds** (`npm run dev`) enable developer tools; use the packaged app for real accounts.
- Downloaded files are not scanned by ZE Browser (Windows acts on their Mark of the Web).
- Accepted risks of the last review: [docs/security/review-2026-12-19.md](docs/security/review-2026-12-19.md);
  dependency advisories: [docs/security/dependencies.md](docs/security/dependencies.md).

## Security tests and reviews

`tests/security/security.spec.ts` runs with every `npm run test:e2e` (and `npm run test:security`)
and checks in the real app: sandbox, isolation and absence of Node.js for every page; no local
files from pages or the address bar; the UI cannot be navigated or open windows and blocks
injected scripts; malformed and unknown commands are rejected; permissions are denied unless
allowed; links to other applications need confirmation and dangerous ones are refused; the app
itself contacts no servers (network log); popups cannot be disguised; camera and microphone are
separate; electron-log has no IPC channel and client certificates are never sent; a tab window's
interface can only act on its own tab, receives only that tab's state and is hardened like the
main window's.
`npm run test:security` also runs the security-focused unit tests (`tests/unit/security.test.ts`,
`tests/unit/security-rules.test.ts`: untrusted backups, addresses, download file names, the UI
command contract, device permissions and popup bounds).

Reviews: [pre-release review of 2026-12-19](docs/security/review-2026-12-19.md) (#51). Repeat a
review before every major release and after changes to IPC, permissions, windows or updates.
