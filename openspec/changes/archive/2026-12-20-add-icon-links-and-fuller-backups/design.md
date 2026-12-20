# Design

## Context

- Account pictures are data URLs made by the UI with a canvas (`avatar-image.ts`); bookmark icons are PNG data URLs ≤ 4 KB / 64 px (`bookmarkIcon`), made small with `smallIcon`.
- Backups (`backup.ts`, `BackupService`) are validated, previewed, confirmed; a JSON safety copy is written before `importConfig` replaces groups, accounts and settings. Rule: new optional fields keep format version 2.
- REQUIREMENTS 14 allowed only update checks and filter lists; the owner approved user-started image downloads.

## Decisions

1. **Downloading** (`ImageDownloader`, infrastructure): `net.request` in a dedicated in-memory session (no cookies, no account data), `redirect: 'manual'` — every hop (at most 5) is checked before it is followed: http(s), no user name/password, host not `localhost`/private/loopback/link-local/unique-local, and every address from a DNS lookup public (loopback only in test mode). 15 s timeout, body streamed and stopped above 5 MB, one download at a time. The bytes must be PNG, JPEG, GIF, WebP or ICO by their **signature** (not the Content-Type), at most 4096×4096 pixels read from the header (`imageInfo`, pure core) — so the UI never decodes huge or unknown images. SVG is refused. Residual risk: DNS rebinding between the check and the connection (documented in SECURITY).
2. **Fitting**: the UI turns the data URL into an account picture (96 px WebP, centre crop — same code as uploads) or a bookmark icon (`smallIcon`). Nothing is stored until the form is saved. *Alternative:* decode in the main process with `nativeImage` (PNG/JPEG only; would move decoding into the most privileged process) — rejected; no image library is needed.
3. **Bookmark icons**: `bookmarks:add` takes an optional icon, `bookmarks:update` an icon or `null` (automatic icon again). `bookmarks:pageIcon { url, icon }` (main window UI) sets the icon of every link bookmark of that exact address that has none. The main window UI watches tabs that finished loading with a favicon (it already receives all sessions) and sends it once per address and icon. `ViewEngine` clears a tab's favicon when it navigates to another origin and drops a fetched favicon if the page moved on meanwhile.
4. **Backup content** (optional top-level parts): `bookmarks` (tree of `{title, url?, icon?, addedAt?, children?}`), `tabs` (`{ [accountId]: { tabs: [{url, title}], active } }`), `permissions` (`[{accountId, origin, permission, allow}]`). Limits: bookmark rules (10,000 nodes, 32 levels, entries that cannot be kept are counted as a warning), 100 tabs per account and 5,000 in total, permission names `notifications`, `media:audio`, `media:video`, `geolocation`, `clipboard-read` with canonical `https://` origins (loopback http only in test mode), 10,000 answers, file 64 MB (older versions refuse files above 20 MB with their size message). Tab addresses with a user name or password are dropped.
5. **Restoring**, in this order, after the preview and confirmation: everything is validated, including the bookmark tree as it will be placed (count, depth, folder "Imported (n)"); a database copy is made (`AutomaticCopies.copyNow`) and the JSON safety copy (now with bookmarks, tabs and permissions) is written; `importConfig(config, tabs)` — accounts new on this computer get their tabs from the file, accounts already here keep theirs; saved; passwords as before; website permissions (when the user keeps "Restore website permissions" on) are added only where this computer has no answer; bookmarks are added with Chrome's placement (`placeImport`: onto an empty bar, otherwise into a new folder "Imported"). A failure after the configuration was imported is reported with what was not restored; the database copy allows going back.
6. **Tab rows** are written in chunks so that many tabs never exceed SQLite's limit of bound values.

## Risks / Trade-offs

- [Restored permissions apply at once] → shown in the preview with a switch; only answers the user gave on the exported computer.
- [Tab addresses are stored in plain text in the file] → said on the backup screen.
- [DNS rebinding] → documented; the download carries no cookies and only images up to 5 MB are accepted.
