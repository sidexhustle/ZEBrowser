# browsing Specification

## Purpose

Provides the normal browser functions inside each account: tabs, navigation, links, popups, files, find, zoom and recovery.

## Requirements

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

### Requirement: Remember website zoom within each account
The system SHALL remember zoom per website hostname within each account, restore it on navigation,
waking and restart, and provide keyboard, Ctrl+wheel and toolbar controls with the same behaviour.
Reset SHALL remove the saved preference and restore 100 percent. Paths, queries and credentials
SHALL NOT be stored as zoom preferences.

#### Scenario: Independent accounts
- **WHEN** two accounts use the same website at different zoom levels
- **THEN** each account keeps its own level, including after restart

#### Scenario: Another website
- **WHEN** an account navigates to another hostname without a saved level
- **THEN** that website uses 100 percent without changing the first website's preference

#### Scenario: Reset
- **WHEN** the user resets zoom and restarts the application
- **THEN** the website continues to use 100 percent

### Requirement: Still picture of the page under menus and dialogs
While a menu, list or dialog covers part of the page area, the system SHALL show a still picture
of the active page in its place instead of an empty area, and SHALL show the live page again when
the overlay closes. The picture SHALL be delivered only to the application's own interface. Overlays
that cover the whole page area, such as the settings page, SHALL NOT capture the page.

#### Scenario: Menu over a page
- **WHEN** the user opens a menu while a web page is shown
- **THEN** a picture of the page stays visible behind the menu and the live page is hidden

#### Scenario: Menu closes
- **WHEN** the menu closes
- **THEN** the live page is shown again and the picture is removed

#### Scenario: Settings page
- **WHEN** the user opens the settings page
- **THEN** no picture of the page is taken

### Requirement: Move a tab into its own window
The system SHALL let the user move a tab into its own window (for example on a second monitor) and use it at the same time as the main window. The page SHALL keep its account session and state (no reload). The tab SHALL stay in its account's tab strip, marked as being in its own window.

#### Scenario: Move a tab to a new window
- **WHEN** the user chooses Move to new window for a tab
- **THEN** the page appears in its own window, still signed in and without reloading, and the main window shows another tab of the account or, if there is none, an explanation with Show window and Move back here

#### Scenario: Use both windows at the same time
- **WHEN** a tab is in its own window and the user switches accounts in the main window
- **THEN** the tab window keeps showing its page and both windows respond to input

#### Scenario: Links from a tab window
- **WHEN** the page in a tab window opens a link in a new tab
- **THEN** the tab opens in the main window in the same account; a sign-in popup opens over the tab window

### Requirement: Tab window controls
The tab window SHALL show its account (avatar, name and website) and provide Back, Forward, Reload/Stop, Home, the address field, find, zoom, saved passwords, the website questions of its page and Move back to main window, and SHALL show the bookmarks bar when it is switched on, opening a clicked bookmark in its own page. Its keyboard shortcuts SHALL act on its own page.

#### Scenario: Navigate in the tab window
- **WHEN** the user enters an address, goes back or forward, reloads or presses Ctrl+L, F5, Alt+Left or Ctrl+F in the tab window
- **THEN** the action applies to the page of that window only

#### Scenario: Website question in a tab window
- **WHEN** the page in a tab window asks for a permission or offers to save a password
- **THEN** the question appears in that tab window and not in the main window

#### Scenario: Bookmark in a tab window
- **WHEN** the user clicks a bookmark on the bookmarks bar of a tab window
- **THEN** it opens in the page of that window and the main window does not change

### Requirement: Return a tab to the main window
Closing a tab window SHALL move its page back into the main window's tab strip without switching accounts; Move back to main window SHALL also show the account and tab in the main window. Closing the main window SHALL quit the app.

#### Scenario: Close the tab window
- **WHEN** the user closes the tab window
- **THEN** its page returns to the main window's tab strip with its state kept and the active account does not change

#### Scenario: Move back to the main window
- **WHEN** the user chooses Move back to main window
- **THEN** the window closes and the main window shows the account and the tab

#### Scenario: Close the main window
- **WHEN** the user closes the main window while tab windows are open
- **THEN** the app quits and saves the tab windows to reopen them next time

### Requirement: Restore tab windows after a restart
The system SHALL reopen the tab windows that were open when the app closed, with their saved screen position, size and maximized state, or on a connected screen when that position is no longer visible.

#### Scenario: Restart
- **WHEN** the app is closed with a tab window open and started again
- **THEN** the tab window reopens with the same position, size and maximized state and shows its page signed in

#### Scenario: Screen disconnected
- **WHEN** the saved position of a tab window is not on any connected screen
- **THEN** the tab window opens visibly on a connected screen

### Requirement: Close tabs on one side
The system SHALL offer "Close tabs to the left" and "Close tabs to the right" when the user right-clicks a tab, closing that account's tabs on that side only; each closed tab SHALL be reopenable with Ctrl+Shift+T.

#### Scenario: Close to the right
- **WHEN** the user right-clicks the second of four tabs and chooses "Close tabs to the right"
- **THEN** the third and fourth tabs close, the first two stay, and other accounts are not affected
