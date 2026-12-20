# Uploads the reader to the private Spaces bucket (manga/ folder) that
# savankong.com/manga/ reads from. Uses rclone (https://rclone.org/downloads/).
#
#   powershell -ExecutionPolicy Bypass -File upload.ps1 -Source "S:\Manga-web"
#
# It asks for the Spaces access key and secret (hidden). It only adds or
# updates files and never deletes anything in the bucket. Safe to re-run: files
# already uploaded are skipped, so a stopped upload picks up where it left off.
param(
  [string]$Source = "S:\Manga-web",
  [string]$Bucket = "savankong-manga",
  [string]$Region = "nyc3",
  [string]$Prefix = "manga",
  [switch]$Yes
)
$ErrorActionPreference = "Stop"
if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) { throw "rclone not found. Install it and re-open PowerShell." }
if (-not (Test-Path (Join-Path $Source "index.html"))) { throw "$Source has no index.html." }

function Read-Secret($prompt) {
  $s = Read-Host $prompt -AsSecureString
  [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}
$env:RCLONE_S3_PROVIDER = "DigitalOcean"
$env:RCLONE_S3_ENDPOINT = "$Region.digitaloceanspaces.com"
$env:RCLONE_S3_ACL = "private"
$env:RCLONE_S3_ACCESS_KEY_ID = Read-Secret "Spaces access key"
$env:RCLONE_S3_SECRET_ACCESS_KEY = Read-Secret "Spaces secret key"
$remote = ":s3:$Bucket/$Prefix"

$excludes = @("--exclude", "Start Reader.bat", "--exclude", "serve.ps1", "--exclude", "README*", "--exclude", "*.tmp")

Write-Host "`nLocal size:"
rclone size $Source @excludes
Write-Host "`nWhole bucket now (Spaces includes 250 GiB; more is billed per GiB):"
rclone size ":s3:$Bucket"
$existing = rclone lsf $remote --max-depth 1 2>$null
if ($existing -and -not $Yes) {
  Write-Host "`n$remote already has files:"; $existing | Select-Object -First 20
  throw "Stopping so nothing is overwritten. Re-run with -Yes if these are from an earlier run of this script."
}

rclone copy $Source $remote @excludes --transfers 4 --s3-chunk-size 16M --progress
if ($LASTEXITCODE -ne 0) { throw "Upload stopped. Run the same command again to resume." }
rclone check $Source $remote @excludes --one-way --size-only
Write-Host "`nDone. Files are private in $Bucket/$Prefix/."
