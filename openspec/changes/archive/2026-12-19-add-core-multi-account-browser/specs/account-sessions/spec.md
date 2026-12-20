# Spec Delta

## Purpose

Keeps every account signed in independently and makes switching between accounts instant and one click away while limiting memory use.

## ADDED Requirements

### Requirement: Isolated persistent login per account
The system SHALL give every account its own browser storage (cookies, local storage, IndexedDB, cache) that is never visible to other accounts and that persists across restarts.

#### Scenario: Two accounts on the same website
- **WHEN** account A signs in as Alice and account B signs in as Bob on the same website
- **THEN** each account shows its own user and signing out of B leaves A signed in

#### Scenario: Restart
- **WHEN** the app is restarted
- **THEN** both accounts are still signed in

### Requirement: One-click switching
The system SHALL show an account's last active tab with exactly one click on the account in the sidebar, without reloading an already loaded page, and SHALL mark the active account in the sidebar and the toolbar.

#### Scenario: Warm switch
- **WHEN** the user clicks a loaded background account
- **THEN** its page is shown with its previous state (no reload) and the account is highlighted

### Requirement: Lazy loading
The system SHALL load at start-up only the active tab of the start-up account (last used or first, per setting); other accounts and tabs load when the user shows them.

#### Scenario: Start with many accounts
- **WHEN** the app starts with 30 configured accounts
- **THEN** exactly one web page is loaded

### Requirement: Sleeping accounts
The system SHALL put background accounts to sleep (pages closed, login kept) on request and automatically after the configured idle time (default 15 minutes), except the active account, accounts marked "never sleep" and accounts playing audio, using camera or microphone, downloading or showing a popup window. One click SHALL wake a sleeping account.

#### Scenario: Automatic sleep
- **WHEN** a background account has been idle longer than the configured time and has no protected activity
- **THEN** it is put to sleep and shown as sleeping

#### Scenario: Wake
- **WHEN** the user clicks a sleeping account
- **THEN** its active tab loads and the user is still signed in

### Requirement: Unread counts
The system SHALL show an unread count for an account when one of its pages shows a number at the start of its title (for example "(3) Inbox"), unless notifications are off for that account, and SHALL hide it after "Mark as read" until the number increases.

#### Scenario: Count from title
- **WHEN** a page of an account changes its title to "(3) Inbox"
- **THEN** the account shows 3 in the sidebar
