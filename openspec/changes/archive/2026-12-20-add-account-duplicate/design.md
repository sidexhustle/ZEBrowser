# Design

## Context

- `WorkspaceService` (modules) owns groups, accounts and sessions in memory and saves them through
  the `WorkspaceRepository` port, about 400 ms after a change, in one SQLite transaction.
  Array order of accounts is their display order within a group.
- Each account's login data lives in the Chromium partition `persist:<accountId>`; a new account
  id therefore always gets an empty session (REQUIREMENTS 6).
- Remembered permission answers live in `site_permissions` (foreign key to `accounts`), cached by
  `PermissionStore` (infrastructure). Permission handlers read the store on every request.
- Saved passwords (`saved_logins`) are keyed by account id; nothing has to be done to not copy them.
- The account form accepts names of at most 60 characters (IPC and backups allow 120).

## Goals / Non-Goals

**Goals:** one menu click creates a complete, persistent copy; pure rules (name, colour,
placement) shared by the desktop app and the browser mock mode; no change to data formats.

**Non-Goals:** copying any part of the login session; a confirmation or edit dialog; making the
account save and the permission copy a single SQLite transaction (see Risks).

## Decisions

1. **Pure copy rules in `src/core/domain/account-copy.ts`.** `copyName` (strip a trailing
   " (copy)"/" (copy N)", first free "base (copy)" / "base (copy N)" compared case-insensitively
   with all account names, base shortened by UTF-16 units without splitting surrogate pairs so the
   result fits `ACCOUNT_NAME_MAX` = 60), `nextFreeColor` (cyclic from the original's colour, first
   colour unused in the group, else simply the next colour) and `accountCopy`. Placement is
   `insertAccountAfter` in `ordering.ts`: directly after the original.
   *Alternative:* place after the original and earlier copies of it, so repeated copies keep
   ascending numbers — rejected: lineage guessed from names misfires on renamed or unrelated
   accounts.
2. **`WorkspaceService.duplicateAccount`** reuses the tail of `addAccount` (new session with the
   home tab, activate, wake, commit) through a private `openNewAccount`, so a copy behaves exactly
   like a newly added account.
3. **Permissions are copied in the command handler** (`main.ts`): `duplicateAccount` →
   `saveIfDirty()` (the rows reference the saved account) → `PermissionStore.copyAccount(from, to)`
   (one transaction; the cache is updated only after it succeeded; a conflicting row fails instead
   of being skipped). Both stay synchronous in one handler, so no page of the copy can ask before
   the answers exist. *Alternative:* a port in `WorkspaceService` for permissions — rejected:
   permissions are infrastructure and the service must stay platform-independent.
4. **`(copy)` stays visible** when a name is shortened: `splitNameForTruncation` treats a trailing
   " (copy)"/" (copy N)" like the existing short suffixes. Pictures hide the account colour while
   inactive, so the name must tell the two apart (REQUIREMENTS 9).
5. **Contract:** `account:duplicate { accountId }` → `{ accountId }`; not in `TAB_WINDOW_COMMANDS`.

## Risks / Trade-offs

- [Account saved but permission copy fails (disk error)] → the copy is kept, the failure is
  logged and a notice says websites will ask again; no other data is touched.
- [Copied allow answers apply before the user signs in to the copy] → intended by the owner; the
  app-wide and per-account notification switches and all page checks still apply.
- [Repeated copies of the same original appear newest first] → accepted; duplicating the newest
  copy instead keeps ascending order, and accounts can be reordered.
