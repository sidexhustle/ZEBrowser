# account-management Specification

## Purpose

Lets the user create, recognise, organise and remove the website accounts shown in the sidebar.

## Requirements

### Requirement: Create an account for any website
The system SHALL create an account from a name and a home page address of any website, detect known websites from the address, place it in the chosen group (or a new default group when none exists), make it active and open its home page.

#### Scenario: First account
- **WHEN** the user adds the first account with name "Personal" and address "facebook.com"
- **THEN** a group is created, the account appears in the sidebar as active and its page opens at https://facebook.com/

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
