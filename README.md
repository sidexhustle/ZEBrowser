# ZE Browser

[![CI](https://github.com/sidexhustle/ZEBrowser/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sidexhustle/ZEBrowser/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/sidexhustle/ZEBrowser)](https://github.com/sidexhustle/ZEBrowser/releases/latest)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

A lightweight, portable Windows browser for many independent website accounts — for example several
accounts on the same social network and the same forum — each with its own persistent login and **one click** away in a
permanent sidebar.

![ZE Browser with synthetic accounts in three groups; the active account is highlighted](docs/screenshots/desktop-main-1920x1080.png)

- **Download:** [latest release](https://github.com/sidexhustle/ZEBrowser/releases/latest) — unzip,
  start `Start.bat`. Windows 10/11 x64, no installation.
- **User guide, features and project status:** the wiki page
  [ZE Browser](https://github.com/sidexhustle/ZEBrowser/wiki/ZE-Browser).
- **Report a bug or idea:** [GitHub Issues](https://github.com/sidexhustle/ZEBrowser/issues/new/choose);
  security problems privately as described in [SECURITY.md](SECURITY.md).

## For contributors and AI agents

Development is done by AI coding agents following [AGENTS.md](AGENTS.md) (workflow, long-term
principles, GitHub Project rules). Start there, then [ARCHITECTURE.md](ARCHITECTURE.md) and
[docs/development/EXTENDING.md](docs/development/EXTENDING.md). Build from source with Windows
Node.js 24+: `npm run setup`, then `npm run verify` or `Build-Portable.bat`.

## Licence

[MIT](LICENSE). The portable package lists all bundled open-source packages in
`app\THIRD-PARTY-NOTICES.txt`.
