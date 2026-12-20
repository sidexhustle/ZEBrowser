# Proposal

## Why

Owner request (2026-12-20, #96): "I want duplicate account on the left side bar". The owner keeps
several accounts of the same website; a second one currently needs the whole Add-account form
again (address, group, colour, picture, options). After discussing what a copy should contain, the
owner accepted: copy the setup and the remembered website permissions, give the copy the next free
colour, never copy the login or saved passwords.

## What Changes

- The sidebar account menu (right-click) gets **Duplicate account**.
- The copy has the original's website address, group, website icon, picture or initials, *Never
  sleep* and notification setting, and the original's remembered website permission answers
  (allowed and blocked).
- The copy is named "… (copy)" ("… (copy 2)", … when that name is taken), within the 60 characters
  the account form accepts, gets the next colour not used in its group, and is placed directly
  below the original. "(copy)" stays visible when the sidebar shortens a long name.
- The copy has its own new, empty login session: it starts signed out, without saved passwords,
  tabs or history. It becomes the active account and opens its home page.
- New UI command `account:duplicate` (main window only). No database or backup-format change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `account-management`: new requirement — duplicate an account.
- `site-permissions`: new requirement — a duplicated account starts with the original's remembered answers.

## Impact

- Code: `src/core/domain` (copy name, colour and placement rules; name truncation keeps "(copy)"),
  `src/core/ipc/contract.ts`, `WorkspaceService`, `PermissionStore`, `src/bootstrap/main.ts`,
  renderer workspace stores (desktop and mock), sidebar account menu, account form (shared name limit).
- Data: no schema or backup-format change; remembered answers of the copy are ordinary
  `site_permissions` rows; exports contain the copy like any other account.
- Docs: ARCHITECTURE (contract table), PRODUCT (owner decision), CHANGELOG, wiki user guide.

## Out of Scope

- Copying the login (cookies, storage), saved passwords, open tabs, history or zoom levels.
- Duplicating groups or several accounts at once; a dialog to edit the copy before it is created.
