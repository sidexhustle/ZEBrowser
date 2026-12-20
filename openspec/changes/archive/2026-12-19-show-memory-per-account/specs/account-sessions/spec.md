## ADDED Requirements

### Requirement: Memory use per awake account
The system SHALL show, on request in Settings › Performance, the memory used by each awake account
(its page, popup and frame processes), by the application's shared processes and in total, and
SHALL let the user put a listed background account to sleep from there. Memory SHALL be measured
only while the user views this information and SHALL NOT be stored or transmitted.

#### Scenario: Awake accounts
- **WHEN** the user opens Settings › Performance while two accounts are awake
- **THEN** both accounts are listed with their memory, together with the shared and total memory

#### Scenario: Put an account to sleep
- **WHEN** the user chooses Sleep for a listed background account
- **THEN** the account sleeps and is no longer listed; the active account cannot be put to sleep
