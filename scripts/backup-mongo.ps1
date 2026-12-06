<#
.SYNOPSIS
  Sao lưu tự động toàn bộ cơ sở dữ liệu MongoDB (datvietso) kèm mã kiểm tra SHA-256
  và xoay vòng giữ N bản gần nhất.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\backup-mongo.ps1
  powershell -ExecutionPolicy Bypass -File .\scripts\backup-mongo.ps1 -BackupDir "D:\Backups\datvietso" -KeepDays 30
#>
param(
    [string]$ContainerName = "dvs-mongo",
    [string]$Database = "datvietso",
    [string]$BackupDir = "",
    [int]$KeepDays = 14
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($BackupDir)) {
    $BackupDir = Join-Path $RepoRoot "backups"
}

if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}

$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$ArchiveName = "$Database-$Stamp.archive.gz"
$ArchivePath = Join-Path $BackupDir $ArchiveName
$HashPath = "$ArchivePath.sha256"

Write-Host "[Backup] Dang sao luu MongoDB ($ContainerName / $Database)..." -ForegroundColor Cyan

# Chạy mongodump trong container và ghi trực tiếp vào file nén .archive.gz trên host
$proc = Start-Process -FilePath "docker" `
    -ArgumentList @("exec", $ContainerName, "mongodump", "--db=$Database", "--archive", "--gzip") `
    -RedirectStandardOutput $ArchivePath `
    -NoNewWindow -Wait -PassThru

if ($proc.ExitCode -ne 0) {
    if (Test-Path $ArchivePath) { Remove-Item $ArchivePath -Force }
    throw "mongodump that bai voi ma loi $($proc.ExitCode). Kiem tra container '$ContainerName' co dang chay khong."
}

$FileInfo = Get-Item $ArchivePath
if ($FileInfo.Length -lt 100) {
    Remove-Item $ArchivePath -Force
    throw "File backup rong ($($FileInfo.Length) bytes) — dung lai de tranh ghi de ban tot."
}

# Tính SHA-256 kiểm tra toàn vẹn file backup
$Hash = (Get-FileHash -Path $ArchivePath -Algorithm SHA256).Hash.ToLower()
"$Hash  $ArchiveName" | Set-Content -Path $HashPath -Encoding ASCII

$SizeKB = [Math]::Round($FileInfo.Length / 1KB, 1)
Write-Host "[Backup] Thanh cong: $ArchivePath ($SizeKB KB)" -ForegroundColor Green
Write-Host "[Backup] SHA-256:    $Hash" -ForegroundColor Gray

# Xoay vòng: xóa các bản cũ hơn $KeepDays ngày
$Cutoff = (Get-Date).AddDays(-$KeepDays)
$OldFiles = Get-ChildItem -Path $BackupDir -Filter "$Database-*.archive.gz*" | Where-Object { $_.LastWriteTime -lt $Cutoff }
$Removed = 0
foreach ($f in $OldFiles) {
    Remove-Item $f.FullName -Force
    $Removed += 1
}
if ($Removed -gt 0) {
    Write-Host "[Backup] Da don $Removed tep cu hon $KeepDays ngay." -ForegroundColor Yellow
}

Write-Host "[Backup] Luu y: Hay sao luu rieng file backend\.env (chua ASSET_SECRET_KEY & JWT_SECRET) ra noi an toan!" -ForegroundColor Yellow
