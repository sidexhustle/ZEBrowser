# 0005. Portable data layout, single-instance lock per data folder, separate profiles, cookie encryption

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** [#57], [#59], [#60]; code: `src/infrastructure/platform/data-paths.ts`, `src/bootstrap/main.ts`,
  `electron-builder.yml`

## Context

Requirements: the app runs from a folder without installation; application files and personal data
are separate; personal data survives updates; development and automated tests never touch personal
data. Two copies of the app may exist (for example one on a USB drive). The data folder holds
website logins, so its protection matters.

## Decision

- **Data location** (`resolveDataRoot`):

  | Situation | Data folder |
  |---|---|
  | Portable (packaged) app | `<ZE Browser folder>\data`, next to `app\` |
  | Development (`npm run dev`) | `.local\dev-data` in the repository (git-ignored) |
  | Tests and advanced use | `--data-dir=<path>` or `ZE_DATA_DIR=<path>` (tests use disposable folders) |

- **Layout:** `application.db` (configuration database), `browser\` (Chromium's user data;
  every account's session in `browser\Partitions\<accountId>`), `logs\`, `backups\`, `adblock\`
  (cached filter lists); Electron's crash-dump folder is pointed to `crash-dumps\`.
- Paths are resolved and checked for write access **before Chromium touches any storage**
  (`app.setPath('userData' | 'sessionData', …)`). If the folder is not writable, the app explains
  how to fix it and exits.
- **Single instance per data folder:** the lock is requested after `userData` points into the data
  folder, so two copies in different folders run independently, while a second start of the same
  copy hands over to the running window (and the second process exits).
- **Cookie encryption** (Electron fuse `enableCookieEncryption`) is on: Chromium encrypts cookies
  with a key protected by the Windows user account (DPAPI). Copying the data folder to another PC
  or Windows user keeps accounts and settings, but websites may ask to sign in again.
  Moving a configuration is supported by export/import ([#54]).

## Alternatives considered

| Option | Why not |
|---|---|
| `%APPDATA%` (Electron default) | Not portable; data stays behind when the folder is moved or deleted. |
| User-chosen data location | More UI and failure cases; not needed yet. |
| Lock per executable or per Windows user | Would block a second, independent copy, or let two copies share one data folder. |
| Cookie encryption off | Logins would move with the folder, but cookies would lie unencrypted on disk (e.g. on a USB drive). |

## Consequences

**Positive**

- Copy-the-folder portability; updates replace only `app\`.
- Development and tests can never damage personal data (REQUIREMENTS 5b).
- Login cookies cannot be read by other Windows users or on other PCs (other website storage,
  such as local storage, is not encrypted by Chromium).

**Negative**

- The app must run from a writable folder (not `C:\Program Files` for a standard user).
- Moving to another PC or Windows user means signing in to each account again.
- Anyone using the same Windows account can use the sessions in the data folder: it must be
  protected like a browser profile ([SECURITY.md](../../SECURITY.md)).

## Revisit when

- The owner wants a user-chosen data location or roaming between PCs.

[#54]: https://github.com/sidexhustle/ZEBrowser/issues/54
[#57]: https://github.com/sidexhustle/ZEBrowser/issues/57
[#59]: https://github.com/sidexhustle/ZEBrowser/issues/59
[#60]: https://github.com/sidexhustle/ZEBrowser/issues/60
