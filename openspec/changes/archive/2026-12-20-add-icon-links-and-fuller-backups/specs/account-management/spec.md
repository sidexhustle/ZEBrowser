## ADDED Requirements

### Requirement: Account picture from a link
The system SHALL let the user use an image from a link as an account picture: the image is downloaded only when the user asks, cut to a square and kept only when the account is saved.

#### Scenario: Picture from a link
- **WHEN** the user chooses "Image from link…" in the account form, pastes an image link, chooses Use and saves
- **THEN** the account shows that picture in the sidebar

#### Scenario: Not an image
- **WHEN** the link does not lead to a supported image
- **THEN** the reason is shown and the picture does not change
