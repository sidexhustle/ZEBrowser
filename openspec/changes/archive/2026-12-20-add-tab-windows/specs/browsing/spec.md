## ADDED Requirements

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
The tab window SHALL show its account (avatar, name and website) and provide Back, Forward, Reload/Stop, Home, the address field, find, zoom, saved passwords, the website questions of its page and Move back to main window. Its keyboard shortcuts SHALL act on its own page.

#### Scenario: Navigate in the tab window
- **WHEN** the user enters an address, goes back or forward, reloads or presses Ctrl+L, F5, Alt+Left or Ctrl+F in the tab window
- **THEN** the action applies to the page of that window only

#### Scenario: Website question in a tab window
- **WHEN** the page in a tab window asks for a permission or offers to save a password
- **THEN** the question appears in that tab window and not in the main window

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
