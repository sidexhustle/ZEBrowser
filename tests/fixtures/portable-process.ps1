param([Parameter(Mandatory=$true)][string]$Executable, [switch]$Close, [switch]$ShortPath)
$ErrorActionPreference = 'Stop'
if ($ShortPath) {
  $directory = (New-Object -ComObject Scripting.FileSystemObject).GetFolder((Split-Path -Parent $Executable)).ShortPath
  Join-Path $directory (Split-Path -Leaf $Executable)
  exit 0
}
$Executable = (Get-Item -LiteralPath $Executable).FullName

function Get-PortableProcesses {
  $found = @()
  foreach ($process in @(Get-Process -Name 'ZE Browser' -ErrorAction SilentlyContinue)) {
    $path = $process.Path
    if (-not $path) { continue }
    try { $path = (Get-Item -LiteralPath $path -ErrorAction Stop).FullName }
    catch [Management.Automation.ItemNotFoundException] {
      if ($process.HasExited) { continue }
      throw
    }
    if ($path.Equals($Executable, [StringComparison]::OrdinalIgnoreCase)) { $found += $process }
  }
  return $found
}

$ids = @(Get-PortableProcesses | ForEach-Object { $_.Id })
if ($Close) {
  # An app that has just started may not show its window yet (MainWindowHandle 0): keep looking
  # until its window can be closed and every process of this copy has exited, or fail loudly.
  $deadline = [DateTime]::UtcNow.AddSeconds(25)
  while ($true) {
    $running = @(Get-PortableProcesses)
    if ($running.Count -eq 0) { break }
    foreach ($process in $running) {
      $ids += $process.Id
      if ($process.MainWindowHandle -ne 0) {
        $process.CloseMainWindow() | Out-Null
        $left = [Math]::Max(1000, [int]($deadline - [DateTime]::UtcNow).TotalMilliseconds)
        if (-not $process.WaitForExit($left)) { throw 'The disposable application did not close.' }
      }
    }
    if ([DateTime]::UtcNow -gt $deadline) { throw 'The disposable application did not close (no window to close).' }
    Start-Sleep -Milliseconds 250
  }
}
ConvertTo-Json -InputObject @($ids | Select-Object -Unique) -Compress
