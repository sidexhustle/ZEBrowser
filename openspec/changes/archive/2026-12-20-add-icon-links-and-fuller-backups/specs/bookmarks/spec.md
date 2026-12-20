## ADDED Requirements

### Requirement: Bookmark icon from a link or a file
The system SHALL let the user give a bookmark an icon from an image link (downloaded only when the user asks) or from an image file, made into a small icon, and SHALL let the user go back to the automatic icon. An image that is not saved SHALL be discarded.

#### Scenario: Icon from a link
- **WHEN** the user pastes an image link in the bookmark dialog, chooses Use and saves
- **THEN** the bookmark shows that image as its icon on the bar and in exports

#### Scenario: Cancelled
- **WHEN** the user downloads an image in the bookmark dialog and cancels
- **THEN** the bookmark keeps its previous icon and nothing is stored

### Requirement: Website icon for bookmarks without one
The system SHALL give bookmarks without an icon the website icon of their page when a page with exactly that address has loaded in any account.

#### Scenario: Page opened
- **WHEN** the user opens a bookmark that has no icon and the page shows a website icon
- **THEN** the bookmark shows that icon from then on, also after a restart
