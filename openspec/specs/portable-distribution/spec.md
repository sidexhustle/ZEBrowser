# portable-distribution Specification

## Purpose

Delivers ZE Browser as a portable Windows folder that can be built, started, updated and closed safely.

## Requirements

### Requirement: Portable package
The system SHALL build, with one command from a clean checkout, a portable folder (Start.bat, Update.bat, README, program files) and a ZIP that run without installation or Node.js, including from paths with spaces or non-ASCII characters, and write nothing into the program folder.

#### Scenario: Smoke test
- **WHEN** the ZIP is extracted to a folder named with spaces and non-ASCII characters and started
- **THEN** the window opens, data is created in the data folder next to the program folder and nothing is written into the program folder

### Requirement: Update keeps personal data
The system SHALL replace the program files from a newer portable ZIP while keeping the data folder, keep the previous program files, and restore them if the update fails.

#### Scenario: Update
- **WHEN** the user drags a newer ZIP onto Update.bat while the app is closed
- **THEN** the program files are replaced and the data folder is unchanged

### Requirement: Single instance per data folder
The system SHALL run only one instance per data folder; starting it again SHALL bring the running window to the front.

#### Scenario: Second start
- **WHEN** the app is started while it is already running from the same folder
- **THEN** the running window is focused and the second start exits

### Requirement: Graceful shutdown
The system SHALL save the workspace and window position and write website storage to disk before exiting, also when Windows shuts down.

#### Scenario: Close
- **WHEN** the user closes the window
- **THEN** the latest changes are saved and the app exits cleanly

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

### Requirement: Trusted update addresses
Update checks and downloads SHALL follow GitHub's redirects to its download servers and SHALL
contact only the fixed release API, downloads of the official repository's releases and GitHub's
download CDN, over HTTPS; every redirect hop SHALL be checked before it is contacted.

#### Scenario: Download through GitHub's CDN
- **WHEN** GitHub answers a release download with a redirect to its download CDN
- **THEN** the updater follows the redirect and downloads the release

#### Scenario: Untrusted redirect
- **WHEN** a release request redirects to any other address
- **THEN** that address is not contacted and the check reports an untrusted source

### Requirement: Update downloads tolerate slow connections
An update download SHALL continue for as long as data keeps arriving and SHALL stop only after
60 seconds without any data, explaining that the user can try again or update with Update.bat.

#### Scenario: Slow connection
- **WHEN** a download takes many minutes but data keeps arriving
- **THEN** it continues until the release is complete and verified

#### Scenario: Stalled download
- **WHEN** no data arrives for 60 seconds
- **THEN** the download stops, no program files are replaced, and the message suggests trying again or Update.bat

### Requirement: Icon file and desktop shortcut
The portable app SHALL place `ZE Browser.ico` next to Start.bat, SHALL create on request a desktop shortcut with its icon that starts this portable copy directly, and its updater SHALL accept and keep `ZE Browser.ico` with the other files next to Start.bat.

#### Scenario: First start
- **WHEN** the portable app starts
- **THEN** `ZE Browser.ico`, identical to the app icon, is next to Start.bat

#### Scenario: Desktop shortcut
- **WHEN** the user chooses Create desktop shortcut
- **THEN** a "ZE Browser" shortcut with the ZE icon that starts this copy is on the desktop, replacing an earlier one

#### Scenario: Update with the icon
- **WHEN** an update archive contains `ZE Browser.ico` next to Start.bat
- **THEN** the update is accepted and the icon next to Start.bat is replaced
