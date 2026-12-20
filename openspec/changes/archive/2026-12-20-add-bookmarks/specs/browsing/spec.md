## MODIFIED Requirements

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
