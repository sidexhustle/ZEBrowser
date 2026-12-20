<#
  Portable updater protocol v1. Program files only; data is never replaced.
  The append-only journal and exclusive lock protect launch/recovery during a same-volume swap.
#>
param(
  [string]$ZipPath,
  [string]$Root,
  [string]$ExpectedSha256,
  [string]$ExpectedVersion,
  [int]$WaitPid = 0,
  [switch]$Restart,
  [switch]$NonInteractive,
  [switch]$ValidateOnly,
  [switch]$RecoverOnly,
  [string]$CleanupDir,
  [string]$JobFile,
  [switch]$LaunchWorker
)
$ErrorActionPreference = 'Stop'
if ($LaunchWorker) {
  if (-not (Test-Path -LiteralPath $JobFile -PathType Leaf)) { throw 'The updater job descriptor is missing.' }
  # Start-Process creates an independent hidden console; Node's detached PowerShell can exit without executing a script.
  $worker = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -WindowStyle Hidden -PassThru -ArgumentList @(
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-JobFile', "`"$JobFile`""
  )
  @{ pid = $worker.Id } | ConvertTo-Json -Compress
  exit 0
}
if ($JobFile) {
  if ((Get-Item -LiteralPath $JobFile).Length -gt 16384) { throw 'The updater job descriptor is too large.' }
  $job = [IO.File]::ReadAllText($JobFile) | ConvertFrom-Json
  if ($job.formatVersion -ne 1 -or $job.sha256 -notmatch '^[a-f0-9]{64}$' -or $job.parentPid -lt 1) { throw 'Invalid updater job descriptor.' }
  $Root = $job.root
  $ZipPath = $job.zip
  $ExpectedSha256 = $job.sha256
  $ExpectedVersion = $job.version
  $WaitPid = [int]$job.parentPid
  $Restart = $true
  $NonInteractive = $true
  $CleanupDir = Split-Path -Parent $JobFile
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
if (-not $Root) { $Root = Split-Path -Parent $PSScriptRoot }
$Root = [IO.Path]::GetFullPath($Root).TrimEnd([IO.Path]::DirectorySeparatorChar)
if (Test-Path -LiteralPath $Root -PathType Container) {
  $Root = (Get-Item -LiteralPath $Root).FullName.TrimEnd([IO.Path]::DirectorySeparatorChar)
}
$appDir = Join-Path $Root 'app'
$previous = Join-Path $Root 'app.previous'
$journalFile = Join-Path $Root '.ze-update-journal'
$lockFile = Join-Path $Root '.ze-update-lock'
$utf8 = New-Object Text.UTF8Encoding($false)
$ownedFiles = @('Start.bat', 'Update.bat', 'README.txt', 'VERSION.txt', 'ZE Browser.ico', 'tools\update.ps1')
$lock = $null
$stage = $null
$swapped = $false
$archive = $null
$failure = $false
$parent = $null
function Program-Path([Diagnostics.Process]$process) {
  $path = $process.Path
  if (-not $path) { return }
  try { (Get-Item -LiteralPath $path -ErrorAction Stop).FullName }
  catch [Management.Automation.ItemNotFoundException] {
    if (-not $process.HasExited) { throw }
  }
}
if ($WaitPid -gt 0) {
  try {
    $process = [Diagnostics.Process]::GetProcessById($WaitPid)
    $path = Program-Path $process
    if ($path -and $path.Equals((Join-Path $appDir 'ZE Browser.exe'), [StringComparison]::OrdinalIgnoreCase)) { $parent = $process }
  } catch [ArgumentException] {} catch [ComponentModel.Win32Exception] {}
}

function Say([string]$message) {
  Write-Host $message
  $logDir = Join-Path $Root 'data\updates'
  [IO.Directory]::CreateDirectory($logDir) | Out-Null
  [IO.File]::AppendAllText((Join-Path $logDir 'update.log'), "$message`r`n", $utf8)
}

function Move-Program-Directory([string]$source, [string]$destination) {
  $deadline = [DateTime]::UtcNow.AddSeconds(10)
  $delay = 100
  $waiting = $false
  while ($true) {
    if (-not [IO.Directory]::Exists($source) -or [IO.Directory]::Exists($destination)) {
      throw 'The program directories changed during replacement. Keep data and app.previous and retry recovery.'
    }
    if (@(Program-Processes).Count -gt 0) { throw 'ZE Browser is still running. No further program files were replaced.' }
    try {
      [IO.Directory]::Move($source, $destination)
      return
    } catch {
      $failure = $_.Exception.GetBaseException()
      $code = $failure.HResult -band 0xFFFF
      $facility = ($failure.HResult -shr 16) -band 0x1FFF
      if ($facility -ne 7 -or $code -notin @(5, 32, 33)) { throw }
      if (-not $waiting) { Say "Waiting for Windows to release program files (error $code)."; $waiting = $true }
      if ([DateTime]::UtcNow -ge $deadline) { throw 'The program files are still locked or not writable. Close applications using this folder, check its permissions and retry.' }
      Start-Sleep -Milliseconds $delay
      $delay = [Math]::Min(500, $delay * 2)
    }
  }
}

function Write-Result([string]$status, [string]$version, [string]$message) {
  $dir = Join-Path $Root 'data\updates'
  [IO.Directory]::CreateDirectory($dir) | Out-Null
  $file = Join-Path $dir 'result.json'
  $value = @{ formatVersion = 1; status = $status; version = $version; message = $message } | ConvertTo-Json -Compress
  [IO.File]::WriteAllText("$file.tmp", $value, $utf8)
  if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
  [IO.File]::Move("$file.tmp", $file)
}

function Check-Directory([string]$path) {
  if (Test-Path -LiteralPath $path) {
    if ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint) {
      throw "Refusing a linked program directory: $path"
    }
    if (Test-Path -LiteralPath (Join-Path $path 'data')) { throw "Personal data was found inside $path. Nothing there will be deleted." }
  }
}

function Append-Journal([string]$phase, [string]$name, [string]$version) {
  $value = @{ formatVersion = 1; phase = $phase; stage = $name; version = $version; updaterPid = $PID } | ConvertTo-Json -Compress
  $bytes = $utf8.GetBytes("$value`n")
  $stream = [IO.File]::Open($journalFile, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::Read)
  try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
}

function Read-Journal {
  $last = $null
  $lines = [IO.File]::ReadAllLines($journalFile, $utf8)
  for ($index = 0; $index -lt $lines.Length; $index++) {
    if (-not $lines[$index].Trim()) { continue }
    try { $record = $lines[$index] | ConvertFrom-Json } catch {
      if ($index -eq $lines.Length - 1 -and $last) { Say 'Ignored an interrupted final journal write.'; break }
      throw 'The update journal is damaged. Keep app.previous and data; do not reset the folder.'
    }
    if ($record.formatVersion -ne 1 -or $record.phase -notin @('prepared', 'swapping', 'old-moved', 'new-moved', 'restoring', 'restored', 'complete') -or
        $record.stage -notmatch '^\.ze-update-[a-f0-9]{32}$' -or $record.version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$') {
      throw 'The update journal is invalid. No program files were changed by recovery.'
    }
    $last = $record
  }
  if (-not $last) { throw 'The update journal is empty. Keep app.previous and data and retry the update.' }
  return $last
}

function Restore-Previous {
  $record = $null
  if (Test-Path -LiteralPath $journalFile) {
    $record = Read-Journal
    if ($record.phase -ne 'restored') { Append-Journal 'restoring' $record.stage $record.version }
  }
  Check-Directory $appDir
  Check-Directory $previous
  if (Test-Path -LiteralPath (Join-Path $previous 'ZE Browser.exe')) {
    if (Test-Path -LiteralPath $appDir) { Remove-Item -LiteralPath $appDir -Recurse -Force }
    Move-Program-Directory $previous $appDir
  } elseif (-not (Test-Path -LiteralPath (Join-Path $appDir '.ze-portable-files')) -and $record.phase -ne 'restored') {
    throw 'No previous program files are available for rollback.'
  }
  $backup = Join-Path $appDir '.ze-portable-files'
  foreach ($file in $ownedFiles) {
    $source = Join-Path $backup $file
    if (Test-Path -LiteralPath $source) {
      [IO.Directory]::CreateDirectory((Split-Path -Parent (Join-Path $Root $file))) | Out-Null
      Copy-Item -LiteralPath $source -Destination (Join-Path $Root $file) -Force
    }
    if ($record) { Append-Journal 'restored' $record.stage $record.version }
  }
  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force }
}

function Recover-Interrupted {
  if (-not (Test-Path -LiteralPath $journalFile)) { return }
  $record = Read-Journal
  if ($record.phase -eq 'complete' -and (Test-Path -LiteralPath (Join-Path $appDir 'ZE Browser.exe'))) {
    Write-Result 'updated' $record.version 'The update completed before it was interrupted.'
  } else {
    if ($record.phase -in @('old-moved', 'new-moved', 'restoring', 'restored') -or -not (Test-Path -LiteralPath $appDir) -or
        ($record.phase -eq 'swapping' -and (Test-Path -LiteralPath $previous))) { Restore-Previous }
    Write-Result 'failed' $record.version 'An interrupted update was rolled back. Your personal data was not changed.'
  }
  $oldStage = Join-Path $Root $record.stage
  if (Test-Path -LiteralPath $oldStage) { Check-Directory $oldStage; Remove-Item -LiteralPath $oldStage -Recurse -Force }
  Remove-Item -LiteralPath $journalFile -Force
}

function Program-Processes {
  @(Get-Process -Name 'ZE Browser' -ErrorAction SilentlyContinue | Where-Object {
    $path = Program-Path $_
    $path -and ($path.StartsWith("$appDir\", [StringComparison]::OrdinalIgnoreCase) -or
               $path.StartsWith("$previous\", [StringComparison]::OrdinalIgnoreCase))
  })
}

function Other-ProgramProcesses {
  $running = @(Program-Processes)
  if ($WaitPid -eq 0) { return $running }
  # Electron renderers and GPU/network helpers use the same executable as their main process.
  $family = New-Object 'Collections.Generic.HashSet[int]'
  [void]$family.Add($WaitPid)
  Add-Type -AssemblyName System.Management
  $searcher = New-Object Management.ManagementObjectSearcher("SELECT ProcessId, ParentProcessId FROM Win32_Process WHERE Name = 'ZE Browser.exe'")
  try { $rows = @($searcher.Get() | ForEach-Object { @{ ProcessId = $_.ProcessId; ParentProcessId = $_.ParentProcessId } }) }
  finally { $searcher.Dispose() }
  do {
    $added = $false
    foreach ($row in $rows) {
      if ($family.Contains([int]$row.ParentProcessId) -and $family.Add([int]$row.ProcessId)) { $added = $true }
    }
  } while ($added)
  @($running | Where-Object { -not $family.Contains($_.Id) -and -not $_.HasExited })
}

function Archive-Hash([string]$file) {
  $algorithm = [Security.Cryptography.SHA256]::Create()
  $stream = [IO.File]::OpenRead($file)
  try { return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
  finally { $stream.Dispose(); $algorithm.Dispose() }
}

function Check-Archive([IO.Compression.ZipArchive]$archive) {
  if ($archive.Entries.Count -gt 10000) { throw 'The update has too many files.' }
  $seen = New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
  [long]$total = 0
  foreach ($entry in $archive.Entries) {
    $name = $entry.FullName
    if ($name.Contains('\') -or $name.Contains(':') -or $name.StartsWith('/') -or $name.Length -gt 500) { throw "Unsafe archive path: $name" }
    $parts = $name.TrimEnd('/').Split('/')
    if ($parts[0] -ne 'ZE Browser' -or $parts.Length -lt 1) { throw 'The archive is not a ZE Browser portable package.' }
    foreach ($part in $parts) {
      if (-not $part -or $part -eq '.' -or $part -eq '..' -or $part -match '[. ]$' -or
          $part -match '^(?i:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)') { throw "Unsafe archive component: $part" }
    }
    if (-not $seen.Add($name.TrimEnd('/'))) { throw "Duplicate archive path: $name" }
    if ($parts.Length -gt 1 -and $parts[1] -notin @('app', 'tools', 'Start.bat', 'Update.bat', 'README.txt', 'VERSION.txt', 'ZE Browser.ico')) {
      throw 'The update contains unexpected files or personal data.'
    }
    if ($parts.Length -gt 2 -and $parts[1] -eq 'app' -and $parts[2] -in @('data', '.ze-portable-files')) { throw 'The update contains personal data or rollback files inside its program folder.' }
    if (($entry.ExternalAttributes -band 0x400) -ne 0 -or (($entry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000) {
      throw 'Links are not allowed in update archives.'
    }
    $total += $entry.Length
    if ($entry.Length -gt 1073741824 -or $total -gt 2147483648 -or
        ($entry.Length -gt 1048576 -and $entry.Length / [Math]::Max(1, $entry.CompressedLength) -gt 1000)) {
      throw 'The update expands beyond the supported size.'
    }
  }
  foreach ($required in @('ZE Browser/app/ZE Browser.exe', 'ZE Browser/VERSION.txt', 'ZE Browser/tools/update.ps1')) {
    if (-not $archive.GetEntry($required)) { throw "Missing update file: $required" }
  }
  $versionEntry = $archive.GetEntry('ZE Browser/VERSION.txt')
  if ($versionEntry.Length -gt 256) { throw 'Invalid version file.' }
  $reader = New-Object IO.StreamReader($versionEntry.Open())
  try { $version = $reader.ReadToEnd().Trim().Trim([char]0xFEFF) } finally { $reader.Dispose() }
  if ($version -notmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$') { throw 'Unsupported update version.' }
  if ($ExpectedVersion -and $version -ne $ExpectedVersion) { throw 'The archive does not contain the expected release version.' }
  $oldVersion = [IO.File]::ReadAllText((Join-Path $Root 'VERSION.txt')).Trim()
  $oldCore = ($oldVersion -split '[-+]')[0]
  $newCore = ($version -split '[-+]')[0]
  if ([version]$newCore -lt [version]$oldCore) { throw 'Downgrades are refused because older programs may not read newer data.' }
  $drive = New-Object IO.DriveInfo([IO.Path]::GetPathRoot($Root))
  if ($drive.AvailableFreeSpace -lt $total + 10485760) { throw 'Not enough free space for the update.' }
  return $version
}

try {
  # Root may contain data; reject only root links and data mistakenly placed in program directories.
  if (-not (Test-Path -LiteralPath $Root -PathType Container) -or
      ((Get-Item -LiteralPath $Root).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid or linked portable root.' }
  if ($Root -eq [IO.Path]::GetPathRoot($Root).TrimEnd([IO.Path]::DirectorySeparatorChar)) { throw 'A drive root is not a portable folder.' }
  if (-not (Test-Path -LiteralPath (Join-Path $Root 'VERSION.txt'))) { throw 'This is not a ZE Browser portable folder.' }
  Set-Location -LiteralPath $Root
  Check-Directory $appDir
  Check-Directory $previous
  if (-not $ValidateOnly) {
    Say 'Portable update worker started.'
    if (Test-Path -LiteralPath $lockFile) {
      if (-not $RecoverOnly -and $WaitPid -eq 0) { throw 'An update is already starting or running.' }
      if ($RecoverOnly -and -not (Test-Path -LiteralPath $journalFile) -and
          (([DateTime]::UtcNow - (Get-Item -LiteralPath $lockFile).LastWriteTimeUtc).TotalSeconds -lt 60 -or @(Program-Processes).Count -gt 0)) {
        throw 'An update is starting. Wait a minute and try Start.bat again.'
      }
    }
    try { $lock = [IO.File]::Open($lockFile, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None) }
    catch { throw 'Another update is running. Wait for it to finish.' }
    Recover-Interrupted
  }
  if ($RecoverOnly) {
    if (-not (Test-Path -LiteralPath (Join-Path $appDir 'ZE Browser.exe')) -and
        (Test-Path -LiteralPath (Join-Path $previous 'ZE Browser.exe'))) { Restore-Previous }
    if (-not (Test-Path -LiteralPath (Join-Path $appDir 'ZE Browser.exe'))) { throw 'Program files are missing. Use Update.bat with the portable ZIP; keep the data folder.' }
  }
  else {
    if (-not $ZipPath) {
      if ($NonInteractive) { throw 'No update archive was supplied.' }
      Add-Type -AssemblyName System.Windows.Forms
      $dialog = New-Object Windows.Forms.OpenFileDialog
      $dialog.Title = 'Choose the ZE Browser portable ZIP'
      $dialog.Filter = 'ZE Browser portable (*.zip)|*.zip'
      if ($dialog.ShowDialog() -ne 'OK') { throw 'No archive was chosen.' }
      $ZipPath = $dialog.FileName
    }
    if (-not (Test-Path -LiteralPath $ZipPath -PathType Leaf)) { throw 'The update archive was not found.' }
    if ((Get-Item -LiteralPath $ZipPath).Length -gt 1073741824) { throw 'The update download is too large.' }
    $archive = [IO.Compression.ZipFile]::OpenRead($ZipPath)
    if ($ExpectedSha256 -and (Archive-Hash $ZipPath) -ne $ExpectedSha256) { throw 'The update checksum is incorrect.' }
    $version = Check-Archive $archive
    $other = @(Other-ProgramProcesses)
    if ($other.Count -gt 0) { throw 'Close other ZE Browser processes from this portable folder before updating.' }
    if ($ValidateOnly) { Write-Host "Validated portable update $version"; exit 0 }
    $name = '.ze-update-' + [Guid]::NewGuid().ToString('N')
    $stage = Join-Path $Root $name
    Append-Journal 'prepared' $name $version
    if ($CleanupDir -and (Test-Path -LiteralPath (Join-Path $CleanupDir 'cancel'))) { throw 'The updater was cancelled before application shutdown.' }
    if ($WaitPid -gt 0) {
      if ($parent -and -not $parent.HasExited -and -not $parent.WaitForExit(30000)) { throw 'ZE Browser did not close for the update. Close it and try again.' }
    }
    for ($attempt = 0; $attempt -lt 40 -and @(Program-Processes).Count -gt 0; $attempt++) { Start-Sleep -Milliseconds 250 }
    if (@(Program-Processes).Count -gt 0) { throw 'ZE Browser is still running. No program files were replaced.' }
    if (Test-Path -LiteralPath $stage) { throw 'The update staging directory already exists.' }
    [IO.Directory]::CreateDirectory($stage) | Out-Null
    $backup = Join-Path $appDir '.ze-portable-files'
    [IO.Directory]::CreateDirectory($backup) | Out-Null
    foreach ($file in $ownedFiles) {
      $source = Join-Path $Root $file
      if (Test-Path -LiteralPath $source) {
        [IO.Directory]::CreateDirectory((Split-Path -Parent (Join-Path $backup $file))) | Out-Null
        Copy-Item -LiteralPath $source -Destination (Join-Path $backup $file) -Force
      }
    }
    [IO.Compression.ZipFileExtensions]::ExtractToDirectory($archive, $stage)
    $newRoot = Join-Path $stage 'ZE Browser'
    $newApp = Join-Path $newRoot 'app'
    if (Test-Path -LiteralPath $previous) {
      if (-not (Test-Path -LiteralPath (Join-Path $previous 'ZE Browser.exe'))) { throw 'The previous-version folder contains unknown files.' }
      Remove-Item -LiteralPath $previous -Recurse -Force
    }
    Append-Journal 'swapping' $name $version
    Move-Program-Directory $appDir $previous
    $swapped = $true
    Append-Journal 'old-moved' $name $version
    Move-Program-Directory $newApp $appDir
    Append-Journal 'new-moved' $name $version
    foreach ($file in $ownedFiles) {
      # cmd re-reads running batch files; keep a manual Update.bat invocation immutable.
      if ($file -eq 'Update.bat' -and -not $NonInteractive) { continue }
      $source = Join-Path $newRoot $file
      if (Test-Path -LiteralPath $source) {
        [IO.Directory]::CreateDirectory((Split-Path -Parent (Join-Path $Root $file))) | Out-Null
        Copy-Item -LiteralPath $source -Destination (Join-Path $Root $file) -Force
      }
    }
    Append-Journal 'complete' $name $version
    Write-Result 'updated' $version 'Program files updated. Your personal data was kept.'
    Remove-Item -LiteralPath $journalFile -Force
    Say "ZE Browser updated to $version. The previous program files are kept in app.previous."
  }
} catch {
  $message = $_.Exception.Message
  if ($swapped) {
    try {
      Restore-Previous
      if (Test-Path -LiteralPath $journalFile) { Remove-Item -LiteralPath $journalFile -Force }
      $message += ' Previous program files were restored.'
    } catch { $message += " Rollback needs recovery: $($_.Exception.Message)" }
  } elseif ($stage -and (Test-Path -LiteralPath $journalFile)) {
    Remove-Item -LiteralPath $journalFile -Force
  }
  Write-Host "Update not done: $message" -ForegroundColor Red
  if (-not $ValidateOnly) {
    Say "Update failed: $message"
    Write-Result 'failed' $ExpectedVersion $message
  }
  $failure = $true
} finally {
  if ($archive) { $archive.Dispose() }
  if ($stage -and (Test-Path -LiteralPath $stage) -and -not (Test-Path -LiteralPath $journalFile)) {
    Remove-Item -LiteralPath $stage -Recurse -Force
  }
  if ($lock) {
    $lock.Dispose()
    try { Remove-Item -LiteralPath $lockFile -Force } catch { Write-Warning 'The finished update lock could not be removed.' }
  }
}
if ($Restart -and -not (Test-Path -LiteralPath $journalFile) -and (Test-Path -LiteralPath (Join-Path $appDir 'ZE Browser.exe'))) {
  $canRestart = $true
  if ($parent -and -not $parent.HasExited) { $canRestart = $parent.WaitForExit(30000) }
  if ($canRestart) {
    try {
      # ProcessStartInfo uses literal paths; Start-Process resolves brackets as wildcard/provider paths.
      $start = New-Object Diagnostics.ProcessStartInfo
      $start.FileName = Join-Path $appDir 'ZE Browser.exe'
      $start.WorkingDirectory = $Root
      $start.UseShellExecute = $false
      $started = [Diagnostics.Process]::Start($start)
      Say "Started the updated application (PID $($started.Id))."
    } catch {
      Say "Program files were updated, but restart failed: $($_.Exception.Message)"
      Write-Result 'failed' $ExpectedVersion 'Program files were updated, but Windows could not restart ZE Browser. Use Start.bat. Your personal data was kept.'
      $failure = $true
    }
  } else {
    Say 'Program files were updated, but the previous process did not close for restart.'
    Write-Result 'failed' $ExpectedVersion 'The previous process did not close. Use Start.bat after it closes; your personal data was kept.'
    $failure = $true
  }
}
if ($CleanupDir) {
  $resolved = [IO.Path]::GetFullPath($CleanupDir).TrimEnd([IO.Path]::DirectorySeparatorChar)
  $tempRoot = [IO.Path]::GetTempPath().TrimEnd([IO.Path]::DirectorySeparatorChar)
  if ((Split-Path -Parent $resolved) -eq $tempRoot -and (Split-Path -Leaf $resolved) -match '^ze-update-[a-zA-Z0-9_-]{6,}$' -and
      (Split-Path -Parent $PSCommandPath) -eq $resolved -and -not ((Get-Item -LiteralPath $resolved).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}
if ($failure) { exit 1 }
