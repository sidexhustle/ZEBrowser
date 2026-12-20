# Proposal

## Why

The code review of the v1.0.0 completion (2026-12-19) found that the screen picker added for #67
could be bypassed: Electron 45 grants the `display-capture` permission both for `getDisplayMedia()`
and for the legacy `getUserMedia({ chromeMediaSource: 'desktop' })` call, with identical request
details, and the legacy request is served directly with the source the website names (for example
the whole desktop with system sound) — the user's choice in the picker is ignored. A test confirmed
the bypass. Page-script wrappers cannot block the legacy call reliably (functions from a blank
iframe bypass them).

## What Changes

- Screen sharing is withdrawn: every screen-capture request (`getDisplayMedia()` and legacy desktop
  capture) is refused without asking, as before #67. The picker, its commands and prompt kind are removed.
- A security test proves both request kinds are refused without a prompt.
- Issue #67 is closed as "not planned" with this reason; reopen when Electron can tell the two
  request kinds apart or can restrict legacy desktop capture.

## Capabilities

### Modified Capabilities
- `site-permissions`: screen sharing with a picker removed; screen capture refused.
