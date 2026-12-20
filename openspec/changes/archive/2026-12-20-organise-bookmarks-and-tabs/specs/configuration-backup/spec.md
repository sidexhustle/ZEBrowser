## MODIFIED Requirements

### Requirement: Restore bookmarks, tabs and website permissions
When importing, the system SHALL add the file's bookmarks into a new folder "Imported" without a group (as files from Chrome and Edge), SHALL open the file's tabs for accounts new on this computer (accounts already here keep theirs), and SHALL restore the file's permission answers when the user keeps that option on, keeping answers given on this computer. Bookmarks above the limits SHALL refuse the whole import before anything changes.

#### Scenario: New computer
- **WHEN** the user imports a full backup on a fresh installation
- **THEN** the bookmarks are in the folder "Imported" with their icons, ready to be given a group in Settings, each account opens the tabs it had, and the website permissions apply without asking again

#### Scenario: Bookmarks already here
- **WHEN** the user imports a backup while bookmarks and a folder "Imported" exist
- **THEN** the file's bookmarks are in a new folder "Imported (1)" and the existing bookmarks are unchanged

#### Scenario: Permissions not wanted
- **WHEN** the user switches off "Restore website permissions" before importing
- **THEN** no permission answer of the file is added
