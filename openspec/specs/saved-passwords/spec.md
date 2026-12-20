# saved-passwords Specification

## Purpose

Saves website passwords per account and exact website after the user agrees, fills them only when the user asks in the app's toolbar, and keeps them encrypted for the Windows user.

## Requirements

### Requirement: Offer to save a password after a sign-in
The system SHALL, after the user submits a sign-in with a password in the main page of an account on an HTTPS website, ask whether to save the password for that account, website and username, or to update a different saved one, and SHALL save nothing without an answer or while the offer is switched off.

#### Scenario: Save after a sign-in
- **WHEN** the user signs in on a website and chooses Save password
- **THEN** the password is saved for this account and exactly this website

#### Scenario: Changed password
- **WHEN** the user signs in with a different password for a saved username
- **THEN** the system offers to update the saved password

#### Scenario: Declined or switched off
- **WHEN** the user chooses Not now, or Offer to save passwords is off
- **THEN** nothing is saved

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

### Requirement: Page scripts and frames cannot save or fill
The system SHALL ignore events created by page scripts and sign-in forms inside frames, and SHALL NOT expose any saved-password interface to page scripts.

#### Scenario: Faked sign-in
- **WHEN** a page script fills a form and dispatches its own submit or key events
- **THEN** nothing is offered or saved

### Requirement: Encrypted storage and management
The system SHALL store saved passwords encrypted for the current Windows user, list them per account in Settings, show or copy a password only when the user asks and hide it again after 30 seconds, let the user delete them and switch the offer off, remove them with their account, and keep them when the account's website data is cleared.

#### Scenario: Restart
- **WHEN** the app restarts
- **THEN** saved passwords can still be filled

#### Scenario: Data folder copied to another computer
- **WHEN** saved passwords were encrypted on another computer or for another Windows user
- **THEN** they are listed as unreadable and an import of a protected export replaces them

#### Scenario: Show a password
- **WHEN** the user chooses Show for a saved password in Settings or in the key menu
- **THEN** the password is shown until the user hides it, the view closes or 30 seconds pass
