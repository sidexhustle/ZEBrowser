# Proposal

## Why

Three gaps found during verification (GitHub issues #56, #37 and #49):

- A damaged settings database stopped the app with an error and no way back except manual work
  (#56: "restore the last good copy instead of starting empty").
- "Badge only, no pop-ups", "Off" and the app-wide "Show notifications from websites" switch did
  not stop websites that had permission from showing desktop notifications (#37).
- REQUIREMENTS 14 (the app itself contacts no servers except for filter lists and the manual
  update check) was not verified, and the ad-block engine fetched redirect resources from GitHub
  even in tests (#49).

## What Changes

- Verified automatic copies of the settings database; at start-up a damaged (or missing) database
  leads to a choice between restoring the newest copy that loads completely, starting with empty
  settings, or quitting. Damaged files are kept. Login-data removals are never replayed for
  existing accounts.
- Notification permission is denied unless the app-wide switch is on and the account is set to
  "Badge and pop-ups" (renamed from "Show unread badge").
- A network-log security test; tests use local filter lists only.
- Out of scope: clicking a notification to open the account (#37 remains open for that).

## Capabilities

### Modified Capabilities
- `data-storage`: recovery from a damaged or missing settings database.
- `site-permissions`: notification preferences control website notifications.
- `app-security`: no network traffic of the app's own beyond filter lists.
