# configuration-backup Specification

## Purpose

Lets the user move or restore the ZE Browser configuration — with account pictures and, protected by a file password, saved passwords — as a single file, never including cookies or website data.

## Requirements

### Requirement: Export configuration
The system SHALL export groups, accounts (names, order, home pages, colours, pictures, icons, options) and settings to one versioned file that never contains cookies, website data or history, and SHALL include saved passwords only when the user chooses so, encrypted with a file password of at least 10 characters.

#### Scenario: Export
- **WHEN** the user exports the configuration
- **THEN** the file lists all accounts with their pictures and contains no website data

#### Scenario: Export with saved passwords
- **WHEN** the user includes saved passwords and enters a file password twice
- **THEN** the file contains the passwords only in encrypted form

### Requirement: Import with preview and confirmation
The system SHALL validate an import file, explain problems, preview its contents (accounts kept signed in, accounts removed with their logins, protected saved passwords), require confirmation, save a copy of the current configuration first, apply the import in one step, and refuse a confirmation when the accounts changed after the preview.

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
The system SHALL import files of every released format version (1 and 2), also with a byte order mark, fill settings missing in older files with defaults, and refuse files of newer versions with a clear message.

#### Scenario: Newer format
- **WHEN** the user imports a file written by a newer version
- **THEN** the import is refused and the message asks to update the app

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
