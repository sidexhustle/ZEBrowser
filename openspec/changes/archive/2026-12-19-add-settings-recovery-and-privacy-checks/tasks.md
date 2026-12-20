# Tasks

## 1. Settings recovery (#56)
- [x] 1.1 Detect damage only from SQLite (corruption codes, quick_check); close handles on every failure
- [x] 1.2 Verified automatic copies (after configuration changes, on close, first copy), newest five
- [x] 1.3 Stage the newest copy that opens, upgrades and loads; clear its pending login-data removals
- [x] 1.4 Start-up question (restore / empty / quit); damaged files kept; test switch ZE_TEST_RECOVERY
- [x] 1.5 Retry login-data removals after loading settings, never for existing accounts
- [x] 1.6 Integration tests (6) and an end-to-end test (restore keeps the login)

## 2. Notification preferences (#37)
- [x] 2.1 Deny notification requests and checks unless the app-wide switch and the account allow pop-ups
- [x] 2.2 Rename "Show unread badge" to "Badge and pop-ups"
- [x] 2.3 End-to-end test (granted → denied → granted → denied)

## 3. Privacy verification (#49)
- [x] 3.1 Network-log security test (only the local test site may be contacted)
- [x] 3.2 Filter download without redirect resources in tests; HTTP errors never replace cached lists
