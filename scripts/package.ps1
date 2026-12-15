# Builds dist\sloplicker-<version>.zip from the extension folder.
# Entry names use forward slashes so the archive is valid for the Chrome Web Store as well as local use.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$src = Join-Path $root 'extension'
$manifest = Get-Content (Join-Path $src 'manifest.json') -Raw | ConvertFrom-Json
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$zipPath = Join-Path $dist ("sloplicker-" + $manifest.version + ".zip")
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

$zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
try {
  $files = Get-ChildItem $src -Recurse -File | Sort-Object FullName
  foreach ($f in $files) {
    $rel = $f.FullName.Substring($src.Length + 1).Replace('\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $rel, 'Optimal') | Out-Null
  }
} finally { $zip.Dispose() }
$info = Get-Item $zipPath
Write-Output ("Packaged {0} files into {1} ({2:N0} KB)" -f $files.Count, $info.FullName, ($info.Length / 1KB))
