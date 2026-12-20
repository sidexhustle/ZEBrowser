# Proposal

## Why

Issue #67 (idea, accepted for v1.0 under the owner's completion instruction of 2026-12-19): video
calls on social websites could not share a screen or window because every request was refused.

## What Changes

- A website's screen-sharing request (`getDisplayMedia`) opens a **screen picker** naming the
  website and the account, with previews of every screen and window. Nothing is shared without a
  choice; the request is asked every time and never remembered.
- Cancelling denies the `display-capture` permission, so websites receive `NotAllowedError` as in
  Chrome. A chosen source is handed to the page's continuing request (display-media handler)
  within 10 seconds; only sources offered for that prompt can be chosen.
- Optional system sound (Windows loopback) when the user ticks it and the website asked for audio.
- A sharing page protects its account from automatic sleeping until it navigates or closes.
- New UI commands `screen:sources` (previews, fetched on demand outside the state push) and
  `screen:share`.

## Capabilities

### Modified Capabilities
- `site-permissions`: screen sharing with a picker.
