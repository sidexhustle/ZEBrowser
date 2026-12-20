## ADDED Requirements

### Requirement: Notification preferences control website notifications
The system SHALL allow websites to show desktop notifications only when the website has the user's permission, the app-wide setting "Show notifications from websites" is on and the account is set to "Badge and pop-ups"; otherwise notification requests SHALL be denied without asking and earlier permission SHALL not apply.

#### Scenario: Badge only
- **WHEN** a website was allowed to show notifications and its account is set to "Badge only, no pop-ups"
- **THEN** the website's notification permission is reported as denied

#### Scenario: App-wide switch off
- **WHEN** "Show notifications from websites" is turned off
- **THEN** no website in any account may show notifications
