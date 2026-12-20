## ADDED Requirements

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
