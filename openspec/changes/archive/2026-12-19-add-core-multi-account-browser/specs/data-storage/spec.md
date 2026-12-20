# Spec Delta

## Purpose

Keeps personal data local, separate from the program files, and safe across upgrades and failures.

## ADDED Requirements

### Requirement: Separate data folder
The system SHALL keep all personal data in a data folder next to the portable program folder (development and automated tests use separate folders) and SHALL explain the problem when that folder cannot be written.

#### Scenario: Read-only location
- **WHEN** the app is started from a folder where it cannot create files
- **THEN** it explains where it needs to write and does not start

### Requirement: Safe upgrades
The system SHALL copy the database to the backups folder before upgrading it, SHALL apply each upgrade step completely or not at all, and SHALL never modify a database written by a newer version.

#### Scenario: Failed upgrade
- **WHEN** an upgrade step fails
- **THEN** the data is unchanged and the start-up error explains it

#### Scenario: Newer database
- **WHEN** the data folder was used by a newer version
- **THEN** the app does not change it and asks the user to use that version or newer

### Requirement: Atomic saves
The system SHALL save the workspace in one transaction so an interruption never leaves partially saved configuration, and SHALL keep remembered website permissions when accounts are saved again.

#### Scenario: Re-save keeps permissions
- **WHEN** account details are saved again
- **THEN** the account's remembered website permissions are unchanged
