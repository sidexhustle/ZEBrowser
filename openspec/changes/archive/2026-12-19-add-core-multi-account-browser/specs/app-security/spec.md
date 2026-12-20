# Spec Delta

## Purpose

Protects the computer, the app and every account from untrusted website content.

## ADDED Requirements

### Requirement: Sandboxed web pages
The system SHALL run every web page and popup sandboxed, with context isolation and without Node.js or access to the app's bridge.

#### Scenario: No Node.js in pages
- **WHEN** a page checks for require, process or the app bridge
- **THEN** none of them exist

### Requirement: Protected app interface
The system SHALL serve its own interface from a private origin with a strict content security policy, SHALL not let it navigate away or open windows, and SHALL accept commands only from that interface with validated input.

#### Scenario: Injected script
- **WHEN** an inline or remote script is injected into the app interface
- **THEN** it does not run

#### Scenario: Malformed command
- **WHEN** a command with an invalid account identifier is sent
- **THEN** it is rejected

### Requirement: No local files from websites
The system SHALL prevent web pages and the address bar from opening local files.

#### Scenario: file:// navigation
- **WHEN** a page tries to navigate to a file:// address
- **THEN** the navigation is blocked and the page stays where it was
