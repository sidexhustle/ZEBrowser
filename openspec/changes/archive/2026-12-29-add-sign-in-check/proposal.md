# Proposal

## Why

Owner request (2026-12-25, #114): "A button to check if account currently not login" — "When click,
it show all accounts that not login." — "Put it in the setting." With dozens of accounts, the owner
otherwise finds an expired login only by opening each account.

## What Changes

- Settings › Manage accounts gets **Show accounts not signed in**. It looks at every account's
  website and lists the accounts that ask to sign in, each with **Open** and **Check again**.
- Accounts for which nothing can be said (offline, server error, too slow, another website) are
  listed separately with the reason. Accounts that did not ask to sign in are only counted; the app
  does not claim that they are signed in.
- New UI commands `signin:check`, `signin:stop`, `signin:open` (main window only) and pushed state
  `signInCheck`. No database, settings or backup-format change; results are kept in memory only.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `account-sessions`: new requirement — find accounts that are not signed in.
- `app-security`: the check the user starts may load the accounts' own websites; hidden pages get nothing.

## Impact

- Code: `src/core/domain/sign-in.ts` (rules), `src/modules/sign-in/` (queue, results),
  `src/infrastructure/browser/sign-in-prober.ts` (hidden pages), permissions and downloads (refused
  for hidden pages), `src/bootstrap/main.ts`, Settings › Manage accounts.
- Docs: REQUIREMENTS 14 and 26, PRODUCT, ARCHITECTURE, SECURITY, CHANGELOG, wiki user guide.

## Out of Scope

- Checking by itself or on a schedule, a mark in the sidebar, signing in automatically.
- Rules for particular websites; reading cookies.
