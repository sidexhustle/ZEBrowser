# Tasks

## 1. Rules and queue

- [x] 1.1 `src/core/domain/sign-in.ts` (labels, addresses, reading a page); verify with unit tests in `tests/unit/sign-in.test.ts`
- [x] 1.2 `SignInCheck` (three at a time, stop, one account again, forget, reconcile); verify with unit tests: a deleted waiting account is never opened, results of changed accounts are dropped

## 2. Desktop app

- [x] 2.1 `SignInProber` (open page or hidden window), refusals in permissions and downloads, commands, state, shutdown; verify with `tests/e2e/sign-in-check.spec.ts` and the command tests in `tests/security`
- [x] 2.2 Settings › Manage accounts: button, progress, lists, Open, Check again; verify with the same end-to-end tests and a look at the real app with 30 accounts

## 3. Documentation

- [x] 3.1 REQUIREMENTS, PRODUCT, ARCHITECTURE, SECURITY, CHANGELOG, HANDOFF, release notes

## 4. Integration

- [x] 4.1 Run `npm run verify:release` and verify it passes
