# Tasks

## 1. Copy rules (core)

- [x] 1.1 Add `ACCOUNT_NAME_MAX` (60) to `src/core/domain/types.ts` and use it in the account form's name check; add `src/core/domain/account-copy.ts` (`copyName`, `nextFreeColor`, `accountCopy`) and `insertAccountAfter` in `ordering.ts`; verify with unit tests in `tests/unit/core.test.ts` (first copy, copy of a copy, case-insensitive taken names, 60-character and emoji names, colour fallback when every colour is used)
- [x] 1.2 Keep a trailing " (copy)"/" (copy N)" visible in `splitNameForTruncation`; verify with a unit test

## 2. Workspace and permissions (main process)

- [x] 2.1 `WorkspaceService.duplicateAccount` (shares `openNewAccount` with `addAccount`); verify with a unit test in `tests/unit/workspace-service.test.ts` (placement, copied fields, own name and colour, new session with the home tab, active, original unchanged, unknown account rejected)
- [x] 2.2 `PermissionStore.copyAccount`; verify with an integration test in `tests/integration/database.test.ts` (allowed and blocked answers copied and kept after reloading, original unchanged, copying to an unsaved account fails and changes nothing)
- [x] 2.3 Command `account:duplicate` in the contract (main window only) and its handler in `src/bootstrap/main.ts` (save, copy answers, notice on failure); document it in ARCHITECTURE.md; verify with the security end-to-end test that a tab window cannot send it

## 3. Interface

- [x] 3.1 `duplicateAccount` in `WorkspaceActions`, the desktop store and the mock store; "Duplicate account" in the sidebar account menu; verify with a mock-mode UI test in `tests/ui/prototype.spec.ts`
- [x] 3.2 Verify in the real desktop app with an end-to-end test in `tests/e2e/accounts-sessions.spec.ts`: copy below the original, active, signed out, remembered permission applies without asking, no saved password, own colour, settings copied, unchanged after a restart
- [x] 3.3 Document the behaviour: owner decision in PRODUCT.md, CHANGELOG `[Unreleased]`, user guide on the wiki page

## 4. Integration

- [x] 4.1 Run `npm run verify` (formatting, lint and boundaries, types, unit, integration, end-to-end, UI) and verify it passes

## Workflow follow-up

- Archive the change after verification, then release 1.5.0 following docs/releases/README.md.
