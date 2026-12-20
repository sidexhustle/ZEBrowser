## MODIFIED Requirements

### Requirement: Fill only on request for the same account and website
The system SHALL fill a saved password only when the user chooses it in the app's toolbar for the page shown — the active tab in the main window, or the tab shown in a tab window from that window's toolbar — and only into a page of the same account on exactly the website origin where it was saved.

#### Scenario: Fill
- **WHEN** a sign-in form is shown and the user chooses Fill for a saved login in the toolbar
- **THEN** the username and password are filled and the website notices them like typing

#### Scenario: Fill in a tab window
- **WHEN** a sign-in form is shown in a tab window and the user chooses Fill in that window's toolbar
- **THEN** the username and password are filled into that window's page

#### Scenario: Other account or website
- **WHEN** a page of another account or of another website is shown
- **THEN** the saved password is neither offered nor given to it
