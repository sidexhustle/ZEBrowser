#!/usr/bin/env bash
# Runs an npm command of this repository with Windows Node.js from WSL, e.g.:
#   scripts/win-npm.sh run verify
# Dependencies are Windows-native (Electron, Playwright); never run Linux npm in this folder.
set -euo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
repo_win="$(wslpath -w "$repo")"
cd /mnt/c
# cmd's cd accepts spaces without quotes; embedded quotes are escaped incorrectly by WSL.
exec cmd.exe /d /c "set PATH=%LOCALAPPDATA%\\Programs\\nodejs;%ProgramFiles%\\nodejs;%PATH% && cd /d $repo_win && npm $*"
