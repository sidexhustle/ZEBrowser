param([string]$Manifest, [string]$Archive)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stream = [IO.File]::Open($Archive, [IO.FileMode]::CreateNew)
$zip = New-Object IO.Compression.ZipArchive($stream, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($item in ([IO.File]::ReadAllText($Manifest) | ConvertFrom-Json)) {
    $entry = $zip.CreateEntry($item.name)
    if ($null -ne $item.attributes) { $entry.ExternalAttributes = [int]$item.attributes }
    $writer = New-Object IO.StreamWriter($entry.Open(), (New-Object Text.UTF8Encoding($false)))
    try { $writer.Write($item.content) } finally { $writer.Dispose() }
  }
} finally { $zip.Dispose(); $stream.Dispose() }
