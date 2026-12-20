## ADDED Requirements

### Requirement: Icon file and desktop shortcut
The portable app SHALL place `ZE Browser.ico` next to Start.bat, SHALL create on request a desktop shortcut with its icon that starts this portable copy directly, and its updater SHALL accept and keep `ZE Browser.ico` with the other files next to Start.bat.

#### Scenario: First start
- **WHEN** the portable app starts
- **THEN** `ZE Browser.ico`, identical to the app icon, is next to Start.bat

#### Scenario: Desktop shortcut
- **WHEN** the user chooses Create desktop shortcut
- **THEN** a "ZE Browser" shortcut with the ZE icon that starts this copy is on the desktop, replacing an earlier one

#### Scenario: Update with the icon
- **WHEN** an update archive contains `ZE Browser.ico` next to Start.bat
- **THEN** the update is accepted and the icon next to Start.bat is replaced
