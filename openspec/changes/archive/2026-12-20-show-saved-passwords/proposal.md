# Proposal

## Why

Owner request (2026-12-20, #81): "In the Passwords tab I also want to see the password (it shows
only the account name), and the same in the button beside the adblock button" (the key menu).

## What Changes

- Settings › Passwords: an eye button shows or hides each saved password; a copy button copies it.
- The key menu in the toolbar: an eye button next to *Fill …* shows the password inside the menu
  without closing it or filling.
- A shown password hides itself after 30 seconds, by Hide, when the menu closes or Settings is
  left. The UI reads it on request with the new command `logins:reveal` (app UI only); the pushed
  state never contains passwords. Passwords saved on another computer cannot be shown.

## Capabilities

### Modified Capabilities
- `saved-passwords`: management shows and copies passwords on request.
