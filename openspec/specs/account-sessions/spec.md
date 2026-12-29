# account-sessions Specification

## Purpose

Keeps every account signed in independently and makes switching between accounts instant and one click away while limiting memory use.

## Requirements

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

### Requirement: Unread counts
The system SHALL show an unread count for an account when one of its pages shows a number at the start of its title (for example "(3) Inbox"), unless notifications are off for that account, and SHALL hide it after "Mark as read" until the number increases.

#### Scenario: Count from title
- **WHEN** a page of an account changes its title to "(3) Inbox"
- **THEN** the account shows 3 in the sidebar

### Requirement: Clear one account's website data
The system SHALL let the user clear the website data of a single account without deleting it,
either the cache only (logins are kept) or everything (cookies, website storage, service workers
and caches; the account is signed out of every website). Clearing SHALL NOT change any other
account, and SHALL keep the account's name, group, tabs, settings, remembered website permissions
and zoom levels. After signing out, the account's open pages SHALL reload and its popups SHALL close.

#### Scenario: Clear the cache
- **WHEN** the user clears the cache of a signed-in account
- **THEN** the account stays signed in after reloading its page

#### Scenario: Sign out and clear everything
- **WHEN** the user chooses "Sign out and clear everything" for one account
- **THEN** its open page reloads signed out, another account of the same website stays signed in,
  and both states remain after restarting the application

#### Scenario: Sleeping account
- **WHEN** the user clears the website data of a sleeping account
- **THEN** the data is cleared without loading the account's pages

### Requirement: Memory use per awake account
The system SHALL show, on request in Settings › Performance, the memory used by each awake account
(its page, popup and frame processes), by the application's shared processes and in total, and
SHALL let the user put a listed background account to sleep from there. Memory SHALL be measured
only while the user views this information and SHALL NOT be stored or transmitted.

#### Scenario: Awake accounts
- **WHEN** the user opens Settings › Performance while two accounts are awake
- **THEN** both accounts are listed with their memory, together with the shared and total memory

#### Scenario: Put an account to sleep
- **WHEN** the user chooses Sleep for a listed background account
- **THEN** the account sleeps and is no longer listed; the active account cannot be put to sleep

### Requirement: Find accounts that are not signed in
The system SHALL, only when the user asks in Settings › Manage accounts, look at the website of every account and list the accounts whose website asks to sign in. It SHALL list accounts that could not be checked separately with the reason, and SHALL only count the others as not having asked to sign in. The check SHALL use the open page of an awake account when that page is on the account's website, SHALL NOT wake sleeping accounts, SHALL be stoppable, and SHALL keep its results in memory only.

#### Scenario: Signed-out accounts
- **WHEN** the user chooses Show accounts not signed in while some accounts are signed out (a sign-in link, a redirect to a sign-in page or a sign-in form that appears late)
- **THEN** exactly those accounts are listed as not signed in and sleeping accounts stay asleep

#### Scenario: Sign in again
- **WHEN** the user chooses Open for a listed account, signs in and chooses Check again for it
- **THEN** its website was shown and the account leaves the list while the other results stay

#### Scenario: Website cannot be checked
- **WHEN** an account's website answers with an error without asking to sign in
- **THEN** the account is listed as "Could not be checked" with the reason, not as signed in or signed out

#### Scenario: Awake account
- **WHEN** an awake account has a page of its website open
- **THEN** that page is read and the website is not loaded a second time

#### Scenario: Account deleted during the check
- **WHEN** the user deletes an account while it waits to be checked or is being checked
- **THEN** its hidden page closes, it is not opened afterwards and its data folder does not come back
