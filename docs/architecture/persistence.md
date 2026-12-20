# Persistence: database, migrations and backup format

How ZE Browser stores its data, how the database schema evolves, and how configuration backups
stay importable by later versions. Decision record: [0004](../decisions/0004-sqlite-with-node-sqlite-and-drizzle.md);
data folder: [0005](../decisions/0005-portable-data-layout.md).

## What is stored where

Paths are relative to the data folder (`<ZE Browser folder>\data` in the portable app).

| Location | Contents | Written by |
|---|---|---|
| `application.db` | Groups, accounts, open tabs, settings, remembered permission answers, saved passwords (encrypted for the Windows user), bookmarks, pending deletions, window position | `src/infrastructure/persistence/` |
| `browser\Partitions\<account id>\` | One account's cookies, storage and cache | Chromium (one session per account) |
| `backups\application-v<old version>-<timestamp>.db` | Copy of the database made before an upgrade | `openDatabase` |
| `backups\automatic\application-<timestamp>.db` | Verified copies of the database, newest five: made 60 seconds after a configuration change, right before a configuration import, when the app closes with a change not yet copied, and once for existing data | `AutomaticCopies` |
| `backups\damaged\<timestamp>\` | A damaged (or replaced) database and its journal files, set aside during recovery | `recovery.ts` |
| `backups\before-import-<timestamp>.json` | The configuration, bookmarks, tabs and permission answers as they were before an import (backup format) | `BackupService` |
| `adblock\engine-v<n>.bin` | Serialised ad-block filter engine | `AdblockService` |
| `logs\main.log` | Log file (website origins only) | electron-log |

`application.db` never contains cookies or website data. Saved passwords are stored only encrypted
with Electron `safeStorage` (DPAPI, current Windows user); automatic copies contain them encrypted too.

## Database schema

Schema version **4** (migrations `0000_initial`, `0001_saved_logins` — 1.1.0, `0002_bookmarks` — 1.6.0, `0003_bookmark_groups` — 1.8.0). Source of truth:
[`src/infrastructure/persistence/schema.ts`](../../src/infrastructure/persistence/schema.ts).
Booleans are stored as `0`/`1`; times as milliseconds since 1970.

```mermaid
erDiagram
  groups ||--o{ accounts : "contains (delete restricted)"
  accounts ||--o{ tabs : "open tabs (cascade)"
  accounts ||--o{ site_permissions : "remembered answers (cascade)"
  accounts ||--o{ saved_logins : "saved passwords (cascade)"
  bookmarks ||--o{ bookmarks : "folder contents (cascade)"
  groups ||--o{ bookmarks : "group of items on the bar (set null)"
```

| Table | Purpose | Columns | Notes |
|---|---|---|---|
| `meta` | Small facts about the database and this computer | `key` (PK), `value` | Keys: `initialized` (`1` once a workspace was created or imported), `lastAccountId`, `windowState` (JSON: bounds, maximised), `tabWindows` (JSON `{ windows: [{ tabId, accountId, x, y, width, height, maximized }] }`, at most 50: tabs shown in their own windows, reopened at start-up; read tolerantly, older versions ignore it). Not exported. |
| `groups` | Account groups | `id` (PK), `position`, `name`, `collapsed` | Display order = `position` |
| `accounts` | Accounts | `id` (PK), `group_id` → `groups`, `position`, `name`, `home_url`, `site_id`, `color`, `avatar` (JSON), `icon` (nullable), `never_sleep`, `notifications` (`all`, `badge-only`, `off`) | The id is also the name of the account's session folder |
| `tabs` | Open tabs per account, restored without loading at the next start | `id` (PK), `account_id` → `accounts`, `position`, `url`, `title`, `active` | Tabs showing an invalid address are not saved |
| `settings` | Application settings | `key` (PK), `value` (JSON) | One row per setting ([below](#settings-keys-and-evolution)) |
| `site_permissions` | Remembered answers to permission requests | `account_id` → `accounts`, `origin`, `permission`, `allow`, `decided_at`; PK = (`account_id`, `origin`, `permission`) | |
| `pending_profile_deletions` | Login-data folders of deleted accounts still to be removed from disk | `account_id` (PK), `requested_at` | No foreign key: the account row is already gone |
| `bookmarks` | Bookmarks and folders | `id` (PK), `parent_id` → `bookmarks` (null: on the bookmarks bar), `position`, `kind` (`link`, `folder`), `title`, `url` (links), `icon` (small PNG `data:` URL, links), `added_at`, `group_id` → `groups` (items on the bar only; null: no group, shown only in Settings) | Deleting a folder deletes its contents; deleting a group sets `group_id` to null; read ordered by `position`, `id` within a folder; links without a usable address are not shown |
| `saved_logins` | Saved website passwords | `id` (PK), `account_id` → `accounts`, `origin` (exact HTTPS origin), `username`, `secret` (base64 of `safeStorage.encryptString`), `created_at`, `updated_at`; UNIQUE (`account_id`, `origin`, `username`) | Unreadable on another computer or Windows user (listed as such); never exported in plain text |

## Writing and reading

- **Workspace saves:** after a change, `WorkspaceService` marks the workspace dirty; about 400 ms
  later, and at shutdown, `SqliteWorkspaceRepository.save` writes groups, accounts, tabs, settings,
  `initialized` and `lastAccountId` in **one transaction**. Rows are updated in place and only
  groups and accounts that no longer exist are deleted, so remembered permissions survive; tabs
  are rewritten.
- **Write-through stores** (`stores.ts`): permission answers (the workspace is saved first so the
  account row exists), pending deletions, and the window position (on close). `BookmarkStore`
  (`bookmark-store.ts`) writes each bookmark change — only the rows that differ, folders before
  their contents — in one transaction and changes its list in memory only after the commit; a
  bookmark change also triggers an automatic copy of the database.
- **Tolerant reading** (`loadWorkspace`): unknown colours become `blue`, invalid avatar data becomes
  initials, unknown icons are dropped, unknown notification modes become `all`, and settings pass
  through `normalizeSettings`. Values written by other versions never break loading.
- The connection uses `PRAGMA synchronous = FULL`, foreign keys on and a 3-second busy timeout.

## Opening and upgrading

`openDatabase` in [`database.ts`](../../src/infrastructure/persistence/database.ts):

1. Open (or create) `application.db` and read `PRAGMA user_version`.
2. If the version is **higher** than the number of migrations bundled in the app → stop. A
   database written by a newer version is never modified.
3. If migrations are pending and the database already existed with version ≥ 1 → write a copy to
   `backups\application-v<version>-<timestamp>.db` (SQLite online backup). If that fails → stop.
4. For each pending migration: foreign keys off → `BEGIN IMMEDIATE` → statements →
   `PRAGMA foreign_key_check` → `PRAGMA user_version = n` → `COMMIT` (or `ROLLBACK` on any error)
   → foreign keys on.

Migrations are bundled into the main process at build time (`migrations.ts`, `import.meta.glob`)
and applied in file-name order. The schema version equals the number of migration files.

### Failure behaviour

In every case below the app shows an error dialog (with the data folder path), writes details to
`logs\main.log` and exits; it never "repairs" data by resetting it.

| Situation | What happens to the data | Message |
|---|---|---|
| Database written by a newer version | Nothing is modified | "The data folder was used by a newer version of ZE Browser (database version N). Use that version or newer." |
| The pre-upgrade copy cannot be written | No migration runs | "Could not back up the settings database before upgrading it." |
| A migration fails | That migration is rolled back; the database stays at the last fully applied version; the pre-upgrade copy is in `backups\` | "Upgrading the settings database failed (<migration>). Your data was not changed." |
| The file cannot be opened (locked, no permission, disk error) | Nothing is modified | "The settings database could not be opened." |

### Damaged or missing database ([#56])

Damage is recognised only from SQLite itself: `SQLITE_CORRUPT`/`SQLITE_NOTADB` while opening, or a
failed `PRAGMA quick_check` (run at every start; milliseconds for this small file). Locks, I/O and
permission errors, a newer schema and loader bugs never lead to replacing the file.

1. Candidates are the automatic copies and the copies made before upgrades, newest first. Each is
   copied to `application.db.restoring`, opened with the normal migrations and fully loaded; the
   first one that works is offered. Its list of login data still to be removed is cleared, so an
   older copy can never trigger the removal of login data that is in use again.
2. A native dialog explains the problem and shows the copy's date and its number of accounts and
   groups: **Restore this copy** (default), **Start with empty settings**, or **Quit**. Without a usable
   copy: **Start with empty settings**, **Open data folder**, or **Quit** (default).
3. Restoring first copies the damaged file and any journal files to `backups\damaged\<time>\`,
   deletes the journals (a stale journal must not be applied to the restored file) and renames the
   staged copy over `application.db` — the database file is never absent. If the rename fails (for
   example a file lock), the damaged file stays in place and the question returns at the next start.
4. A missing or empty `application.db` with usable copies is treated the same way (it may have been
   deleted by accident); without copies, a new empty database is created as on first start.

Website logins are not part of the database; restored accounts keep their sessions because their
ids are unchanged. Accounts created after the copy are missing; their login folders stay on disk
(importing a configuration backup that contains them reconnects them). Automated tests use
`ZE_TEST_RECOVERY=restore|fresh|quit` (with `ZE_TEST=1`) instead of the native dialog.

While the app runs, a failed save is rolled back and the user sees "Your latest changes could not
be saved. Details are in the log file."

## Changing the schema

1. Edit `src/infrastructure/persistence/schema.ts`.
2. Generate the migration: `npm run db:generate -- --name <change>`. drizzle-kit writes
   `migrations/NNNN_<change>.sql` and updates `migrations/meta/`. Data changes drizzle-kit cannot
   infer go into the same file, separated by `--> statement-breakpoint`, or into an empty migration
   created with `npm run db:generate -- --custom --name <change>`.
3. Review the SQL. A migration runs inside one transaction with foreign keys switched off and
   checked before commit: do not add `BEGIN`/`COMMIT`, `VACUUM` or other statements that cannot run
   in a transaction. `PRAGMA foreign_keys` lines that drizzle-kit may emit around table rebuilds
   have no effect inside the transaction; the runner handles foreign keys.
4. Adapt `workspace-repository.ts` / `stores.ts`; keep reading tolerant of old values.
5. Extend `tests/integration/database.test.ts`: upgrade from the previous schema with data, and the
   behaviour you changed.
6. When the schema is **released**, add `tests/fixtures/database/schema-vN.sql` — synthetic data in
   exactly that schema, ending with `PRAGMA user_version = N` — and a test that opens it with the
   current app (like the existing `schema-v1.sql` test).
7. Update the schema table above.

Rules:

- **Never edit, rename, reorder or delete a released migration.** Fix mistakes with a new migration.
- Never edit a historical fixture; add a new one per released schema.
- Every migration must work on any database of the previous version, including empty ones.

## Settings keys and evolution

| Key | Type | Default | Allowed values |
|---|---|---|---|
| `adblock` | boolean | `true` | |
| `sleepAfterMinutes` | integer | `15` | 0–1440; `0` = never |
| `notifications` | boolean | `true` | |
| `badgeStyle` | text | `count` | `count`, `dot` |
| `startup` | text | `last-account` | `last-account`, `first-account` |
| `theme` | text | `dark` | `dark`, `light` |
| `sidebarWidth` | integer | `248` | 64–420 (clamped) |
| `savePasswords` | boolean | `true` | |
| `bookmarksBar` | boolean | `true` | Show the bookmarks bar |

`normalizeSettings` ([`src/core/domain/settings.ts`](../../src/core/domain/settings.ts)) builds valid
settings from stored **and** imported values: unknown keys are ignored, missing or invalid values
fall back to the default. Therefore:

- **Adding a setting needs no migration:** add it to `AppSettings` and `DEFAULT_SETTINGS`
  (`src/core/domain/types.ts`), to `normalizeSettings`, to the `settings:update` schema in
  `src/core/ipc/contract.ts`, and to the UI. Add a unit test that data without the key loads with
  the default.
- **Never change the type or meaning of an existing key;** add a new key instead (optionally reading
  the old key as a fallback in `normalizeSettings`).
- **Removing a setting:** stop reading it; old rows are ignored (a migration may delete them).

## Backup format (`ze-browser-config`)

Created by Settings › Backup and restore › Export… and by the safety copy before an import.
Contains groups, accounts (including avatar pictures as `data:` URLs), settings, bookmarks with
their icons, the open tabs of each account and remembered website permission answers, and — only
when the user includes them — saved passwords encrypted with a file password. **Never** login
sessions, cookies or website storage, history, zoom levels, window position or the download list
(owner decision 2026-12-20; the backup screen lists them). Version **2** (1.1.0) adds the optional
`passwords` object; 1.7.0 adds the optional `bookmarks`, `tabs` and `permissions` (same version:
older versions ignore them); version 1 files (1.0.x) still import.

```json
{
  "format": "ze-browser-config",
  "version": 2,
  "exportedAt": "2026-12-18T10:00:00.000Z",
  "config": {
    "groups": [{ "id": "g-social", "name": "Social", "collapsed": false }],
    "accounts": [
      {
        "id": "acc-personal",
        "groupId": "g-social",
        "siteId": "custom:example.com",
        "name": "Personal",
        "homeUrl": "https://example.com/",
        "color": "blue",
        "avatar": { "kind": "initials", "text": "P" },
        "neverSleep": false,
        "notifications": "all"
      }
    ],
    "settings": { "adblock": true, "sleepAfterMinutes": 30, "theme": "dark" }
  },
  "passwords": {
    "count": 1, "cipher": "aes-256-gcm", "kdf": "scrypt", "N": 131072, "r": 8, "p": 1,
    "salt": "<16 bytes base64>", "iv": "<12 bytes base64>", "tag": "<16 bytes base64>", "data": "<base64>"
  },
  "bookmarks": [
    { "title": "Docs", "url": "https://docs.example/", "icon": "data:image/png;base64,…", "addedAt": 1797600000000 },
    { "title": "News", "addedAt": 1797600000000, "children": [{ "title": "Paper", "url": "https://news.example/" }] }
  ],
  "tabs": { "acc-personal": { "tabs": [{ "url": "https://example.com/feed", "title": "Feed" }], "active": 0 } },
  "permissions": [{ "accountId": "acc-personal", "origin": "https://meet.example", "permission": "media:audio", "allow": true }]
}
```

`bookmarks` is the tree of the bookmarks bar (folders have `children`); `tabs` the open tabs per
account (index of the shown one in `active`); `permissions` the remembered answers (`notifications`,
`media:audio`, `media:video`, `geolocation`, `clipboard-read`; exact `https://` origins). The file
contains these addresses as readable text.

`passwords` (optional) is `{ "logins": [{ accountId, origin, username, password, updatedAt }] }`
encrypted with AES-256-GCM; the key comes from the file password (at least 10 characters) with
scrypt (N = 2^17, r = 8, p = 1 — fixed; other values are refused before any work). The count and
parameters are authenticated as associated data ([`backup/vault.ts`](../../src/infrastructure/backup/vault.ts)).

**Import** (`parseBackup` in [`src/core/domain/backup.ts`](../../src/core/domain/backup.ts), then
`BackupService`):

- Refused (errors): files over 64 MB (1.7.0; before: 20 MB), invalid JSON, another format, a missing or newer `version`,
  more than 200 groups or 1000 accounts, ids that do not match `^[a-z0-9][a-z0-9-]{0,63}$` (ids
  become folder names), names over 120 characters, invalid home pages, accounts whose group is
  missing, duplicates, bookmarks that are not a list, more than 10,000 bookmarks and folders or more
  than 32 levels, and bookmarks that would exceed these limits where they would be placed.
- Accepted with warnings: unknown colour (→ `blue`), unknown icon (→ default), unsupported picture
  (→ initials; only PNG, JPEG, WebP or GIF up to 512 KB), no settings at all (→ defaults; single
  missing settings get their default silently); fields such as `sessions`, `cookies` or `passwords`
  inside `config` are ignored; a byte order mark is accepted; a damaged `passwords` object is an error. `siteId` is recomputed from the home page.
  Bookmarks without a usable web address, tabs that are not web addresses or carry a user name or
  password (and beyond 100 per account / 5,000 in total), and permission answers of unknown
  permissions, accounts or origins are skipped and counted in a warning. Bookmark names and icons
  follow the bookmark rules (300 characters, PNG icons up to 4 KB and 64 px).
- Then: preview (counts, warnings, accounts kept signed in, accounts that will be removed with
  their logins, bookmarks and where they go, tabs, permission answers with an option to leave them
  out) → confirmation → a database copy in `backups\automatic\` and the safety copy in `backups\`
  (now with bookmarks, tabs and permissions) → groups, accounts and settings replaced in one
  transaction. Accounts new on this computer open the tabs from the file; accounts already here
  keep their tabs. Permission answers are added where this computer has none for the same account,
  website and permission. Bookmarks are added like Chrome imports: onto an empty bookmarks bar,
  otherwise into a new folder "Imported" ("Imported (1)", …). If saving passwords, permissions or
  bookmarks fails after the accounts were imported, the others are still restored and the message
  says what is missing (the database copy allows going back).
  Accounts with the same id keep their login; accounts missing from the file are removed together
  with their login data and saved passwords. A previewed import expires after 10 minutes and is
  refused when the accounts changed after the preview. Protected passwords are decrypted and
  validated before anything changes (wrong file password → nothing changes); afterwards they are
  added where this computer has none for the same account, website and username (or only an
  unreadable one).

**Evolution rules**

- Increase `BACKUP_VERSION` only for **breaking** changes (a field renamed, removed, made required,
  or its meaning changed). New optional fields keep the version: older versions ignore unknown
  fields, newer versions use defaults for missing ones.
- `parseBackup` must keep reading **every older released format** (REQUIREMENTS 21) by converting
  it in code. Files of a newer format are refused with a clear message, never imported partially.
- Add a synthetic fixture per released format, `tests/fixtures/backups/backup-format-vN.json`, with
  an integration test that imports it (like `backup-format-v1.json`; files with new optional parts:
  `backup-format-v2-1.7.json`). Never edit existing fixtures.
- Exports must never contain login data (REQUIREMENTS 19); an end-to-end test checks that an
  exported file does not contain the signed-in test user.

[#56]: https://github.com/sidexhustle/ZEBrowser/issues/56
