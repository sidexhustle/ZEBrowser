## ADDED Requirements

### Requirement: No network traffic of the app's own
The system SHALL NOT contact any server by itself except to download ad-block filter lists and their redirect resources (and, when implemented, the update check the user starts); all other traffic SHALL come from websites the user opens.

#### Scenario: Recorded session
- **WHEN** a whole session is recorded with Chromium's network log in test mode (local filter lists), including typing misspelled words and opening Settings
- **THEN** no server other than the local test site was contacted
