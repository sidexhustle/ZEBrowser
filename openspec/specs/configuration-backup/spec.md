# configuration-backup Specification

## Purpose

Lets the user move or restore the ZE Browser configuration — with account pictures and, protected by a file password, saved passwords — as a single file, never including cookies or website data.

## Requirements

### Requirement: Export configuration
The system SHALL export groups, accounts, settings, bookmarks, open tabs and website permissions to one versioned file without cookies, website storage, history, zoom levels, window position or downloads, and SHALL include saved passwords only when the user chooses so, encrypted with a file password of at least 10 characters.

#### Scenario: Export
- **WHEN** the user exports the configuration
- **THEN** the file lists all accounts with their pictures and contains no website data

#### Scenario: Export with saved passwords
- **WHEN** the user includes saved passwords and enters a file password twice
- **THEN** the file contains the passwords only in encrypted form

#### Scenario: Everything but website data
- **WHEN** the user exports with bookmarks, open tabs and remembered permissions
- **THEN** the file contains the bookmarks with their icons, the tabs of each account and the permission answers, and the backup screen lists cookies, website storage, zoom levels, window position and downloads as not exported

### Requirement: Import with preview and confirmation
The system SHALL validate an import file, explain problems, preview its contents (accounts kept signed in, accounts removed with their logins, protected saved passwords, bookmarks, open tabs, website permissions), require confirmation, save a copy of the current data first, apply the import, and refuse a confirmation when the accounts changed after the preview.

#### Scenario: Invalid file
- **WHEN** the user chooses a damaged or foreign file
- **THEN** the reasons are listed and nothing changes

#### Scenario: Confirmed import
- **WHEN** the user confirms an import that keeps account A and drops account B
- **THEN** A stays signed in, B and its login data are removed, and a copy of the previous configuration exists in the backups folder

#### Scenario: Accounts changed after the preview
- **WHEN** an account is added or removed between the preview and the confirmation
- **THEN** the import is refused and the user chooses the file again

### Requirement: Compatibility of backup files
The system SHALL import files of every released format version (1 and 2, with or without bookmarks, tabs and permissions), also with a byte order mark, fill settings missing in older files with defaults, and refuse files of newer versions with a clear message.

#### Scenario: Newer format
- **WHEN** the user imports a file written by a newer version
- **THEN** the import is refused and the message asks to update the app

#### Scenario: Older file without bookmarks
- **WHEN** the user imports a file written before 1.7.0
- **THEN** the accounts and settings are imported and the current bookmarks, tabs and permissions stay as they are

### Requirement: Protected saved passwords in an import
The system SHALL decrypt protected saved passwords before changing anything, change nothing when the file password is wrong or the protected part was changed, let the user import without them, and keep a password already saved on this computer for the same account, website and username.

#### Scenario: Wrong file password
- **WHEN** the user imports a file with saved passwords and enters a wrong file password
- **THEN** an error is shown and nothing is imported

#### Scenario: New computer
- **WHEN** the user imports such a file on a fresh installation with the right file password
- **THEN** the accounts appear with their pictures and settings, and their saved passwords can be filled

#### Scenario: Password already saved here
- **WHEN** the file has another password for an account, website and username saved on this computer
- **THEN** the password saved on this computer is kept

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
