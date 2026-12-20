# Proposal

## Why

Issue #65: web pages are native views drawn above the app's interface, so they are hidden while a
menu or dialog is open (decision 0007). The page area turned blank each time the ⋯ menu, an
account's context menu or a dialog opened, which looked unsettled.

## What Changes

- When a menu, list or dialog opens over a visible page, the main process captures the page
  (`capturePage`, at most 250 ms), sends the JPEG picture only to the app's own UI on a new
  `ze:snapshot` channel, then hides the live page. The UI shows the picture in the page area until
  the overlay closes; the live page then reappears and the picture is dropped.
- The full settings page covers the whole page area, so no picture is taken for it.
- Captures for an overlay that already closed are discarded; without a picture the page area
  stays empty as before. Web pages never receive pictures or the new channel.
- `view:layout` gains an optional `snapshot` flag; the UI bridge gains `onSnapshot`.

## Capabilities

### Modified Capabilities
- `browsing`: still picture of the page under menus and dialogs.
