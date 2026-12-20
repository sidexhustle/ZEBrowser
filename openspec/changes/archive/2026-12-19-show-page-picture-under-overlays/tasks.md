# Tasks

- [x] Engine: capture the visible page before hiding it for a partial overlay; discard stale captures; time out after 250 ms.
- [x] IPC: `ze:snapshot` channel to the UI only, `onSnapshot` bridge subscription, optional `snapshot` flag in `view:layout`.
- [x] UI: picture in the page placeholder while covered; full settings page requests none; no transient hide while overlays change.
- [x] Real-app test: picture under the ⋯ menu, live page hidden meanwhile and shown again, none for settings.
- [x] Update decision 0007 and the architecture overview.
