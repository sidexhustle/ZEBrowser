## ADDED Requirements

### Requirement: Recovery from a damaged settings database
The system SHALL keep verified automatic copies of the settings database and, when SQLite reports the database as damaged or the database is missing while copies exist, SHALL let the user restore the newest copy that opens and loads completely, start with empty settings, or quit, and SHALL keep the damaged files. The system SHALL NOT replace the database because of locks, input/output errors, a newer schema or loading errors that are not damage.

#### Scenario: Restore the newest usable copy
- **WHEN** the settings database is damaged and automatic copies exist
- **THEN** the user is offered the newest copy that loads completely, with its date and number of accounts and groups
- **AND** after restoring, the accounts of that copy are back and still signed in, and the damaged file is kept in the backups folder

#### Scenario: Damaged copies are skipped
- **WHEN** the newest copy is damaged as well
- **THEN** the next older copy that loads completely is offered instead

#### Scenario: No usable copy
- **WHEN** the database is damaged and no copy can be loaded
- **THEN** the user can start with empty settings, with the damaged file kept, or quit

#### Scenario: Missing settings file
- **WHEN** the settings file is missing or empty and automatic copies exist
- **THEN** the user is asked before the app starts with empty settings

### Requirement: Login data of existing accounts is never removed
The system SHALL only remove login data of deleted accounts and SHALL NOT remove the login data of an account that exists in the loaded settings, including after a copy has been restored.

#### Scenario: Restored copy lists a pending removal
- **WHEN** a restored copy lists login data still to be removed
- **THEN** that list is not replayed
