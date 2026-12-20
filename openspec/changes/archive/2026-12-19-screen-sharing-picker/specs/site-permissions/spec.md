## ADDED Requirements

### Requirement: Screen sharing with a picker
When a website asks to share the screen, the system SHALL show a picker naming the website and the
account, with the screens and windows that can be shared, and SHALL share nothing unless the user
chooses one of the offered sources. The answer SHALL NOT be remembered. Cancelling SHALL deny the
request the way Chrome does (`NotAllowedError`). A page that shares its screen SHALL protect its
account from automatic sleeping until it navigates away or closes.

#### Scenario: Cancel
- **WHEN** the user cancels the screen picker
- **THEN** the website's request fails with NotAllowedError and nothing is shared

#### Scenario: Share a screen
- **WHEN** the user chooses a screen in the picker and confirms
- **THEN** the website receives a video stream of that screen

#### Scenario: Unknown source
- **WHEN** a choice names a screen or window that was not offered for this request
- **THEN** nothing is shared and the request is denied
