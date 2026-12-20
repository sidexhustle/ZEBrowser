## MODIFIED Requirements

### Requirement: Lazy loading
The system SHALL load at start-up only the active tab of the start-up account (last used or first, per setting) and the tabs that were open in their own windows; other accounts and tabs load when the user shows them.

#### Scenario: Start with many accounts
- **WHEN** the app starts with 30 configured accounts
- **THEN** exactly one web page is loaded

#### Scenario: Start with a tab window
- **WHEN** the app starts after it was closed with a tab of another account in its own window
- **THEN** that tab's page loads in its window and no other page of that account loads

### Requirement: Sleeping accounts
The system SHALL put background accounts to sleep (pages closed, login kept) on request and automatically after the configured idle time (default 15 minutes), except the active account, accounts marked "never sleep" and accounts playing audio, using camera or microphone, downloading, showing a popup window or having a tab in its own window. One click SHALL wake a sleeping account.

#### Scenario: Automatic sleep
- **WHEN** a background account has been idle longer than the configured time and has no protected activity
- **THEN** it is put to sleep and shown as sleeping

#### Scenario: Tab window keeps the account awake
- **WHEN** a background account with a tab in its own window has been idle longer than the configured time, or the user chooses Put background accounts to sleep
- **THEN** the account stays awake and its tab window keeps its page

#### Scenario: Explicit sleep closes the tab window
- **WHEN** the user puts an account with a tab window to sleep from its menu
- **THEN** the tab window closes and the account sleeps with its tabs kept

#### Scenario: Wake
- **WHEN** the user clicks a sleeping account
- **THEN** its active tab loads and the user is still signed in
