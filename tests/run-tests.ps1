# Runs the automated tests in headless Chrome and Brave (whichever are installed).
# Each test page prints its result to the browser console; this script reads it
# from the browser's log, then closes the browser.
#
# Usage:  powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1 [-Report] [-Only Chrome|Brave]
param([switch]$Report, [string]$Only = '')
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$browsers = [ordered]@{
  Chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
  Brave  = "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe"
}
$pages = 'run.html', 'content.html?layout=new', 'content.html'
$failed = 0
$ran = 0

function Invoke-TestPage([string]$exe, [string]$url, [int]$timeoutSec) {
  $tag = 'sf-test-' + [guid]::NewGuid().ToString('N')
  $profile = Join-Path $env:TEMP $tag
  $log = Join-Path $env:TEMP "$tag.log"
  $argList = @('--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--enable-logging=stderr', '--v=0',
    "--user-data-dir=$profile", '--window-size=1280,900', $url)
  $p = Start-Process -FilePath $exe -ArgumentList $argList -RedirectStandardError $log -RedirectStandardOutput "$log.out" -PassThru -WindowStyle Hidden
  $json = $null
  $deadline = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 700
    $text = ''
    try {
      $fs = [System.IO.File]::Open($log, 'Open', 'Read', 'ReadWrite')
      $sr = New-Object System.IO.StreamReader($fs)
      $text = $sr.ReadToEnd()
      $sr.Dispose(); $fs.Dispose()
    } catch { }
    if ($text -match 'SFTEST-B64:([A-Za-z0-9+/=]+):END') {
      $json = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($Matches[1]))
      break
    }
    if ($p.HasExited) { Start-Sleep -Milliseconds 300; if ($p.HasExited -and -not $json) { break } }
  }
  # Close only the browser processes this function started (matched by their unique profile folder).
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($tag) -and $_.ProcessId -ne $PID } |
    ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch { } }
  Start-Sleep -Milliseconds 400
  Remove-Item $log, "$log.out" -ErrorAction SilentlyContinue
  Remove-Item $profile -Recurse -Force -ErrorAction SilentlyContinue
  return $json
}

foreach ($name in $browsers.Keys) {
  if ($Only -and $Only -ne $name) { continue }
  $exe = $browsers[$name]
  if (-not (Test-Path $exe)) { Write-Output "[$name] not installed, skipped"; continue }
  $version = (Get-Item $exe).VersionInfo.ProductVersion
  foreach ($page in $pages) {
    $parts = $page.Split('?')
    $file = Join-Path $here $parts[0]
    if (-not (Test-Path $file)) { continue }
    $ran++
    $target = ([System.Uri]$file).AbsoluteUri
    if ($parts.Count -gt 1) { $target += '?' + $parts[1] }
    $json = Invoke-TestPage $exe $target 150
    if (-not $json) {
      Write-Output "[$name $version] $page : NO RESULT (page did not finish)"
      $failed++
      continue
    }
    $r = $json | ConvertFrom-Json
    Write-Output "[$name $version] $($r.suite): $($r.passed)/$($r.total) passed"
    foreach ($t in $r.results) { if (-not $t.ok) { Write-Output "    FAIL  $($t.name)  --  $($t.error)" } }
    $failed += $r.failed
    if ($Report -and $r.extra.evaluation) {
      $e = $r.extra.evaluation
      Write-Output "    dataset: $($e.size) posts ($($e.slop) slop, $($e.human) human); avg classify $($r.extra.avgClassifyMs) ms"
      foreach ($t in $e.thresholds) { Write-Output ("    score >= {0,3}: recall {1:P1}  false-positive rate {2:P1}  precision {3:P1}  (tp {4} fn {5} fp {6} tn {7})" -f $t.threshold, $t.recall, $t.fpRate, $t.precision, $t.tp, $t.fn, $t.fp, $t.tn) }
      foreach ($k in $e.byKind.PSObject.Properties) { Write-Output ("    {0,-10} n={1,3}  flagged={2,3}  mean score={3}" -f $k.Name, $k.Value.n, $k.Value.flagged, $k.Value.mean) }
      foreach ($x in $e.falsePositives) { Write-Output "    false positive [$($x.score)] $($x.text -replace '\s+', ' ')" }
      foreach ($x in $e.falseNegatives) { Write-Output "    false negative [$($x.score)] $($x.text -replace '\s+', ' ')" }
      Write-Output "    highest-scoring human posts:"; foreach ($x in $e.humanTop) { Write-Output "      $($x -replace '\s+', ' ')" }
      Write-Output "    lowest-scoring slop posts:"; foreach ($x in $e.slopBottom) { Write-Output "      $($x -replace '\s+', ' ')" }
    }
    if ($Report -and $r.extra.scanMs -ne $null) { Write-Output "    last timeline scan took $($r.extra.scanMs) ms across $($r.extra.scans) scans" }
  }
}
if ($ran -eq 0) { Write-Output 'No supported browser found.'; exit 2 }
if ($failed) { Write-Output "$failed test(s) failed."; exit 1 }
Write-Output 'All tests passed.'
