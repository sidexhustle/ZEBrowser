# Design

## Threat model and boundaries

- Websites are untrusted. A page's own scripts must never obtain a password of another account or
  another website, and must not be able to make the app fill a password by themselves.
- The login preload (`src/preload/logins.ts`) runs in the isolated world of the **main frame** of
  account pages and exposes nothing to page scripts. The main process (`LoginController`) accepts
  a page only after a synchronous handshake from the main frame whose session belongs to an account
  and whose URL origin and security origin (`frame.origin`) are the same HTTPS origin (loopback HTTP
  only in test mode). Every later message must carry the document's token and pass the same check.
- **Filling happens only from the app's toolbar** (key button → *Fill …*): the main process checks
  that the tab is the shown tab of the active account, that the saved login belongs to that account
  and that the page is on exactly the saved origin; the preload checks `location.origin` again
  before writing. A click or Tab inside the page is not consent: a filled value is readable by the
  page's scripts, so filling must never be triggered by the page (rubber-duck review 2026-12-19).
- **Saving is a question.** Capture uses trusted events only (`submit`, clicks on submit buttons,
  Enter; without a form any button when the page has exactly one password field). A page's script
  can still submit its own form for real, which makes the app *ask*; nothing is saved without the
  user's answer, and a page can only affect the entry of its own website in its own account.
- Prompts keep the password in main-process memory only until answered, the page is closed, the
  account is removed or 5 minutes pass; at most three per page.

## Storage

`saved_logins(id, account_id → accounts ON DELETE CASCADE, origin, username, secret, created_at,
updated_at, UNIQUE(account_id, origin, username))`. `secret` = base64 of `safeStorage.encryptString`
(DPAPI, current Windows user). Rows that cannot be decrypted (data folder copied to another
computer) are listed as unreadable and can be replaced by an import. Automatic database copies
contain the encrypted rows too. The plaintext exists only while filling, comparing, exporting or
importing.

## Backup format 2

`passwords = { count, cipher: 'aes-256-gcm', kdf: 'scrypt', N: 131072, r: 8, p: 1, salt(16), iv(12),
tag(16), data }`; the parameters are fixed and validated before any work (no attacker-chosen cost);
scrypt runs asynchronously with a 256 MiB memory cap; the visible header (count and parameters) is
authenticated as associated data. The decrypted payload `{ logins: [{ accountId, origin, username,
password, updatedAt }] }` is validated completely (accounts of the file, HTTPS origins, lengths)
before anything changes.

## Why no cookies

Copying login cookies would put bearer credentials for every account into the file and still
would not reliably keep the user signed in (expiry, device checks, state outside cookies). Saved
passwords meet the owner's goal — no typing on a new computer — with one click per account.
