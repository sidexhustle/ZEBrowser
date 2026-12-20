# Spec Delta

## Purpose

Lets the user move or restore the ZE Browser configuration as a single file without ever including logins.

## ADDED Requirements

### Requirement: Export configuration
The system SHALL export groups, accounts (names, order, home pages, colours, pictures, icons) and settings to one versioned file that never contains cookies, logins, passwords or history.

#### Scenario: Export
- **WHEN** the user exports the configuration
- **THEN** the file lists all accounts and contains no website data

### Requirement: Import with preview and confirmation
The system SHALL validate an import file, explain problems, preview its contents (including which accounts stay signed in and which are removed with their logins), require confirmation, save a copy of the current configuration first and apply the import in one step.

#### Scenario: Invalid file
- **WHEN** the user chooses a damaged or foreign file
- **THEN** the reasons are listed and nothing changes

#### Scenario: Confirmed import
- **WHEN** the user confirms an import that keeps account A and drops account B
- **THEN** A stays signed in, B and its login data are removed, and a copy of the previous configuration exists in the backups folder

### Requirement: Compatibility of backup files
The system SHALL import files of every released format version, fill settings missing in older files with defaults, and refuse files of newer versions with a clear message.

#### Scenario: Newer format
- **WHEN** the user imports a file written by a newer version
- **THEN** the import is refused and the message asks to update the app
