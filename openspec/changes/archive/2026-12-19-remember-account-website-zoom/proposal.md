# Proposal

## Why

Issue #32: zoom controls work, but their levels are lost after restart. A user managing several
accounts needs readable pages without repeatedly changing their zoom.

## What Changes

- Verify Chromium's existing persistent website zoom separately within each account.
- Protect restoration when a page loads, after sleeping and after restarting.
- Keep keyboard, Ctrl+wheel and toolbar controls consistent; reset removes the preference.
- Avoid a competing application database store: real-app probes confirmed that Chromium already
  persists zoom in each account's isolated session. Browser profile preferences are not included
  in configuration-only exports.

## Capabilities

### Modified Capabilities
- `browsing`: persistent website zoom within each account.
