# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/);
versions follow the milestones in the GitHub Project. Releases:
<https://github.com/sidexhustle/ZEBrowser/releases> (from 1.4.1; earlier versions were published
before this repository was created, and the issue numbers below refer to the imported issue history).

## [Unreleased]

## [1.9.0] — 2026-12-29

### Added
- **Find accounts that are not signed in** (#114): Settings › Manage accounts › *Show accounts not
  signed in* looks at the website of every account in the background and lists those that ask you to
  sign in. *Open* shows the account's website; *Check again* checks one account after you signed in.
  Accounts that could not be checked (for example a website that does not answer) are listed with
  the reason. Sleeping accounts stay asleep, nothing is typed or sent, and the app checks only when
  you click.

## [1.8.0] — 2026-12-20

### Added
- **Bookmarks per account group** (#109): a bookmark or folder on the bookmarks bar belongs to one
  group or to none. The bar shows only the bookmarks of the group of the account you are using;
  bookmarks without a group are listed only in Settings › Bookmarks (with a group label, a filter
  and *Show in group*). The star adds to the current account's group.
- **Organise bookmarks in Settings** (#110): select several bookmarks (click, Ctrl+click,
  Shift+click), drag them between items or onto a folder, or delete them together.
- **Open all** (#111): right-click a folder on the bookmarks bar to open its bookmarks as new tabs
  of the account you are using.
- **Close tabs to the left / to the right** (#112) on a tab's right-click menu.

### Changed
- Existing bookmarks have no group after the update: give them a group in Settings › Bookmarks to
  show them on a bookmarks bar. Imported bookmarks (Chrome/Edge files and backups) arrive in a new
  folder "Imported" without a group. A deleted group's bookmarks are kept without a group.
- The settings database moves to version 4 (a copy of the previous one is kept in `data\backups`).

## [1.7.0] — 2026-12-20

### Added
- **Pictures and icons from a link** (#107): paste the link of an image to use it as an account
  picture (account form › *Image from link…*) or a bookmark icon (bookmark dialog › *From link…*);
  bookmarks can also take an icon from an image file or go back to the automatic icon. ZE Browser
  downloads the image only when you choose *Use* — without any account's login, only from the
  internet (not this computer or the local network), PNG, JPEG, GIF, WebP or ICO up to 5 MB — and
  keeps it only when you save.
- **Website icons for bookmarks** (#105): a bookmark without an icon gets the website's icon when
  its page is opened.

### Changed
- **Backups bring everything except logins** (#102): *Backup and restore* now also exports your
  bookmarks with their icons, the open tabs of each account and the website permissions you allowed
  or blocked. Restoring adds the bookmarks like Chrome imports them (onto an empty bookmarks bar,
  otherwise into a folder "Imported"), opens the saved tabs for accounts that are new on this
  computer, and restores the website permissions unless you switch that off in the preview. The
  backup screen lists what is never exported: cookies and website storage (the logins), history,
  zoom levels, window size and position, and the download list. A copy of the database is made
  before every import.
- A tab's website icon is cleared when the tab moves to another website.

## [1.6.0] — 2026-12-20

### Added
- **Bookmarks** shared by all accounts and groups (#100): a bookmarks bar below the address bar with
  nested folders (menus and submenus, a » menu for what does not fit). A click opens a bookmark in
  the current account's tab, Ctrl+click or middle-click in a new background tab; tab windows show
  the bar too. The star in the address bar (or Ctrl+D) bookmarks the page; right-click the bar or use
  Settings › Bookmarks (Ctrl+Shift+O) to add, edit, move and delete; Ctrl+Shift+B shows or hides the bar.
- **Import and export bookmarks with Chrome and Edge** (#101) through their bookmarks HTML file;
  imports are placed like Chrome does (a folder "Imported" when the bar already has bookmarks).

## [1.5.0] — 2026-12-20

### Added
- **Duplicate account** (#96): right-click an account in the sidebar → *Duplicate account*. The copy
  has the same website, group, picture, website icon, *Never sleep*, notification setting and
  remembered website permissions, is named "… (copy)" with the next free colour, appears directly
  below the original and opens its home page signed out — sign-in, saved passwords and tabs are
  never copied.

### Changed
- Fewer websites are recognized by name (#97): now Instagram, LinkedIn, eBay and X. Accounts of other
  websites show their address and a globe icon; they stay signed in and keep their settings.

## [1.4.1] — 2026-12-20

### Changed
- ZE Browser moved to this repository (#89): updates come from here. Copies before 1.4.1 do not
  look here — update them once by dragging the 1.4.1 ZIP onto `Update.bat` (data is kept).
- A shorter list of websites is recognized by name. Accounts of other
  websites — including websites recognized by earlier versions — show their address and a globe
  icon; they stay signed in and keep their settings.
- The interface prototype's demo accounts and pages, and the test data, are neutral and in English.

## [1.4.0] — 2026-12-20

### Added
- **Tabs in their own windows** (#86) — for example a page on your second monitor while you keep
  using the main window. Right-click a tab → **Move to new window** (or *More actions* › *Move tab
  to new window*). The page moves without reloading and stays signed in.
- The tab window shows its account (picture, name, website) and has Back, Forward, Reload, Home,
  the address bar, find (Ctrl+F), zoom, saved passwords and **Move back to main window**. Website
  questions (permissions, "Save password?") of its page appear in that window.
- Closing a tab window (X, Alt+F4 or Ctrl+W) puts its page back into the main window's tab strip
  without switching accounts. In the main window such a tab is marked and offers **Show window** and
  **Move back here**.
- Tab windows reopen after a restart on the same monitor, position and size (on a connected screen
  if that monitor is gone).

### Changed
- Closing the main window quits ZE Browser together with its tab windows (they reopen next time).
- Accounts with a tab window are not put to sleep automatically or by *Put background accounts to
  sleep*. Links that open a new tab from a tab window open it in the main window.

## [1.3.0] — 2026-12-20

### Added
- **ZE Browser.ico** next to Start.bat (#84): the ZE icon for shortcuts you make yourself
  (Properties › Change Icon…). It appears after the first start of this version.
- **Settings › General › Create desktop shortcut**: a "ZE Browser" shortcut with its icon that
  starts this copy directly; right-click it to pin it to the taskbar. Start.bat and Update.bat are
  not needed in daily use (updates: Settings › About).

### Changed
- The portable README explains the icon, the shortcut and what Start.bat and Update.bat are for;
  the updater accepts `ZE Browser.ico` next to Start.bat.

## [1.2.0] — 2026-12-20

### Added
- **See your saved passwords** (#81): in Settings › Passwords the eye shows a password and the copy
  button copies it; in the key menu of the toolbar the eye next to *Fill …* shows it. A shown
  password hides itself again after 30 seconds, when the menu closes or when you leave Settings.

## [1.1.0] — 2026-12-19

### Added
- **Saved passwords per account** (#78): after signing in on a secure (HTTPS) website, ZE Browser
  asks *Save password?* (or *Update password?*) for that account and website. While a page shows a
  sign-in form, the key button in the toolbar fills the saved login with one click, or saves what
  is typed on the page. Settings › Passwords lists saved passwords per account (never showing
  them), deletes them and can switch the offer off. Passwords are encrypted for your Windows user,
  never given to another account or another website, and filled only when you ask.
- **Export everything** (#79): the export includes account pictures and — if you include them —
  your saved passwords, protected with a file password you choose (at least 10 characters). The
  import asks for it; a wrong password changes nothing; you can also import without them.
- **Import a configuration…** on the welcome screen of a new installation.

### Changed
- Backup files now use format 2; files from 1.0.x still import. Files edited in Notepad (with a
  byte order mark) import too. An import is refused if your accounts changed after the preview.
- *Clear website data* keeps saved passwords; deleting an account deletes them.

### Fixed
- **Uploading an account picture** works in the desktop app (#77); the picture was blocked by the
  app's security policy.

## [1.0.1] — 2026-12-19

### Fixed
- **Check for updates** and **Download and restart** work with the real GitHub Releases. GitHub
  serves release files through a redirect to its download servers, which 1.0.0 could not follow
  ("Could not check GitHub Releases"). Update requests now follow it in a separate in-memory
  session that checks every redirect hop: only GitHub's release API, this project's release
  downloads and GitHub's download servers are contacted, over HTTPS.
- Slow connections: the update download no longer fails after 5 minutes (a 159 MB release needs
  more than 4 Mbit/s for that); it stops only when no data arrives for 60 seconds.

### Upgrading from 1.0.0
- The updater of 1.0.0 cannot download releases: close ZE Browser and drag the 1.0.1 ZIP onto
  `Update.bat` once. Accounts, logins and settings are kept.

## [1.0.0] — 2026-12-19

First stable personal release: all milestones v0.1–v1.0 of the GitHub Project are complete.

### Added
- Windows desktop app. Every account is an isolated, persistent
  browser session; one click in the sidebar switches account, instantly when the account is awake.
- Accounts for any website with name, home page, group, colour, picture or initials and website
  icon; groups that can be renamed, collapsed, reordered and deleted; *Find account* (Ctrl+K).
  Deleting an account also removes its login data.
- Tabs per account, restored after a restart; reopen closed tabs; back, forward, reload, home and
  address bar; plain-language error pages and a *Reload page* screen after a crash.
- Links that open new windows become tabs of the same account; sign-in popups open in the same account.
- Downloads with progress, file uploads, find in page, zoom, full screen, context menus, and
  keyboard shortcuts that also work while a web page has focus.
- Only the start-up account loads at launch. Sleeping accounts: automatically after 15 minutes
  without use (configurable), *Sleep now*, *Never sleep*; never automatically while audio, camera
  or microphone, a download or a popup is active.
- Unread counts from page titles (number or dot), *Mark as read*, a "playing audio" indicator.
- Desktop notifications from websites only with their permission, the app-wide switch on and the
  account set to *Badge and pop-ups* (*Badge only* and *Off* also stop websites that were allowed).
- Account-labelled native notifications with click routing, including waking sleeping accounts;
  optional Windows shortcut setup and a restricted notification-only remote preload.
- Confirmed Chromium's existing per-account website zoom persistence, with regression coverage
  for navigation, sleeping, restart, reset and Ctrl+wheel; no extra database store.
- Manual stable-release checks and verified download/restart updates. Personal data is preserved,
  program-file replacement is journalled and recoverable, and previous files are retained. A request
  whose connection fails before any response (for example during a network change) is retried once.
- Release manifests, SHA-256 checksums and an owner-gated release verification/publication guide.
- *Clear website data…* for one account (sidebar menu or Settings › Manage accounts): clear the cache
  and stay signed in, or sign out and clear everything; other accounts are not affected (#50).
- A still picture of the page stays visible behind menus and dialogs instead of an empty area (#65).
- Settings › Performance › Memory use: memory of each awake account, shared processes and total,
  with *Sleep* buttons (#46).
- MIT licence; the portable package contains `app\LICENSE.txt` and generated
  `app\THIRD-PARTY-NOTICES.txt` for all bundled open-source packages (#3).
- Global ad and tracker blocker with a blocked count and weekly filter-list updates.
- Website permission questions per account and website, remembered on request and manageable in
  Settings › Website permissions.
- Export and import of the configuration with validation, preview, confirmation and an automatic
  safety copy — never logins, cookies or passwords.
- Settings: general, appearance (dark and light theme, sidebar width), accounts, groups,
  performance, privacy and adblocking, website permissions, notifications, keyboard shortcuts,
  backup and restore, about (version and data folder).
- Portable build: `Build-Portable.bat`; portable folder and ZIP with `Start.bat` and `Update.bat`
  (keeps your data and the previous version, rolls back on failure); one running instance per data folder.
  Builds use `release\verified\` and stop on used targets, never deleting unrelated `release\`
  or `dist\` directories. Windows ZIP entries use portable forward-slash paths.
- Settings database with automatic, safe upgrades: a copy is saved before upgrading, and data
  written by a newer version is never changed.
- Automatic, verified copies of the settings (newest five). If the settings file is damaged or
  missing, ZE Browser offers to restore the newest copy that loads completely instead of starting
  empty; the damaged file is kept and logins are not affected.
- Window size and position are restored exactly, also at fractional display scaling.
- Documentation: security policy, architecture decision records, persistence, testing,
  troubleshooting, reference products and discovered edge cases.
- Product documentation (PRODUCT, REQUIREMENTS, ARCHITECTURE, AGENTS), issue templates, OpenSpec setup.
- GitHub Project with backlog, milestones and views; automated checks on Windows (GitHub Actions).

### Changed
- The desktop app's UI bundle no longer contains the browser mock mode (built separately; a build
  check prevents it from coming back) (#66).
- Account/tab selection now follows authoritative main-process state; older throttled pushes no
  longer bounce selection and unexpectedly close the find bar.
- Portable update hashing and process checks use built-in .NET APIs, avoiding missing Windows
  PowerShell modules on some machines and hosted CI runners.
- Updates recognize Windows short directory names without allowing linked launches, and the
  updater correctly identifies the running application before replacing its files.
- Program replacement and rollback wait briefly for Windows to release busy files; persistent
  locks produce an explicit failure without resetting personal data.
- The approved v0.1 prototype interface is now the desktop app's interface. With sample data it
  remains available in a normal browser ("mock mode", `npm run dev:ui`) for UI review.
- The configuration is stored in a SQLite database (`data\application.db`) instead of the
  previously planned JSON file.
- README and ARCHITECTURE rewritten for the desktop app.

### Security
- Every web page and popup runs sandboxed and isolated, without Node.js and without access to the app.
- The app's interface runs on a private origin under a strict content security policy; the main
  process accepts only validated commands from it.
- Website permissions are denied unless you allow them; device access (USB, HID, serial, Bluetooth) is refused.
- Links to other applications need confirmation; protocols known to be abused (such as `ms-msdt:`)
  are always refused; web pages cannot open local files.
- Hardened Electron build (fuses), cookies encrypted with the Windows user's key, developer tools
  disabled in packaged builds; logs record website origins only.
- No telemetry, no cloud, no app account. A test records all network connections of a session
  and fails if the app itself contacts any server (spell checking downloads nothing).
- Pre-release security review (#51): website popups can no longer hide their frame, origin or close
  button, go full screen, stay on top or set icons; camera and microphone are separate permissions
  (earlier combined answers are asked again); client certificates are never sent; electron-log's IPC
  channel is closed; the packaged app refuses remote debugging; `Update.bat` quotes the ZIP path.
  Screen capture stays refused: a planned picker (#67) was withdrawn because Electron 45 lets the
  legacy `chromeMediaSource` request bypass it.
  Downloads keep Windows' Mark of the Web. Record: `docs/security/review-2026-12-19.md`.
- Build-tool advisories reduced from 17 (1 high) to 10 moderate in build-only tools via compatible
  overrides (#68, `docs/security/dependencies.md`).

### Notes
- Decisions delegated by the owner on 2026-12-19 are recorded in PRODUCT.md. The owner's overview
  and user guide is the wiki page *ZE Browser*.
