## ADDED Requirements

### Requirement: Account-labelled desktop notifications
The system SHALL label website notifications with their account and SHALL route a notification
click to that account without an intermediate picker, restoring the window and waking the
account if necessary. When the originating tab still exists it SHALL be selected. Notifications
from removed accounts SHALL NOT recreate those accounts or access another account.

#### Scenario: Another account is active
- **WHEN** the user clicks a notification belonging to a different configured account
- **THEN** that account becomes active and its originating tab is shown

#### Scenario: Sleeping account
- **WHEN** the user clicks a notification from a sleeping account
- **THEN** the account wakes in its own persistent session and the window comes forward

#### Scenario: Account deleted
- **WHEN** the account associated with an old notification has been deleted
- **THEN** the notification cannot activate another account or restore the deleted account

### Requirement: Notification delivery respects current permission
The system SHALL recheck notification permissions and preferences at delivery and SHALL stop
pending notifications when the account is removed, permission is revoked, or pop-ups are disabled.
Failures SHALL be reported without recording notification bodies or website credentials in logs.

#### Scenario: Permission revoked
- **WHEN** a previously allowed website tries to notify after its permission is revoked
- **THEN** no desktop notification is shown
