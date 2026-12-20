# Proposal

## Why

Owner requests of 2026-12-20:

- #107: "i paste a link, it download that image and then i can use it as icon for account or bookmark"; bookmarks may also use an image file; an image that is fetched but not used is discarded. Downloading on the user's click is an approved exception to REQUIREMENTS 14.
- #102: a backup should bring everything except cookies and website storage — bookmarks with their icons, open tabs and website permissions; not zoom levels. Restoring adds the backup's bookmarks the way Chrome imports. What is not exported must be written down.
- #105: bookmarks without an icon get the website's icon when their page is opened.

## What Changes

- **Image from a link** (account form and bookmark dialog): the main process downloads the image the user pasted — only web addresses on the internet, no account cookies, redirects checked, at most 5 MB and 4096×4096 pixels of PNG, JPEG, GIF, WebP or ICO — and the UI fits it (square picture, or a small PNG icon). Bookmarks can also take an icon from an image file or go back to the automatic icon.
- **Fuller backups**: the backup file (format version 2, new optional parts) also contains bookmarks with icons, the open tabs of each account and remembered website permissions. Restoring: bookmarks are added with Chrome's placement rules; accounts new on this computer get their tabs; accounts already here keep theirs; website permissions are restored when the user leaves that option on, without replacing answers given on this computer. A database copy is made before a restore. The backup screen lists what is never exported.
- **Website icons for bookmarks**: when a bookmarked page has loaded, bookmarks of that address without an icon get the page's icon. A tab's icon is cleared when it navigates to another website so no stale icon is used.

## Capabilities

### New Capabilities

### Modified Capabilities

- `configuration-backup`: export and import of bookmarks, open tabs and website permissions; what is not exported.
- `bookmarks`: icon from a link, a file or the opened page.
- `account-management`: picture from a link.
- `app-security`: user-started image downloads as a new allowed kind of traffic.

## Impact

- Code: `src/core/domain/backup.ts`, new `src/core/domain/images.ts`, contract (`image:download`, `bookmarks:pageIcon`, icon fields), `BackupService`, `BookmarkStore`, `PermissionStore`, `WorkspaceService.importConfig`, workspace repository (chunked tab rows), `AutomaticCopies.copyNow`, `ViewEngine` (favicons), new `src/infrastructure/images/`, renderer (account form, bookmark dialog, backup section, icon hook).
- Data: no schema change; backup format version stays 2; new fixture of a 1.7.0 backup.
- Docs: REQUIREMENTS 14, PRODUCT decisions, SECURITY, ARCHITECTURE, persistence, CHANGELOG, HANDOFF, wiki.

## Out of Scope

An image library, cropping by hand, zoom levels / window position / download list in backups, cookies and website storage.
