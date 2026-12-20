# Spec Delta

## Purpose

Provides the normal browser functions inside each account: tabs, navigation, links, popups, files, find, zoom and recovery.

## ADDED Requirements

### Requirement: Tabs per account
The system SHALL keep separate tabs for every account; tabs can be opened, selected, closed and reopened, and are restored (without loading) after a restart.

#### Scenario: Reopen closed tab
- **WHEN** the user closes a tab and presses Ctrl+Shift+T
- **THEN** the tab returns with its last web address

### Requirement: Navigation and address bar
The system SHALL provide back, forward, reload, stop and home (the account's home page) and SHALL accept only web addresses in the address bar, explaining invalid input and unreachable websites in plain language.

#### Scenario: Invalid address
- **WHEN** the user enters text that is not a web address
- **THEN** the page area explains that the address is not valid

#### Scenario: Unreachable website
- **WHEN** a website cannot be reached
- **THEN** the page area shows the reason and a "Try again" action

### Requirement: Links and popups stay in the account
The system SHALL open links that request a new window, target=_blank links, Ctrl+click and middle-click as tabs of the same account, and SHALL open popups with window features (such as sign-in windows) as popup windows in the same account session with a working opener.

#### Scenario: Sign-in popup
- **WHEN** a page opens a sign-in popup with window features
- **THEN** a popup window opens in the same session and can report back to the page that opened it

### Requirement: Keyboard shortcuts inside pages
The system SHALL handle its tab, account, navigation, find and zoom shortcuts also while a web page has keyboard focus, and SHALL leave Ctrl+K to websites.

#### Scenario: New tab from a page
- **WHEN** a web page has focus and the user presses Ctrl+T
- **THEN** a new tab opens in the same account

### Requirement: Files, find and zoom
The system SHALL save downloads to the Downloads folder under a unique name with progress and open/show-in-folder actions, SHALL support file uploads, find in page and zoom.

#### Scenario: Same file twice
- **WHEN** the same file is downloaded twice
- **THEN** the second copy is saved with " (1)" added to its name

### Requirement: Crash recovery
The system SHALL show a recovery page when a page crashes, offer reloading it, and keep other tabs and accounts working.

#### Scenario: Crash
- **WHEN** a page's process crashes
- **THEN** a recovery page appears and Reload restores the page with the user still signed in
