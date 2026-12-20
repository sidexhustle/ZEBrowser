# Tasks

- [x] Picture upload reads a data: address (CSP unchanged); desktop E2E regression test (#77).
- [x] Setting `savePasswords`; core rules `loginOrigin`/limits; login channels; contract (prompt kind, state, commands).
- [x] Table `saved_logins` (migration 0001) and `LoginStore` with DPAPI cipher; integration tests (upgrade from 1.0, encryption, cascade, unreadable rows, import merge).
- [x] Login preload (handshake, form presence, trusted capture, fill, collect) and `LoginController` (validation, prompts, fill, save from page).
- [x] UI: prompt bar question, toolbar key button, Settings › Passwords, clear-data and privacy texts, welcome-screen import.
- [x] Backup format 2 with protected passwords (vault), export dialog, import password, stale-preview check, BOM; integration tests (round trip, tamper, parameters, compatibility).
- [x] E2E: save/fill/isolation, update/Not now/switch/restart/delete, script sign-in and save from page, new computer (pictures, settings, passwords, wrong password); security tests (other origin, other account, page not shown, faked events, frames) with a red check.
- [x] Documentation: REQUIREMENTS, PRODUCT decision, decision record 0014, SECURITY, ARCHITECTURE, persistence, CHANGELOG, wiki.
- [x] Security review (no findings) and code review: a newer sign-in or a save removes outdated questions about the same login on all pages; Fill replaces another username in the field (E2E regression test with red checks).
- [x] Desktop screenshots for the wiki: the question after a sign-in, the key menu, Settings › Passwords.
