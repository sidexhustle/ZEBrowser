## MODIFIED Requirements

### Requirement: Protected app interface
The system SHALL serve its own interface from a private origin with a strict content security policy, SHALL not let it navigate away or open windows, and SHALL accept commands only from that interface with validated input. The interface of a tab window SHALL be limited to a fixed set of commands acting on its own tab.

#### Scenario: Injected script
- **WHEN** an inline or remote script is injected into the app interface
- **THEN** it does not run

#### Scenario: Malformed command
- **WHEN** a command with an invalid account identifier is sent
- **THEN** it is rejected

#### Scenario: Tab window commands
- **WHEN** the interface of a tab window sends a command outside its fixed set, or one naming another tab
- **THEN** it is rejected and nothing changes
