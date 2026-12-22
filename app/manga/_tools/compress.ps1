# Makes smaller copies of the chapter PDFs for the private reader at /manga/.
# Your originals are only read, never changed. Copies go to a new folder.
#
#   powershell -ExecutionPolicy Bypass -File compress.ps1 -Source "S:\Manga" -Out "S:\Manga-web"
#
# Needs Ghostscript (https://ghostscript.com/releases/gsdnld.html, the 64-bit
# Windows installer). Images are resampled to -Dpi and saved as JPEG at
# -Quality. A copy that comes out bigger than the original, or that
# Ghostscript can't open again, is replaced by the original file.
param(
  [string]$Source = "S:\Manga",
  [string]$Out = "S:\Manga-web",
  [int]$Dpi = 150,
  [int]$Quality = 75
)
$ErrorActionPreference = "Stop"

$gs = (Get-Command gswin64c.exe -ErrorAction SilentlyContinue).Source
if (-not $gs) { $gs = Get-ChildItem "C:\Program Files\gs\*\bin\gswin64c.exe" -ErrorAction SilentlyContinue | Select-Object -Last 1 -ExpandProperty FullName }
if (-not $gs) { throw "Ghostscript (gswin64c.exe) not found. Install it first." }
if ((Resolve-Path $Source).Path -eq [IO.Path]::GetFullPath($Out)) { throw "-Out must be a different folder from -Source." }

New-Item -ItemType Directory -Force -Path $Out | Out-Null

# The page, assets and robots.txt are copied unchanged.
Copy-Item (Join-Path $Source "index.html") $Out -Force
Copy-Item (Join-Path $Source "robots.txt") $Out -Force
Copy-Item (Join-Path $Source "reader-assets") $Out -Recurse -Force

# Chapter PDFs in the folder and in sub-folders such as Ragnarok\ (served
# at /manga/Ragnarok/). Each copy keeps its relative path.
$srcRoot = (Resolve-Path $Source).Path.TrimEnd('\')
$pdfs = Get-ChildItem $Source -Filter "*.pdf" -Recurse | Where-Object { $_.FullName -notlike "$([IO.Path]::GetFullPath($Out))*" } | Sort-Object FullName
$before = 0; $after = 0; $kept = @(); $i = 0
foreach ($f in $pdfs) {
  $i++
  $rel = $f.FullName.Substring($srcRoot.Length + 1)
  $dest = Join-Path $Out $rel
  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
  $before += $f.Length
  if ((Test-Path $dest) -and (Get-Item $dest).LastWriteTime -ge $f.LastWriteTime) {
    $after += (Get-Item $dest).Length; continue   # already done (lets you re-run after a stop)
  }
  Write-Host ("[{0}/{1}] {2}" -f $i, $pdfs.Count, $rel)
  $tmp = "$dest.tmp"
  & $gs -q -dNOPAUSE -dBATCH -dSAFER -sDEVICE=pdfwrite -dCompatibilityLevel=1.6 `
    -dPassThroughJPEGImages=false -dDownsampleColorImages=true -dDownsampleGrayImages=true `
    -dColorImageDownsampleType=/Bicubic -dGrayImageDownsampleType=/Bicubic `
    -dColorImageResolution=$Dpi -dGrayImageResolution=$Dpi `
    -dColorImageDownsampleThreshold=1.0 -dGrayImageDownsampleThreshold=1.0 `
    -dAutoFilterColorImages=false -dColorImageFilter=/DCTEncode `
    -dAutoFilterGrayImages=false -dGrayImageFilter=/DCTEncode -dJPEGQ=$Quality `
    "-sOutputFile=$tmp" $f.FullName
  $ok = ($LASTEXITCODE -eq 0) -and (Test-Path $tmp)
  if ($ok) {
    # Check the copy opens and renders without errors.
    & $gs -q -dNOPAUSE -dBATCH -dSAFER -sDEVICE=nullpage $tmp 2>$null
    $ok = ($LASTEXITCODE -eq 0)
  }
  if ($ok -and (Get-Item $tmp).Length -lt $f.Length) {
    Move-Item $tmp $dest -Force
  } else {
    if (Test-Path $tmp) { Remove-Item $tmp -Force }
    Copy-Item $f.FullName $dest -Force
    $kept += $rel
  }
  (Get-Item $dest).LastWriteTime = Get-Date
  $after += (Get-Item $dest).Length
}

"{0} PDFs: {1:N0} MB -> {2:N0} MB" -f $pdfs.Count, ($before / 1MB), ($after / 1MB)
$big = Get-ChildItem $Out -Filter "*.pdf" -Recurse | Sort-Object Length -Descending | Select-Object -First 1
"Biggest file now: {0} ({1:N1} MB)" -f $big.Name, ($big.Length / 1MB)
if ($kept.Count) { "Kept the original for: " + ($kept -join ", ") }
"Check a few chapters by copying 'Start Reader.bat' and 'serve.ps1' into $Out and running it; the upload skips those two files."
