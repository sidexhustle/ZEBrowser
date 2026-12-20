<#
  One-click build of the portable Windows app from a clean checkout.
  1. Checks prerequisites (Node.js 24+, npm) and explains how to install missing ones.
  2. Installs the exact dependency versions from package-lock.json.
  3. Verifies the application (lint, type check, unit, integration and end-to-end tests).
  4. Builds the app and packages the portable folder and ZIP.
  5. Smoke-tests the ZIP and prints where the result is.
  Your own ZE Browser data is never touched: builds and tests use separate folders.
#>
param([switch]$Quick)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repo

function Step([string]$text) { Write-Host "`n=== $text" -ForegroundColor Cyan }
function Fail([string]$text) { Write-Host "`n$text" -ForegroundColor Red; exit 1 }
function Run([string]$command) {
  & cmd.exe /d /c $command
  if ($LASTEXITCODE -ne 0) { Fail "Step failed: $command" }
}

Step 'Checking prerequisites'
foreach ($candidate in @("$env:LOCALAPPDATA\Programs\nodejs", "$env:ProgramFiles\nodejs")) {
  if ((Test-Path "$candidate\node.exe") -and -not ($env:Path -split ';' -contains $candidate)) { $env:Path = "$candidate;$env:Path" }
}
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Fail "Node.js is not installed. Install the LTS version (24 or newer) from https://nodejs.org (or: winget install OpenJS.NodeJS.LTS), then run Build-Portable.bat again."
}
$version = (& node --version).TrimStart('v')
if ([int]($version.Split('.')[0]) -lt 24) { Fail "Node.js $version is too old. Install Node.js 24 or newer from https://nodejs.org." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail 'npm was not found. Reinstall Node.js from https://nodejs.org.' }
Write-Host "Node.js $version"
Run 'node scripts/check-package-target.mjs'

Step 'Installing locked dependencies (npm ci)'
Run 'npm ci --no-audit --no-fund'
Run 'node node_modules\electron\install.js'

Step 'Verifying the application'
Run 'npx prettier --check .'
Run 'npm run lint'
Run 'npm run typecheck'
Run 'npm run test'
Run 'npm run test:integration'
if ($Quick) { Write-Host 'End-to-end and UI tests skipped (-Quick).' -ForegroundColor Yellow } else {
  Run 'npm run test:e2e'
  Run 'npm run test:ui'
}

Step 'Building and packaging the portable app'
Run 'npm run package -- --smoke-test'

$zip = Get-ChildItem -LiteralPath (Join-Path $repo 'release\verified') -Filter '*.zip' | Select-Object -First 1
Write-Host "`nDone." -ForegroundColor Green
Write-Host "Portable folder: $(Join-Path $repo 'release\verified\ZE Browser')  (start with Start.bat)"
if ($zip) { Write-Host "ZIP to copy or share: $($zip.FullName)" }
