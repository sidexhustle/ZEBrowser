## ADDED Requirements

### Requirement: Trusted update source and safe replacement
The system SHALL accept update metadata and files only from the configured official repository,
validate version/platform/architecture and integrity, and reject unsafe archives before extraction
or program replacement. Websites SHALL NOT supply update paths, executables, arguments or sources.

#### Scenario: Untrusted archive
- **WHEN** an update archive contains traversal, links, unexpected roots or personal data
- **THEN** the update is refused without changing the installed application
