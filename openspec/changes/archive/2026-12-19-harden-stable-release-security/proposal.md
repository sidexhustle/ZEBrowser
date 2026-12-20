# Proposal

## Why

Issue #51: the security review before the stable release (2026-12-19) found that websites could
shape popup windows (frameless, kiosk, always-on-top, unclosable, custom icon paths), that Windows
client certificates were sent silently to any website in every account, that allowing the
microphone also allowed the camera, and that electron-log accepted unchecked IPC messages. The
packaged app also accepted Chromium remote-debugging switches.

## What Changes

- Popups are built by the app from a fixed option set: always framed, closable, not full screen,
  kiosk, modal, transparent or always on top; size and position are clamped to the screen; the
  website's host comes first in the title.
- Client certificate requests continue without a certificate (never sent automatically).
- Camera and microphone are separate permissions, remembered per device; a request is allowed
  from memory only if every requested device was allowed. Earlier combined answers are asked again.
- electron-log's renderer IPC channel is removed.
- The packaged app refuses to start with remote debugging unless running the automated tests.
- `Update.bat` passes a dropped ZIP path as one quoted argument.
- Downloads keep Chromium's Mark of the Web (verified by test).
- Accepted risks are documented in docs/security/review-2026-12-19.md.

## Capabilities

### Modified Capabilities
- `app-security`: popup hardening, no client certificates, no debugging interface, marked downloads.
- `site-permissions`: separate camera and microphone permissions.
