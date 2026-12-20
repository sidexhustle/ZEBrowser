## ADDED Requirements

### Requirement: Restricted website notification bridge
The system SHALL accept only bounded notification messages from registered account main frames.
Account and origin SHALL be derived from trusted Electron sender
information, never supplied by website payloads. Remote content SHALL retain sandboxing and
context isolation and SHALL NOT gain access to application commands, files or arbitrary IPC.

#### Scenario: Spoofed account
- **WHEN** a website sends a notification message claiming another account or an arbitrary path
- **THEN** the message is refused and cannot affect that account or the filesystem
