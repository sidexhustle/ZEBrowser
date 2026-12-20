# Proposal

## Why

Owner request (2026-12-20, #84): "Add an icon image of ZE Browser so I can change it in Windows;
include it in the ZIP next to Start.bat. Why do we need Start.bat and Update.bat — can the exe do
Start.bat's job, so I just use the exe and update inside the app?"

## What Changes

- `ZE Browser.ico` (the app icon, 16–256 px) next to Start.bat, for shortcuts the user makes. It
  ships inside the program folder (`app\resources`) and the app places it next to Start.bat at start:
  the updaters of 1.0–1.2 refuse update archives with unknown files next to Start.bat, so a
  top-level file would break in-app updates from those versions.
- The updater (`tools\update.ps1`) accepts and keeps `ZE Browser.ico` with the other wrapper files,
  so a later release can carry it at the top of the ZIP once installations run 1.3.0 or newer.
- Settings › General › *Create desktop shortcut* (portable Windows build): `ZE Browser.lnk` on the
  desktop that starts this copy's `app\ZE Browser.exe` with its icon and app identity (pinnable to
  the taskbar); creating it again replaces it.
- Start.bat and Update.bat stay: Start.bat repairs an interrupted update from outside the program
  folder (the running exe cannot move its own folder); Update.bat is the manual fallback. Daily use
  needs neither. An installer (one Setup.exe, no .bat files, not portable) was offered to the owner
  as an alternative and is not part of this change.

## Capabilities

### Modified Capabilities
- `portable-distribution`: icon file next to Start.bat, desktop shortcut, updater accepts the icon.
