# Spec Delta

## Purpose

Delivers ZE Browser as a portable Windows folder that can be built, started, updated and closed safely.

## ADDED Requirements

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
