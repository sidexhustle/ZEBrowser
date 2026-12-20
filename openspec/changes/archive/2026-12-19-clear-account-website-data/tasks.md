# Tasks

- [x] Add the `ClearDataScope` domain type, the `account:clearData` command and the `clearAccountData` engine port.
- [x] Clear the account's own partition only (cache, or cookies + storage + caches); close its popups and reload its open pages after signing out.
- [x] UI: sidebar context menu and Settings › Manage accounts entry, explanation dialog with both choices, result message.
- [x] Unit test of the service rules and a real-app test: cache keeps the login, everything signs out only that account, persists after restart.
- [x] Update documentation (architecture contract table, wiki user guide).
