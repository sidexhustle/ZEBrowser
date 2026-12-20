# account-management Specification

## Purpose

Lets the user create, recognise, organise and remove the website accounts shown in the sidebar.

## Requirements

### Requirement: Create an account for any website
The system SHALL create an account from a name and a home page address of any website, detect known websites from the address, place it in the chosen group (or a new default group when none exists), make it active and open its home page.

#### Scenario: First account
- **WHEN** the user adds the first account with name "Personal" and address "example.com"
- **THEN** a group is created, the account appears in the sidebar as active and its page opens at https://example.com/

#### Scenario: Invalid address
- **WHEN** the user enters an address that is not a web address
- **THEN** the account is not created and the reason is explained

### Requirement: Edit an account without losing its login
The system SHALL let the user change name, home page, colour, picture, website icon, group, notification mode and never-sleep setting while the account stays signed in.

#### Scenario: Rename
- **WHEN** the user renames an account and saves
- **THEN** the sidebar and toolbar show the new name and the account remains signed in

### Requirement: Groups and ordering
The system SHALL show accounts in user-defined groups that can be created, renamed, collapsed, reordered and deleted, and SHALL let the user move accounts between groups and up or down within a group.

#### Scenario: Delete a group and keep its accounts
- **WHEN** the user deletes a group and chooses to move its accounts to another group
- **THEN** the accounts appear at the end of the chosen group and no login data is deleted

#### Scenario: Delete a group with its accounts
- **WHEN** the user deletes a group together with its accounts
- **THEN** those accounts and their local login data are removed

### Requirement: Delete an account with its local data
The system SHALL ask for confirmation, explain that the website account itself is not deleted, remove the account, activate a neighbouring account and delete the account's local login data no later than the next start.

#### Scenario: Delete
- **WHEN** the user confirms deleting an account
- **THEN** it disappears from the sidebar, other accounts stay signed in, and after the next start its login-data folder no longer exists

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

### Requirement: Account picture from a link
The system SHALL let the user use an image from a link as an account picture: the image is downloaded only when the user asks, cut to a square and kept only when the account is saved.

#### Scenario: Picture from a link
- **WHEN** the user chooses "Image from link…" in the account form, pastes an image link, chooses Use and saves
- **THEN** the account shows that picture in the sidebar

#### Scenario: Not an image
- **WHEN** the link does not lead to a supported image
- **THEN** the reason is shown and the picture does not change
