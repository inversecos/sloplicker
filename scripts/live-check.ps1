# Live smoke test: loads the unpacked extension into a real (visible) browser
# window with a throw-away profile, opens a public x.com page and reports what
# the content script and service worker actually did there.
#
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\live-check.ps1 -Browser Brave [-Url https://x.com/NASA]
#
# No account is used and nothing is posted. The browser is closed afterwards.
param([ValidateSet('Chrome', 'Brave')][string]$Browser = 'Brave', [string]$Url = 'https://x.com/NASA', [int]$Port = 9377, [int]$WaitSec = 14)
$ErrorActionPreference = 'Stop'
$exe = @{ Chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"; Brave = "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe" }[$Browser]
if (-not (Test-Path $exe)) { Write-Output "$Browser is not installed."; exit 2 }
$ext = (Resolve-Path (Join-Path $PSScriptRoot '..\extension')).Path
$tag = 'sf-live-' + [guid]::NewGuid().ToString('N')
$profile = Join-Path $env:TEMP $tag

function Invoke-Cdp([string]$wsUrl, [string]$expression) {
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ct = [Threading.CancellationToken]::None
  $ws.ConnectAsync([Uri]$wsUrl, $ct).Wait(8000) | Out-Null
  $payload = @{ id = 1; method = 'Runtime.evaluate'; params = @{ expression = $expression; returnByValue = $true; awaitPromise = $true } } | ConvertTo-Json -Depth 6 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($payload)
  $ws.SendAsync((New-Object System.ArraySegment[byte] -ArgumentList @(, $bytes)), 'Text', $true, $ct).Wait(8000) | Out-Null
  $buf = New-Object byte[] 65536
  $deadline = (Get-Date).AddSeconds(20)
  $result = $null
  while ((Get-Date) -lt $deadline -and -not $result) {
    $ms = New-Object System.IO.MemoryStream
    do {
      $task = $ws.ReceiveAsync((New-Object System.ArraySegment[byte] -ArgumentList @(, $buf)), $ct)
      if (-not $task.Wait(20000)) { break }
      $ms.Write($buf, 0, $task.Result.Count)
    } while (-not $task.Result.EndOfMessage)
    $text = [Text.Encoding]::UTF8.GetString($ms.ToArray())
    if ($text -match '"id":1[,}]') { $result = $text | ConvertFrom-Json }
  }
  try { $ws.CloseAsync('NormalClosure', '', $ct).Wait(2000) | Out-Null } catch { }
  if (-not $result) { return $null }
  if ($result.result.exceptionDetails) { return "EXCEPTION: " + ($result.result.exceptionDetails | ConvertTo-Json -Depth 4 -Compress) }
  return $result.result.result.value
}

function Get-Targets {
  foreach ($attempt in 1..4) {
    try { return Invoke-RestMethod "http://127.0.0.1:$Port/json/list" -TimeoutSec 5 -DisableKeepAlive }
    catch { if ($attempt -eq 4) { throw }; Start-Sleep -Milliseconds 700 }
  }
}

$argList = @("--user-data-dir=$profile", "--remote-debugging-port=$Port", "--load-extension=$ext",
  '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', '--no-default-browser-check',
  '--window-size=1400,1000', $Url)
$proc = Start-Process -FilePath $exe -ArgumentList $argList -PassThru -RedirectStandardError "$profile.err" -RedirectStandardOutput "$profile.out"
try {
  $targets = $null
  foreach ($try in 1..30) {
    Start-Sleep -Seconds 1
    try { $targets = Get-Targets; break } catch { }
  }
  if (-not $targets) {
    Write-Output "The browser did not open its debugging port. Its log says:"
    Get-Content "$profile.err" -TotalCount 12 -ErrorAction SilentlyContinue
    exit 1
  }
  Start-Sleep -Seconds $WaitSec
  $targets = Get-Targets
  $page = $targets | Where-Object { $_.type -eq 'page' -and $_.url -match '^https://(x|twitter)\.com' } | Select-Object -First 1
  $sw = $targets | Where-Object { $_.type -eq 'service_worker' -and $_.url -match 'background/service-worker\.js' } | Select-Object -First 1
  Write-Output "browser: $Browser $((Get-Item $exe).VersionInfo.ProductVersion)"
  Write-Output "extension service worker running: $([bool]$sw)"
  if (-not $page) { Write-Output "No x.com page target found. Open targets: $(($targets | ForEach-Object { $_.type + ' ' + $_.url }) -join ' | ')"; exit 1 }

  $probe = @'
(() => {
  const q = (s) => document.querySelectorAll(s);
  const pc = document.querySelector('[data-testid="primaryColumn"]'), sc = document.querySelector('[data-testid="sidebarColumn"]');
  const arts = q('article[data-testid="tweet"]');
  const first = arts[0];
  return JSON.stringify({
    url: location.href, title: document.title.slice(0, 60),
    contentScript: document.documentElement.dataset.sfInstance || null, theme: document.documentElement.dataset.sfTheme || null,
    primaryColumn: !!pc, sidebarColumn: !!sc, gapPx: pc && sc ? Math.round(sc.getBoundingClientRect().left - pc.getBoundingClientRect().right) : null,
    articles: arts.length, withText: q('article[data-testid="tweet"] [data-testid="tweetText"]').length,
    withPermalink: Array.from(arts).filter((a) => a.querySelector('a[href*="/status/"] time')).length,
    withAvatar: q('article[data-testid="tweet"] [data-testid="Tweet-User-Avatar"]').length,
    withUserName: q('article[data-testid="tweet"] [data-testid="User-Name"]').length,
    socialContext: q('article [data-testid="socialContext"]').length,
    badges: Array.from(q('.sf-badge')).slice(0, 40).map((b) => {
      const art = b.parentElement.querySelector('article'); const br = b.getBoundingClientRect(); const ar = art ? art.getBoundingClientRect() : null;
      return { score: b.querySelector('.sf-chip').textContent, pos: b.dataset.pos, visible: br.width > 0 && br.height > 0,
        rightOfPost: ar ? br.left >= ar.right - 1 : null, opacity: art ? getComputedStyle(art).opacity : null };
    }),
    placeholders: q('.sf-placeholder').length, collapsed: q('article.sf-collapsed').length, loginWall: /log in|sign in/i.test(document.body.innerText.slice(0, 3000)),
    scrollY: Math.round(scrollY), firstParentTag: first && first.parentElement ? first.parentElement.tagName + ' pos=' + getComputedStyle(first.parentElement).position : null
  });
})()
'@
  $bg = 'SF._background.handle({type:"diagnostics"}).then(async (d) => JSON.stringify({ permissionsOk: d.permissionsOk, tabs: d.tabs.map((t) => ({ path: t.path, connected: t.connected, diag: t.diag && { pageType: t.diag.pageType, timelineFound: t.diag.timelineFound, articlesInDom: t.diag.articlesInDom, discovered: t.diag.discovered, classified: t.diag.classified, lastScanMs: t.diag.lastScanMs, scans: t.diag.scans, errors: t.diag.errors, backgroundOk: t.diag.backgroundOk } })), stats: (await SF._background.handle({type:"getStats"})).all }))'

  Write-Output "--- page after load ---"
  Write-Output (Invoke-Cdp $page.webSocketDebuggerUrl $probe)

  Write-Output "--- scrolling to load more posts ---"
  foreach ($i in 1..5) { Invoke-Cdp $page.webSocketDebuggerUrl 'window.scrollBy(0, 2500); 1' | Out-Null; Start-Sleep -Milliseconds 1800 }
  Write-Output (Invoke-Cdp $page.webSocketDebuggerUrl $probe)

  $targets = Get-Targets
  $sw = $targets | Where-Object { $_.type -eq 'service_worker' -and $_.url -match 'background/service-worker\.js' } | Select-Object -First 1
  if ($sw) {
    Start-Sleep -Seconds 2
    Write-Output "--- service worker diagnostics and analytics ---"
    Write-Output (Invoke-Cdp $sw.webSocketDebuggerUrl $bg)

    Write-Output "--- forcing every post to be flagged (temporary custom phrase) to check the badge on X's real layout ---"
    Invoke-Cdp $sw.webSocketDebuggerUrl 'chrome.storage.local.set({settings: Object.assign({}, SF.DEFAULT_SETTINGS, {customPhrases: [{pattern: "/[a-z]{2,}/", weight: 40}]})}).then(() => 1)' | Out-Null
    Start-Sleep -Seconds 2
    Write-Output (Invoke-Cdp $page.webSocketDebuggerUrl $probe)

    Write-Output "--- hide mode ---"
    Invoke-Cdp $sw.webSocketDebuggerUrl 'chrome.storage.local.set({settings: Object.assign({}, SF.DEFAULT_SETTINGS, {mode: "hide", hideThreshold: 30, customPhrases: [{pattern: "/[a-z]{2,}/", weight: 40}]})}).then(() => 1)' | Out-Null
    Start-Sleep -Seconds 2
    Write-Output (Invoke-Cdp $page.webSocketDebuggerUrl $probe)
    Start-Sleep -Seconds 2
    Write-Output "--- final analytics ---"
    Write-Output (Invoke-Cdp $sw.webSocketDebuggerUrl $bg)
  } else {
    Write-Output "Service worker target not found (extension not loaded?). Targets: $(($targets | ForEach-Object { $_.type + ' ' + $_.url }) -join ' | ')"
  }
}
finally {
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($tag) -and $_.ProcessId -ne $PID } |
    ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch { } }
  Start-Sleep -Milliseconds 800
  Remove-Item $profile -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item "$profile.err", "$profile.out" -ErrorAction SilentlyContinue
}
