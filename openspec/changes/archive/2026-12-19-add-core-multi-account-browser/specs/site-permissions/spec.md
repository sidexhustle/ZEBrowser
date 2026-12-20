# Spec Delta

## Purpose

Makes sure websites only use powerful features or open other applications when the user agrees.

## ADDED Requirements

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
