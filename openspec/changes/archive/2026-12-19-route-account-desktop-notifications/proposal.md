# Proposal

## Why

Issue #37: website notifications currently use Chromium defaults. They are not labelled with
their account, and clicking one does not reliably switch to that account.

## What Changes

- Deliver account-labelled Windows notifications through the main process.
- Route clicks to the originating account and its tab when it still exists, including waking
  sleeping accounts and bringing the main window forward.
- Preserve website permission checks, notification preferences and supported notification events.
- Introduce a restricted notification-only preload for main-frame remote pages, without granting
  access to the application's privileged UI bridge.
- Make Windows shortcut registration an explicit, optional Settings action. Keep each portable
  copy's Windows identity separate and stable.
- Explicitly report unsupported delivery or Windows suppression instead of claiming success.

## Capabilities

### Modified Capabilities
- `site-permissions`: account-labelled notification delivery and click routing.
- `app-security`: restricted remote notification messages.

## Out of Scope

No push backend, service-worker notification emulation, telemetry, application accounts, mute or
volume controls. Windows notification settings remain controlled by Windows.
