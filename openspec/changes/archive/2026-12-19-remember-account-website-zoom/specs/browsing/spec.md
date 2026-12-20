## ADDED Requirements

### Requirement: Remember website zoom within each account
The system SHALL remember zoom per website hostname within each account, restore it on navigation,
waking and restart, and provide keyboard, Ctrl+wheel and toolbar controls with the same behaviour.
Reset SHALL remove the saved preference and restore 100 percent. Paths, queries and credentials
SHALL NOT be stored as zoom preferences.

#### Scenario: Independent accounts
- **WHEN** two accounts use the same website at different zoom levels
- **THEN** each account keeps its own level, including after restart

#### Scenario: Another website
- **WHEN** an account navigates to another hostname without a saved level
- **THEN** that website uses 100 percent without changing the first website's preference

#### Scenario: Reset
- **WHEN** the user resets zoom and restarts the application
- **THEN** the website continues to use 100 percent
