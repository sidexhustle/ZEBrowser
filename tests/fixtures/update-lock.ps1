param([string]$File, [string]$Ready)
$ErrorActionPreference = 'Stop'
$lock = [IO.File]::Open($File, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
try {
  [IO.File]::WriteAllText($Ready, 'ready')
  Start-Sleep -Seconds 120
} finally { $lock.Dispose() }
