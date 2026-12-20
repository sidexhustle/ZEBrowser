## MODIFIED Requirements

### Requirement: No network traffic of the app's own
The system SHALL NOT contact any server by itself except to download ad-block filter lists and their redirect resources, the update check the user starts, and an image the user asks to download from a link; all other traffic SHALL come from websites the user opens.

#### Scenario: Recorded session
- **WHEN** a whole session is recorded with Chromium's network log in test mode (local filter lists), including typing misspelled words and opening Settings
- **THEN** no server other than the local test site was contacted

## ADDED Requirements

### Requirement: Safe image downloads
An image download the user starts SHALL carry no cookies or login of any account, SHALL only reach web addresses on the internet (not this computer or the local network, checked again on every redirect), SHALL stop after 15 seconds or 5 MB, and SHALL accept only PNG, JPEG, GIF, WebP or ICO images of at most 4096×4096 pixels, recognised by their content.

#### Scenario: Local address
- **WHEN** the user pastes a link to a local network address, or a link that redirects there
- **THEN** nothing is downloaded from that address and the reason is shown

#### Scenario: Not an image
- **WHEN** the link returns a web page or an SVG file
- **THEN** it is refused and nothing is kept
