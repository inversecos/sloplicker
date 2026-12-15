# Generates the Sloplicker icons (a pink lollipop on a pink gradient tile) with System.Drawing.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\extension\icons'
New-Item -ItemType Directory -Force $out | Out-Null

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

foreach ($size in 16, 32, 48, 128) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.PixelOffsetMode = 'HighQuality'
  $g.Clear([System.Drawing.Color]::Transparent)
  $s = $size / 128.0

  # tile: hot pink to soft pink
  $rect = New-Object System.Drawing.RectangleF 0, 0, $size, $size
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(255, 196, 84, 134)), ([System.Drawing.Color]::FromArgb(255, 214, 122, 162)), 45.0
  $tile = New-RoundedPath 0 0 $size $size (30 * $s)
  $g.FillPath($bg, $tile)

  $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
  $pink = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 196, 84, 134))

  # stick (drawn first, behind the candy)
  $stickPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), (9 * $s)
  $stickPen.StartCap = 'Round'; $stickPen.EndCap = 'Round'
  $g.DrawLine($stickPen, (70 * $s), (72 * $s), (100 * $s), (108 * $s))

  # candy: white disc with pink rings
  $cx = 54 * $s; $cy = 52 * $s
  foreach ($ring in @(@(34, $white), @(25, $pink), @(16, $white), @(7, $pink))) {
    $r = $ring[0] * $s
    if ($size -le 16 -and $ring[0] -lt 25) { continue }   # too small to read at 16px
    $g.FillEllipse($ring[1], ($cx - $r), ($cy - $r), ($r * 2), ($r * 2))
  }

  $g.Dispose()
  $file = Join-Path $out "icon$size.png"
  $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Output "wrote $file"
}
