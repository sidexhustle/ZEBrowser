# site-permissions Specification

## Purpose

Makes sure websites only use powerful features or open other applications when the user agrees.

## Requirements

### Requirement: Ask before granting permissions
The system SHALL deny website permission requests by default and SHALL ask the user, per account and website, before allowing notifications, camera, microphone, location or clipboard reading; other device access SHALL be denied.

#### Scenario: Block
- **WHEN** a website asks to show notifications and the user chooses Block
- **THEN** the website receives "denied"

### Requirement: Remembered and revocable answers
The system SHALL remember an answer when the user asks it to, separately for each account and website, and SHALL list remembered answers in Settings where they can be removed.

#### Scenario: Remembered after restart
- **WHEN** the user allowed notifications with "Remember" and restarts the app
- **THEN** the website receives "granted" without asking again

### Requirement: Links to other applications
The system SHALL ask before handing a link with a non-web scheme (such as mailto: or tel:) to Windows and SHALL refuse protocols known to be dangerous without asking.

#### Scenario: Mail link
- **WHEN** a page opens a mailto: link
- **THEN** the user is asked whether to open it in another application

#### Scenario: Dangerous protocol
- **WHEN** a page opens an ms-msdt: link
- **THEN** nothing is opened and the user is not asked

### Requirement: Notification preferences control website notifications
The system SHALL allow websites to show desktop notifications only when the website has the user's permission, the app-wide setting "Show notifications from websites" is on and the account is set to "Badge and pop-ups"; otherwise notification requests SHALL be denied without asking and earlier permission SHALL not apply.

#### Scenario: Badge only
- **WHEN** a website was allowed to show notifications and its account is set to "Badge only, no pop-ups"
- **THEN** the website's notification permission is reported as denied

#### Scenario: App-wide switch off
- **WHEN** "Show notifications from websites" is turned off
- **THEN** no website in any account may show notifications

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

### Requirement: Camera and microphone are separate permissions
The system SHALL ask for, remember and revoke camera and microphone separately for each account
and website. A request SHALL be allowed from a remembered answer only if every requested device was
allowed, and SHALL be denied if any requested device was denied; otherwise the user is asked.

#### Scenario: Microphone allowed
- **WHEN** the user allowed the microphone for a website and the website later asks for the camera
- **THEN** the user is asked again and the camera is not allowed automatically

#### Scenario: Remembered per device
- **WHEN** the microphone was allowed and the camera blocked with "Remember"
- **THEN** later microphone requests are allowed and camera requests are denied without asking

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

### Requirement: A duplicated account starts with the original's remembered answers
The system SHALL copy every remembered permission answer of an account — allowed and blocked, per website and permission — to its copy when the user duplicates it (owner decision 2026-12-20). Afterwards the answers of the two accounts SHALL be remembered and revocable separately. Answers that were not remembered and pending questions SHALL NOT be copied.

#### Scenario: Allowed answer
- **WHEN** notifications were allowed with "Remember" for a website in an account and the user duplicates the account
- **THEN** the website receives "granted" in the copy without asking

#### Scenario: Blocked answer
- **WHEN** the camera was blocked with "Remember" for a website in an account and the user duplicates the account
- **THEN** camera requests of that website in the copy are denied without asking

#### Scenario: Revoked separately
- **WHEN** the user removes a remembered answer of the copy in Settings
- **THEN** the original keeps its answer

#### Scenario: Copy could not be stored
- **WHEN** the answers cannot be stored for the copy
- **THEN** the copy is still created without them and the user is told that websites will ask again
