# Proposal

## Why

The approved v0.1 prototype only simulated websites. The owner needs a real Windows desktop
browser in which many accounts of the same websites stay signed in side by side and any account
is one click away (milestone v0.2, GitHub issues #4 #5 #9–#17 #25 #26 #40 #41 #47 #57–#60, plus
early parts of v0.3–v0.5: #18–#24 #27–#36 #38 #39 #42–#45 #48 #52–#55).

## What Changes

- Electron desktop app with the approved "Workbench" UI, one isolated persistent session per account.
- One-click switching without reloads, lazy loading, sleeping with protection of active work.
- Tabs, navigation, links and sign-in popups in the account's session, downloads, uploads, find,
  zoom, shortcuts inside pages, crash recovery, permission prompts, external links with confirmation.
- Global ad and tracker blocking.
- Configuration export/import; SQLite storage with safe migrations; portable package with update script.
- Out of scope: per-account or per-site adblock, mute/volume (owner decisions), in-app update
  check (#61), clearing data of one account without deleting it (#50), screen sharing (#67).

## Capabilities

### New Capabilities
- `account-management`: creating, editing, grouping, ordering and deleting accounts.
- `account-sessions`: isolated persistent logins, one-click switching, lazy loading and sleeping.
- `browsing`: tabs, navigation, links, popups, downloads, uploads, find, zoom, shortcuts, crash recovery.
- `site-permissions`: website permission requests and links to other applications.
- `ad-blocking`: one global ad and tracker blocker.
- `configuration-backup`: exporting and importing the configuration.
- `data-storage`: where and how personal data is stored, upgraded and protected.
- `portable-distribution`: portable package, updates, single instance and shutdown.
- `app-security`: protection of the computer and the accounts from untrusted websites.

### Modified Capabilities

## Impact

New codebase (src/core, src/modules, src/infrastructure, src/bootstrap, src/preload, src/renderer),
tests (unit, integration, end-to-end, security, UI, visual, performance), packaging scripts, CI.
