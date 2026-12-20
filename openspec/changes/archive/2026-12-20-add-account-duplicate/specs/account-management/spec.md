## ADDED Requirements

### Requirement: Duplicate an account
The system SHALL let the user duplicate an account from its sidebar menu. The copy SHALL have the original's home page address, group, website icon, picture or initials, never-sleep setting and notification mode, SHALL be placed directly below the original, and SHALL become the active account showing its home page. The original SHALL not change.

#### Scenario: Duplicate
- **WHEN** the user right-clicks an account in the sidebar and chooses "Duplicate account"
- **THEN** a new account with the same home page, group, icon, picture, never-sleep setting and notification mode appears directly below it, is active and opens its home page

#### Scenario: Survives a restart
- **WHEN** the app restarts after an account was duplicated
- **THEN** the copy is still listed directly below the original with the same settings

### Requirement: A duplicated account starts signed out
The system SHALL give the copy its own new, empty login session. Cookies, site storage, saved passwords, open tabs and history of the original SHALL NOT be copied, and the original SHALL stay signed in.

#### Scenario: Signed out
- **WHEN** the original is signed in to its website and the user duplicates it
- **THEN** the copy's page shows the website signed out, and the original is still signed in

#### Scenario: No saved passwords
- **WHEN** the original has a saved password and the user duplicates it
- **THEN** the copy offers no saved password and the original keeps its password

### Requirement: Name and colour of a copy
The system SHALL name the copy after the original with " (copy)" — or " (copy 2)", " (copy 3)" … when that name is taken — within the 60 characters the account form accepts, and SHALL give it the first colour after the original's that no account in its group uses, never the original's colour.

#### Scenario: First copy
- **WHEN** the user duplicates "Shop", whose group has no other "Shop" copies
- **THEN** the copy is named "Shop (copy)" and has a different colour than "Shop"

#### Scenario: Copy of a copy
- **WHEN** "Shop (copy)" exists and the user duplicates "Shop" or "Shop (copy)"
- **THEN** the new copy is named "Shop (copy 2)"

#### Scenario: Long name
- **WHEN** the user duplicates an account whose name is 60 characters long
- **THEN** the copy's name is at most 60 characters, ends with " (copy)", and " (copy)" stays visible when the sidebar shortens the name
