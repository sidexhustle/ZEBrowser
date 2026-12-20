$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$files = @(
  (Join-Path $root 'scripts\build-portable.ps1'),
  (Join-Path $root 'scripts\zip-portable.ps1'),
  (Join-Path $root 'resources\portable\tools\update.ps1')
)
foreach ($file in $files) {
  $errors = $null
  [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$errors) | Out-Null
  foreach ($error in $errors) { Write-Error "$file`:$($error.Extent.StartLineNumber): $($error.Message)" }
}
Write-Host 'PowerShell scripts parsed successfully.'
