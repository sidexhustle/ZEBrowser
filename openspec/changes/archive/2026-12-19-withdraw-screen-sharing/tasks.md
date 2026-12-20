# Tasks

- [x] Refuse `display-capture` and keep the display-media handler answering with no stream.
- [x] Remove the screen picker dialog, `screen:sources`/`screen:share` commands and the `screen` prompt kind.
- [x] Security test: `getDisplayMedia` and legacy `chromeMediaSource` capture are both refused without a prompt (red check: granting the permission lets the legacy call capture the screen).
- [x] Update SECURITY.md, ARCHITECTURE.md, the security review record, CHANGELOG and the wiki.
