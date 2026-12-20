# Proposal

## Why

Issue #50: a single account sometimes needs a fresh start — a stale cache, or signing out
completely — without deleting the account, its tabs and its settings. Until now the only way to
remove an account's website data was deleting the whole account.

## What Changes

- New action **Clear website data…** for one account (sidebar context menu and Settings ›
  Manage accounts) with two choices:
  - **Clear cache** removes the HTTP and code caches; the account stays signed in.
  - **Sign out and clear everything** also removes cookies, website storage (local storage,
    IndexedDB, service workers, cache storage) and the authentication cache, closes the account's
    popups and reloads its open pages.
- The account, its group, tabs, settings, remembered website permissions and zoom levels are kept.
  Other accounts are never affected. A sleeping account is cleared without waking it.
- New validated UI command `account:clearData` and engine port method `clearAccountData`.

## Capabilities

### Modified Capabilities
- `account-sessions`: clearing one account's website data.
