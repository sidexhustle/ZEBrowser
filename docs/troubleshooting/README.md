# Troubleshooting

Common problems and what to do. Log file: `data\logs\main.log` inside the ZE Browser folder
(Settings › About › *Your data folder* › Open). During development the data folder is
`.local\dev-data` in the repository.

Before sharing a log, look through it: it records website origins (for example
`https://www.facebook.com`), never full addresses, but it can contain local folder paths.

## Using ZE Browser

### "Windows protected your PC" (SmartScreen)

ZE Browser builds are not code-signed (owner decision), so Windows SmartScreen warns on first
start. If you built the app yourself or got the ZIP from the official repository
(<https://github.com/sidexhustle/ZEBrowser>), choose **More info → Run anyway**.

Tip: for a downloaded ZIP, open its *Properties* and tick **Unblock** before extracting it, so the
extracted files are not marked as downloaded from the internet.

### "The data folder was used by a newer version of ZE Browser"

A newer ZE Browser upgraded this data folder; older versions never modify it. Start the newer
version again (after an update, the previous program files are in `app.previous\`, the current ones
in `app\`).

If you really must go back to an older version: every upgrade first saved a copy of the database
as `data\backups\application-v<version>-<date>.db`. With ZE Browser closed, keep a copy of
`data\application.db`, then replace it with the backup that matches the older version. Changes made
after that backup are lost: accounts added later disappear from the list, and accounts deleted
later come back signed out.

### "ZE Browser cannot write to its data folder" / the app does not start

ZE Browser keeps its data in `data\` next to `app\` and must be able to create files there.

- Move the whole `ZE Browser` folder to a place where you can write: for example `D:\Apps`, your
  Documents folder or a USB drive — not `C:\Program Files`.
- Read-only media and network shares without write access do not work.
- If Windows Security's *Controlled folder access* is on, allow `app\ZE Browser.exe` or use a folder
  it does not protect.

### Nothing happens when I start ZE Browser

It is probably already running: a second start only brings the existing window to the front.
Check the taskbar. Two copies in *different* folders can run at the same time.

### "Your settings could not be read" or "Your settings were not found"

The settings file (`data\application.db`) is damaged or missing. ZE Browser offers the newest
automatic copy that it has checked: **Restore this copy** brings back your groups, accounts and
settings as of that time; changes made after it are lost. Website logins are stored separately and
stay signed in. The damaged file is kept in `data\backups\damaged\`.

If no usable copy exists, **Start with empty settings**, then import a configuration backup
(Settings › Backup and restore › *Import…*) if you have one — accounts restored this way keep their
logins on this computer.

### "The settings database could not be opened" / "Upgrading the settings database failed"

ZE Browser stops without resetting or deleting anything. The file may be locked by another program
(for example a backup or antivirus tool) — wait a moment and start again. Details are in
`data\logs\main.log`; a copy from before any upgrade is in `data\backups\`. If the problem stays,
please open an issue with the relevant log lines (remove anything personal first).

### A website says the browser is not supported, or "Sign in with Google" is refused

ZE Browser identifies itself honestly as an Electron-based browser and does not disguise itself
as Chrome ([decision 0008](../decisions/0008-default-user-agent.md)). Some sign-in providers,
notably Google, refuse sign-in in such browsers. Use the website's own login (e-mail or phone and
password) instead of "Sign in with Google", or use Chrome/Edge for that website. The owner decision
is tracked in [#64](https://github.com/sidexhustle/ZEBrowser/issues/64).

### I am logged out after moving ZE Browser to another PC or Windows user

Expected. Login cookies are encrypted with a key that belongs to your Windows user on the original
PC, so most websites ask you to sign in again. Groups, accounts and settings move with the folder
(or with an exported configuration); sign in to each account once on the new computer.

### The ad blocker says the filter lists could not be downloaded or are not available yet

Filter lists are downloaded from `raw.githubusercontent.com` and refreshed weekly. Without a
connection, websites load normally; blocking uses the cached lists, or is inactive if none were
downloaded yet. When you are online, use Settings › Privacy and adblocking › **Update now**.
If a website breaks because of the blocker, switch it off with the shield in the toolbar — the
switch applies to all accounts.

### The page area goes blank when I open a menu or dialog

By design: web pages are drawn above the app's own interface, so they are hidden while a menu or
dialog is open ([decision 0007](../decisions/0007-native-views-above-ui.md)). An improvement is
planned ([#65](https://github.com/sidexhustle/ZEBrowser/issues/65)).

### A website asks for a permission, but I see no question

Questions (notifications, camera, microphone, location, links to other applications) are shown
for the active account only. Switch to the account that asked. Remembered answers are listed in
Settings › Website permissions, where you can also forget them.

### Desktop notifications do not appear

Enable **Settings > Notifications > Enable Windows notifications** in the portable build.
This creates an optional app-owned Start Menu shortcut without installation or administrator
rights. Also check Windows notification settings and Focus Assist. The website needs permission,
the app-wide switch must be on and the account must allow pop-ups. Unread badges work independently.
Persistent service-worker/push notifications and rich action buttons are not supported.

### Where are my downloads?

In your Windows *Downloads* folder. Existing files are never overwritten: a second
`report.pdf` becomes `report (1).pdf`. The downloads button in the toolbar opens a file or shows
it in its folder.

### Zoom resets after a restart

Zoom is remembered by Chromium per website within each isolated account session. Reset with
Ctrl+0. Configuration-only import does not include Chromium profile preferences; moving to a
new computer can require selecting zoom again.

### Updates are unavailable or fail

**Settings > About > Check for updates** is manual. No stable release has been published yet.
GitHub can rate-limit checks: retry later rather than supplying credentials. Development and
custom-data profiles cannot replace program files.

Finish downloads/calls and save website drafts before **Download and restart**. A corrupted
download is refused before closing the app. Update diagnostics are in `data\updates\`.
`Start.bat` recovers interrupted program replacement; `data\` is never reset. If the new program
already migrated the database, an older program may need the pre-upgrade database backup instead
of automatic downgrade.

## Building and developing

### Use Windows Node.js — never mix Linux and Windows `node_modules`

The app, Electron and the test browsers are Windows programs. Install **Node.js 24 or newer** for
Windows and run npm there. From WSL, use the wrapper `scripts/win-npm.sh` (for example
`scripts/win-npm.sh run verify`) and never run Linux `npm install` in the repository. If
`node_modules` was installed by the wrong Node.js, delete it and run `npm run setup` (or `npm ci`)
with Windows Node.js.

### npm 11 skips dependency install scripts

npm 11 runs dependency install scripts only when they are approved in `package.json` → `allowScripts`;
installs end with a list of skipped packages. Review them, then approve the ones that are needed:

```bash
npm install-scripts ls
npm install-scripts approve <package>
```

Commit the resulting `package.json` change deliberately.

### "Electron failed to install correctly" / the Electron binary is missing

Electron downloads its runtime on demand, not during `npm ci`. Run
`node node_modules/electron/install.js` (`npm run setup` and `Build-Portable.bat` do this for you).

### `npm run test:ui` cannot find Microsoft Edge

The UI tests run in the installed Microsoft Edge (Playwright channel `msedge`). Install or repair
Edge, or run the other suites.

### End-to-end tests fail right after changing code

`npm run test:e2e` builds the app first; if you start Playwright directly, run `npx electron-vite build`
before. Traces of failed tests are in `test-results/e2e/` (open them with `npx playwright show-trace`).

### `npm run dev` shows old or broken data

Development data lives in `.local\dev-data` and is separate from any portable copy. Close the app
and delete that folder to start from the welcome screen.
