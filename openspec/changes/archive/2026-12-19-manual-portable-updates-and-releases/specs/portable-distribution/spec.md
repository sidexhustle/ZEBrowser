## ADDED Requirements

### Requirement: Manual update check
The system SHALL check the official repository's published stable GitHub Releases only when the
user chooses Check for updates. It SHALL distinguish a newer release, an up-to-date app, no
published release, and a failed check. It SHALL NOT perform update network requests at startup
or on a timer.

#### Scenario: No releases
- **WHEN** the owner checks and no published release exists
- **THEN** the application explains that no release has been published

#### Scenario: Offline
- **WHEN** a manual check fails because the network is unavailable
- **THEN** an error and retry action are shown and the application remains unchanged

### Requirement: Verified one-click portable update
The system SHALL offer installation only for a newer compatible portable Windows release,
verify its size and checksum before replacement, shut down gracefully, preserve personal data,
retain recoverable previous program files, and restart. Failed download, validation or
replacement SHALL NOT destroy existing application files or personal data.

#### Scenario: Successful update
- **WHEN** the user chooses to install an available compatible release
- **THEN** the new application starts with the same accounts, configuration and website data

#### Scenario: Damaged download
- **WHEN** an update file does not match the expected checksum
- **THEN** the update is refused before any installed program files are replaced

### Requirement: Reproducible owner-gated release process
The system SHALL produce checksums and versioned release metadata for the portable artifact and
provide a documented verification, tagging and publication checklist. Publication SHALL require
owner acceptance and an approved source commit; merged pull requests alone SHALL NOT mark features
released.

#### Scenario: Prepare a release
- **WHEN** an agent prepares a portable release
- **THEN** metadata matches the actual artifact, verification evidence is recorded, and publication
  remains gated on owner approval
