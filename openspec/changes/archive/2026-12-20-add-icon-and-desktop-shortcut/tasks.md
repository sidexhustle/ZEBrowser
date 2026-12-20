# Tasks

- [x] `extraResources`: `resources/icon.ico` → `app\resources\ZE Browser.ico`; the portable app copies it next to Start.bat when missing or different.
- [x] `update.ps1` accepts and owns `ZE Browser.ico`; integration test.
- [x] Command `app:createDesktopShortcut` (portable Windows build; tests use `ZE_TEST_DESKTOP_DIR`), Settings › General row; portable E2E (icon placed, shortcut paths, replace).
- [x] Smoke test of the real ZIP checks the placed icon; portable README, wiki, CHANGELOG, HANDOFF (follow-up: icon at the top of the ZIP after installations run ≥ 1.3.0).
