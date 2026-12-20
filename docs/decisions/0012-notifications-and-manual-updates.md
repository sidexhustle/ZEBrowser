# 0012. Account notifications and manual portable updates

- **Status:** Implemented technical decisions; product acceptance remains with the owner.
- **Date:** 2026-12-19
- **Related:** #37, #32, #61, #62; supersedes the notification/update limitations in earlier records.

## Decisions

Notification lifetime belongs to the main process so sleeping renderers do not lose account
routing. A 3.4 kB notification-only preload runs in registered remote main frames. It exposes
no `window.ze`, Node, filesystem or arbitrary IPC. The main validates bounded messages and
document tokens, derives account/origin from the sender/session, rechecks permission and
preferences, labels native notifications and retains bounded activation routes without bodies.
Unsupported subframes and service-worker notifications are denied. Rich action buttons are
not emulated.

Windows shortcut registration is optional and explicitly initiated in Settings. Each portable
data root has a separate stable AppUserModelID and Toast Activator CLSID. Moving a copy can require
refreshing its shortcut. Windows settings and Focus Assist remain authoritative for banner delivery.

Chromium already persists website zoom independently in each persistent account session.
Real-app tests confirmed it, so no competing store or database migration is added. Chromium
profile preferences are not part of configuration-only exports.

Updates use stable GitHub Releases only after explicit UI actions. Metadata, version, platform,
architecture, manifest/checksum and streamed download size are validated. No website cookies
or authentication credentials are sent. The app cannot update a development or custom-data profile.
Portable identity tolerates Windows 8.3 directory aliases but rejects linked or differently mapped
launch paths. The updater expands short names when identifying its parent and remaining processes;
native tests prove that a live aliased application blocks replacement before shutdown.

The updater is an independently launched Windows PowerShell worker receiving a private versioned
job descriptor. The app waits for its journalled readiness before quitting. Windows `Start-Process`
is used for the worker because direct detached PowerShell can exit successfully without executing
its script on Windows. Updated GUI executables use literal `ProcessStartInfo` paths; wildcard-based
path resolution fails for names containing brackets.

An exclusive lock and append-only journal protect same-volume program replacement. Launchers
honour recovery. Rollback restores program files and portable metadata and can resume after a
temporary file lock. Personal configuration and website data are never replaced. Automatic
rollback applies before the new version starts; a subsequent database migration may make an
older program incompatible, while pre-upgrade database backups remain available.
Program-directory moves wait up to ten seconds for Windows busy/access errors only, rechecking
processes and source/destination on every attempt. Unknown errors and persistent locks fail
explicitly. This applies to both replacement moves and rollback; genuine file-lock tests cover
release during the wait and continued locking.

Builds stage in a fresh temporary directory and generate `release/verified`, a ZIP, release
manifest and SHA256SUMS. They never recursively delete `release` or `dist`; a used target or
unknown files stop replacement. ZIP entries use `/` even under legacy Windows PowerShell.

## Verification and acceptance

Unit and native integration tests cover validation, unsafe archives, data preservation,
locked-wrapper rollback and interrupted recovery. Directly launched hardened portable tests use
renderer-only loopback CDP and local GitHub-shaped fixtures, not a public fake release. Production
fuses and binaries are not weakened for tests. Source/version fixtures are built by electron-builder.

Release preparation does not approve a merge or publication. Follow
[the release procedure](../releases/README.md); publish only owner-approved source and never mark
unaccepted functionality Released.
