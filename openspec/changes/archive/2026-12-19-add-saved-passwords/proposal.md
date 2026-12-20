# Proposal

## Why

Owner request (2026-12-19, issues #77–#79): "Uploading an image does not work. I want a feature that
saves passwords, because on a new computer I don't want to type all passwords again (only I use
this app, so don't worry). The export should bring all things, even the images I configured."

Until now ZE Browser deliberately had no password manager (REQUIREMENTS 13, PRODUCT out of scope).
The owner, as the only user, reverses that decision. Account pictures could not be uploaded in the
desktop app at all (#77: the picture was read through a `blob:` address that the app's content
security policy does not allow), so they could not be exported either.

## What Changes

- **Saved passwords per account** (#78): after a sign-in on an HTTPS website the app asks *Save
  password?* / *Update password?* for that account, website and username. A key button in the
  toolbar (shown while the page has a sign-in form) fills a saved login with one click, or saves
  what is typed on the page. Settings › Passwords lists saved passwords (never showing them),
  deletes them and switches the offer off. Passwords are encrypted for the Windows user
  (Electron safeStorage / DPAPI) in a new table `saved_logins`; deleting an account removes them,
  clearing its website data keeps them.
- **Complete export** (#79): backup format 2 adds saved passwords, only when the user includes
  them, encrypted with a file password (AES-256-GCM, scrypt N=2^17, r=8, p=1, at least 10
  characters). Import decrypts before anything changes; a wrong password changes nothing; the user
  can import without them; a password already saved on this computer is kept. Format 1 files still
  import; a byte order mark (Notepad) is accepted; the import is refused when the accounts changed
  after the preview. The welcome screen offers *Import a configuration…* for a new computer.
- **Picture upload** (#77): read as a `data:` address; regression test in the desktop app.
- Not included: login cookies (staying signed in), open tabs, website permissions, zoom levels.

## Capabilities

### New Capabilities
- `saved-passwords`: saving, filling, storing and managing passwords per account and website.

### Modified Capabilities
- `configuration-backup`: export with pictures and protected saved passwords; format 2; stale preview.
