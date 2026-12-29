## MODIFIED Requirements

### Requirement: No network traffic of the app's own
The system SHALL NOT contact any server by itself except to download ad-block filter lists and their redirect resources, the update check the user starts, an image the user asks to download from a link, and the accounts' own websites when the user starts the check for accounts that are not signed in; all other traffic SHALL come from websites the user opens.

#### Scenario: Recorded session
- **WHEN** a whole session is recorded with Chromium's network log in test mode (local filter lists), including typing misspelled words and opening Settings
- **THEN** no server other than the local test site was contacted

## ADDED Requirements

### Requirement: Hidden pages of the sign-in check
The system SHALL load websites for the sign-in check with the same isolation as other web pages and SHALL refuse them, without asking the user, every permission, notification, download, popup, dialog, passkey request and link to another application. The check SHALL only read the page: it SHALL NOT type, click or send anything.

#### Scenario: Website asks for everything
- **WHEN** a website checked in the background shows an alert, asks for notifications and location, opens a popup and an app link, and looks for passkeys
- **THEN** the user is asked nothing, no window appears and passkeys are unavailable to that page
