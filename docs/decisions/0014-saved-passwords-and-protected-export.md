# 0014. Saved passwords per account and a protected export

- **Status:** Accepted — owner request 2026-12-19 ([#78], [#79]); details decided by the agent
- **Date:** 2026-12-19
- **Related:** [#77], [#78], [#79]; OpenSpec `add-saved-passwords`; supersedes REQUIREMENTS 13 (no password manager)

## Context

The owner, the only user, asked for saved passwords "because on a new computer I don't want to
type all passwords again", and for an export that "brings all things, even the images I
configured". ZE Browser had no password manager by an earlier decision, and Electron has no
Chromium password manager to reuse. Login cookies are encrypted for the Windows user, so a copied
data folder signs every account out.

## Decision

- Passwords are saved per **account and exact HTTPS origin**, only after the user answers *Save
  password?*, encrypted for the Windows user (safeStorage/DPAPI) in `saved_logins`.
- They are filled **only from the app's toolbar** (key button), never because of an event in the
  page; the main process and the page preload both check the exact origin; frames are ignored.
- The export can include saved passwords, **only behind a file password** (AES-256-GCM with a
  scrypt key, fixed parameters, at least 10 characters). A wrong password changes nothing.
- Login cookies, open tabs, website permissions and zoom levels are **not** exported.

## Alternatives considered

| Option | Why not |
|---|---|
| Fill when the user clicks into the login field | A page can read filled values; a click inside the page is not reliable consent (security critique). |
| Export login cookies ("stay signed in") | Bearer credentials for every account in one file; sites still sign out on new devices; unreliable. |
| Plain-text passwords in the export | Backups end up on USB sticks and cloud drives; one file would open every account. |
| Reuse Chromium's password manager | Not available in Electron. |
| External password manager | The owner asked for it inside ZE Browser; multi-account per-site entries are the point. |

## Consequences

- REQUIREMENTS 13, PRODUCT and SECURITY describe saved passwords; security tests cover origin,
  account, shown-page, faked-event and frame boundaries.
- The database holds encrypted secrets; automatic database copies contain them too (still encrypted).
- Passwords saved on another computer are listed as unreadable until imported from an export.

[#77]: https://github.com/sidexhustle/ZEBrowser/issues/77
[#78]: https://github.com/sidexhustle/ZEBrowser/issues/78
[#79]: https://github.com/sidexhustle/ZEBrowser/issues/79
