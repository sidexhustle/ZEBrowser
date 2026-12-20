## REMOVED Requirements

### Requirement: Screen sharing with a picker
**Reason**: Electron 45 cannot restrict legacy `chromeMediaSource` desktop capture once screen capture is allowed, so the user's choice in a picker could be bypassed.
**Migration**: Use Chrome or Edge for video calls that need screen sharing.

## ADDED Requirements

### Requirement: Screen capture is refused
The system SHALL refuse every request of a website to capture the screen, a window or a tab —
through `getDisplayMedia()` or legacy `getUserMedia` desktop capture — without asking and without
showing anything that could be mistaken for consent.

#### Scenario: getDisplayMedia
- **WHEN** a website calls `getDisplayMedia()`
- **THEN** the request fails and nothing is captured

#### Scenario: Legacy desktop capture
- **WHEN** a website calls `getUserMedia` with `chromeMediaSource: 'desktop'` constraints
- **THEN** the request fails and nothing is captured
