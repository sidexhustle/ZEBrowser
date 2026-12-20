## MODIFIED Requirements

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
