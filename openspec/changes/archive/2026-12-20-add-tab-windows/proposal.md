# Proposal

## Why

Owner request (2026-12-20, #86): "I want a page on my second monitor and a page on my main monitor,
I interact with them at the same time." Three options were discussed with the owner — pop a tab out
into its own window, a full second window with its own sidebar, or split view across both monitors.
The owner chose the **pop-out** and answered the open questions: closing the pop-out window moves
the page back into the main window, pop-out windows reopen on the same monitor and position after a
restart, and the pop-out window has Back, Forward, Reload and an address bar.

## What Changes

- **Tab windows.** Right-click a tab → *Move to new window* (also in *More actions*): the tab's live
  page moves into its own window — same account session, still signed in, nothing reloads. Main
  window and tab windows are used at the same time; the main window keeps the sidebar and one-click
  switching.
- The tab window has one compact row: the account (avatar, name, website), Back, Forward,
  Reload/Stop, Home, the address field, saved passwords, zoom and *Move back to main window*, plus
  the find bar and the website-question bar of its page. Its title names the page and the account.
- The tab stays in its account's tab strip, marked as being in its own window. Selected in the main
  window it shows *Show window* and *Move back here* instead of the page.
- Closing a tab window (X, Alt+F4, Ctrl+W) moves its page back into the main window without
  switching accounts; *Move back to main window* also shows it there and brings the main window to
  the front.
- Open tab windows, with monitor position, size and maximized state, are remembered and reopened
  after a restart (their pages load at start-up); positions on a screen that is no longer connected
  fall back to a visible screen. Closing the main window quits the app.
- Accounts with a tab window are not put to sleep automatically or by *Put background accounts to
  sleep*; putting such an account to sleep explicitly, deleting it or closing the tab closes the
  window.
- A tab window's interface may send only a fixed set of commands, acting on its own tab.

## Capabilities

### Modified Capabilities
- `browsing`: tab windows.
- `account-sessions`: start-up loads restored tab windows; accounts with a tab window stay awake.
- `app-security`: commands from tab windows are limited to their own tab.
- `saved-passwords`: filling also works for a page shown in its own window.

## Out of Scope

- A full second main window with its own sidebar, and split view (options 2 and 3).
- Several tabs in one tab window, or moving a tab to another account.
- Dragging a tab out of the strip with the mouse.

## Impact

Browser engine (`ViewEngine`: one window → main window plus tab windows), IPC (command context with
the sender, per-window authorisation, state pushed per window), bootstrap (tab window creation,
start-up restore, quit), renderer (tab window interface, tab context menu, placeholder). Window
positions are stored in the settings database's `meta` table (no migration; older versions ignore
the key). Backups and the portable package are unchanged. Decision record 0015.
