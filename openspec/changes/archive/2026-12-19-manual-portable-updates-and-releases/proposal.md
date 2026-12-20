# Proposal

## Why

Issues #61 and #62: updates currently require manually downloading a ZIP, and no repeatable
release checklist exists. The owner wants one-click updates without a backend or automatic checks.

## What Changes

- Provide an explicit Check for updates action in Settings, using this repository's GitHub Releases.
- Download only a validated, newer portable Windows release after the user's action, verify
  integrity, replace program files after graceful shutdown and restart.
- Preserve all personal data and keep recoverable previous program files on update failures.
- Produce checksums and release metadata and document an owner-gated build, tag and release process.
- Do not publish a release, merge `main`, or mark unaccepted features released.

## Capabilities

### Modified Capabilities
- `portable-distribution`: manual in-app updates and reproducible release verification.
- `app-security`: pinned release metadata and verified update files.

## Out of Scope

Automatic checks/downloads, paid signing, installers, a separate update backend, or publishing
without owner acceptance.
