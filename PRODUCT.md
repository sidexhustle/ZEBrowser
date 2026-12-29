# ZE Browser — Product

> Working name. This document describes the product vision and scope. Mandatory rules are in
> [REQUIREMENTS.md](REQUIREMENTS.md); technical decisions in [ARCHITECTURE.md](ARCHITECTURE.md).

## Vision

A lightweight, portable Windows browser for people who must keep **many independent logins to
the same websites** — for example several accounts on the same social network and the same forum —
open at the same time, and
switch between them with **exactly one click**. Regular browsing stays in Chrome or Edge; ZE
Browser is dedicated to multi-account work.

## Primary user

The owner: one person on a Windows PC managing roughly 10–40 website accounts daily. The source
code is public, but the product is designed for personal use, not for teams or enterprises.

## Core use cases

1. Open any configured account with one click from a permanent sidebar — no workspace,
   profile picker, dropdown or extra window.
2. Recognise at a glance which account is active and tell apart accounts of the same website
   (name, colour, avatar, website badge).
3. Stay signed in to every account independently across restarts (isolated, persistent sessions).
4. Use several tabs inside each account; each account keeps its own tabs and navigation.
5. Keep memory and CPU low: idle accounts sleep and wake with one click.
6. Organise accounts in groups and order them; customise names, colours, icons and avatars.
7. Export the configuration and import it on another PC or after reinstalling; upgrades keep
   existing configuration.
8. Run without installation, accounts, cloud services or costs.
9. Move a tab into its own window — for example onto a second monitor — and use it at the same
   time as the main window (same account, still signed in).

## Scope

**In scope:** account management, isolated sessions, sidebar, per-account tabs, standard
browser navigation and web features (login popups, downloads, uploads, permissions,
notifications, find, zoom, fullscreen), sleeping accounts and memory
use per account, clearing one account's website data, global ad blocking, saved passwords per
account, backup and restore (pictures, bookmarks, open tabs, website permissions and protected saved passwords — never logins), tabs in their own
windows (second monitor), bookmarks per account group (with import/export for Chrome and Edge),
portable distribution, manual update check.

**Out of scope:** sync or any cloud service, application accounts/registration, telemetry,
copying login cookies between computers, password generation, remote backend, browser extensions store, split view, a second main window with its own sidebar, translation, screen sharing
(until Electron can restrict legacy desktop capture),
workspaces that hide accounts, per-tab or per-site ad-block rules, enterprise/team features.

## Owner decisions

| Date | Decision |
|---|---|
| 2026-12-18 | Layout A "Workbench": permanent sidebar with two-line account rows, Chrome/Edge-style tab strip and toolbar |
| 2026-12-18 | Account colours as in the prototype palette; dark theme default, light theme available |
| 2026-12-18 | No mute or volume control; a read-only "playing audio" indicator is acceptable |
| 2026-12-18 | Ad blocking is one **global** setting for all accounts and websites |
| 2026-12-19 | Unsigned builds are acceptable (Windows SmartScreen warns on first run) |
| 2026-12-19 | Updates: manual "Check for updates" button only (GitHub Releases); the app never contacts the internet by itself for updates |
| 2026-12-19 | Prototype code is published later in an owner-defined repository structure |
| 2026-12-19 | Repository structure defined by the owner (src/core, modules, infrastructure, renderer, preload, bootstrap; tests by kind) — implemented |
| 2026-12-19 | Draft PR #69 reviewed and merged into `main` by the owner |
| 2026-12-19 | **Delegation:** complete the product, publish releases, close all issues; the agent may merge to `main` and decide open product questions. The owner reads only the wiki page *ZE Browser*; repository Markdown serves AI agents |
| 2026-12-19 | Long-term engineering principles adopted (AGENTS.md § 13); optional features do **not** need to be switchable or removable |
| 2026-12-19 | **Saved passwords** (#78) and an export that brings everything, including pictures and saved passwords (#79): "only I use this app, so don't worry" — the earlier "no password manager" rule is reversed ([decision 0014](docs/decisions/0014-saved-passwords-and-protected-export.md)). Agent choices: fill only from the toolbar, passwords in exports only behind a file password, no cookies |
| 2026-12-20 | Agents put finished changes into a published release themselves (owner: "when they update something, they know how to put the app into release"), following the release checklist; the delegation of 2026-12-19 (merge to `main`, publish releases) stays in force |
| 2026-12-20 | Saved passwords can be shown (eye) and copied in Settings › Passwords and shown in the key menu (#81) |
| 2026-12-20 | **Tabs in their own windows** (#86, "a page on my second monitor and a page on my main monitor, I interact with them at the same time"): of three options (pop a tab out, a full second window with sidebar, split view) the owner chose the **pop-out**; closing it moves the page back to the main window; pop-out windows reopen on the same monitor and position after a restart; the pop-out has Back, Forward, Reload and an address bar ([decision 0015](docs/decisions/0015-tab-windows.md)) |
| 2026-12-20 | **No images or screenshots** in the README, documentation, wiki or releases ("I don't want people to know which websites I use it for"); screenshots are captured locally only (`docs/screenshots/` is git-ignored). The websites the owner uses are never named in code, tests, demo data, documentation, issues or releases — use neutral examples such as `example.com` |
| 2026-12-20 | **Duplicate account** (#96, "I want duplicate account on the left side bar"): after discussing what a copy contains, the owner accepted copying the website, group, picture, website icon, *Never sleep*, notification setting and the **remembered website permissions** (allowed and blocked — an exception to asking per account); the copy is named "… (copy)", gets the next free colour of its group, goes directly below the original and starts signed out; sign-in, saved passwords and tabs are never copied |
| 2026-12-20 | **Bookmarks** (#99: "all accounts, groups can see it. Put it below address bar like chrome/edge, support nested folder level bookmark"; "the bookmark import/export must match the behavior of chrome/edge"): one set of bookmarks and nested folders for all accounts on a bar below the address bar, the star/Ctrl+D, Settings › Bookmarks, import and export through the bookmarks HTML file Chrome and Edge use, placed like Chrome places imports. Decided by the agent: a click opens the bookmark in the current account's tab (Ctrl+click/middle-click: a new background tab); tab windows show the bar and open bookmarks in their own page; not in this version (proposed as ideas): bookmarks in *Backup and restore*, drag and drop, importing directly from an installed Chrome/Edge |
| 2026-12-20 | **Images from links and fuller backups** (#107, #102, #105): "i paste a link, it download that image and then i can use it as icon for account or bookmark"; bookmarks may also use an image file; an image that is downloaded but not used is discarded (no temporary storage); downloading on the user's click is allowed (REQUIREMENTS 14). Backups bring "all settings, the only exceptions is things like cookie, local storage": also bookmarks with icons, open tabs and website permissions — not zoom levels; window position and the download list stay out; what is not exported is written on the backup screen and in the wiki. Restoring adds the backup's bookmarks "the way Chrome does" (onto an empty bar, otherwise into a folder "Imported"). One release for all (1.7.0) |
| 2026-12-20 | **Organising bookmarks and tabs** (#109–#112), from the owner's weekly routine (open a folder of profile pages in one account, check them, close them, next folder; the same folder again with another account): a bookmark belongs to **no group or exactly one account group** — bars show only the current account's group, no-group bookmarks appear only in Settings, two groups → copy manually; the group is set on items directly on the bar, contents follow their folder; existing bookmarks start with no group; the star adds to the current group; imports (files and backups) go into a new folder "Imported" without a group (replaces the Chrome placement rules); a deleted group's bookmarks lose their group. Settings › Bookmarks: select several (click, Ctrl+click, Shift+click), drag and drop between items and into folders, delete several (not on the bar). Folder menu **Open all**: the folder's direct bookmarks as new tabs of the current account, without a question. Tab menu **Close tabs to the left / right**. Not wanted: tab groups, duplicating an account with its login, a confirmation before Open all, "Close other tabs" |
| 2026-12-25 | **Find accounts that are not signed in** (#114, "When click, it show all accounts that not login", "Put it in the setting"): a button in Settings › Manage accounts. Decided by the agent: it looks at each account's website in the background only when clicked, uses the open page of an awake account, lists what could not be checked separately with the reason, and says "did not ask to sign in" instead of claiming an account is signed in; no automatic check, no mark in the sidebar, no rules for particular websites |
| 2026-12-19 | Decided under the delegation: licence MIT (#3); honest default user agent (#64); idea #46 (memory per account) included in v1.0; idea #67 (screen sharing) withdrawn after the code review — Electron 45 cannot stop websites from bypassing a picker, so screen capture stays refused |

### Assumptions made autonomously (overnight build, 2026-12-19) — accepted under the delegation

| Topic | Assumption | Revisit |
|---|---|---|
| Brief vs. earlier decisions | The overnight brief listed per-account adblock and muting accounts; the earlier explicit owner decisions (global adblock only, no mute) were kept | Tell us if the brief should win |
| Sign-in providers | Default (honest) Electron user agent; Google sign-in may refuse embedded browsers | Issue #64 |
| Sleeping | Default idle time 15 minutes (provisional); never while audio, camera/microphone, downloads or popups are active | After real use |
| Storage | SQLite instead of the earlier "versioned JSON file" proposal (brief preference; safer transactions) | — |
| Adblock engine | Ghostery's core filter engine with network filtering only (its Electron adapter breaks with many sessions) | Cosmetic filtering later |
| Updates | Manual in-app check against stable GitHub Releases; verified Download and restart, or Update.bat. No automatic checks and no own backend | #61 |
| Notification delivery | Main-process account-labelled notifications; click routes to the account/tab, including sleeping accounts. Optional Windows shortcut setup is explicit and independent per portable copy | #37 |
| Website zoom | Chromium already persists independent website zoom within each account. Verified rather than adding competing storage; profile preferences are not configuration exports | #32 |
| Release preparation | Checksummed artifacts and an owner-gated release procedure are implemented. Nothing is published or accepted automatically | #62 |
| Notification settings | "Badge only" and "Off" (per account) and the app-wide switch also block desktop pop-ups of websites that were allowed before; the option "Show unread badge" was renamed "Badge and pop-ups" | #37 |
| Damaged settings | Automatic verified copies (newest 5, about a minute after a change and on close); a damaged or missing settings file asks before restoring the newest usable copy (default) or starting empty; the damaged file is kept | #56 |
| Spell checking | Kept on in web pages: measured to download nothing on Windows (network-log test) | If that changes |
| Security reports | GitHub private vulnerability reporting switched on for the repository (SECURITY.md relies on it) | — |

## References

Biscuit Browser is the primary functional reference; Zen Browser, Sidebery, Min, Ferdium,
Electron Fiddle, the Ghostery adblocker and shadcn/ui were studied for specific aspects (see
[docs/research.md](docs/research.md)). References are inspiration only: no code, assets or
branding are copied, and the project does not depend on them.

## Status

- **v1.0.1 — Stable personal release** (2026-12-19): all milestones v0.1–v1.0 complete; download
  from [GitHub Releases](https://github.com/sidexhustle/ZEBrowser/releases). 1.0.1 fixes the in-app
  update download of 1.0.0 (update 1.0.0 once with `Update.bat`). The owner's overview and
  user guide: the wiki page [ZE Browser](https://github.com/sidexhustle/ZEBrowser/wiki/ZE-Browser).
- New ideas and bugs: GitHub Issues → [GitHub Project](https://github.com/users/sidexhustle/projects/3);
  engineering state: [docs/development/HANDOFF.md](docs/development/HANDOFF.md).
