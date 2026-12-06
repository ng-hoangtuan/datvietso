<#
.SYNOPSIS
  Khôi phục cơ sở dữ liệu MongoDB (datvietso) từ file sao lưu .archive.gz,
  có kiểm tra toàn vẹn SHA-256 trước khi ghi đè.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\restore-mongo.ps1 -ArchivePath .\backups\datvietso-20261206-020000.archive.gz
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$ArchivePath,
    [string]$ContainerName = "dvs-mongo",
    [switch]$Force
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $ArchivePath)) {
    throw "Khong tim thay file backup: $ArchivePath"
}

$FullPath = (Resolve-Path $ArchivePath).Path
$HashPath = "$FullPath.sha256"

if (Test-Path $HashPath) {
    $Expected = ((Get-Content $HashPath -TotalCount 1) -split "\s+")[0].Trim().ToLower()
    $Actual = (Get-FileHash -Path $FullPath -Algorithm SHA256).Hash.ToLower()
    if ($Expected -ne $Actual) {
        throw "CANH BAO: Ma SHA-256 khong khop! File backup co the bi hong hoac bi chinh sua."
    }
    Write-Host "[Restore] Kiem tra SHA-256 hop le ($Actual)." -ForegroundColor Green
}

if (-not $Force) {
    $Ans = Read-Host "Thao tac nay se GHI DE du lieu trong MongoDB container '$ContainerName'. Go YES de xac nhan"
    if ($Ans -ne "YES") {
        Write-Host "[Restore] Da huy thao tac." -ForegroundColor Yellow
        exit 0
    }
}

Write-Host "[Restore] Dang khoi phuc du lieu tu $FullPath..." -ForegroundColor Cyan
$proc = Start-Process -FilePath "docker" `
    -ArgumentList @("exec", "-i", $ContainerName, "mongorestore", "--archive", "--gzip", "--drop") `
    -RedirectStandardInput $FullPath `
    -NoNewWindow -Wait -PassThru

if ($proc.ExitCode -ne 0) {
    throw "mongorestore that bai voi ma loi $($proc.ExitCode)."
}

Write-Host "[Restore] Khoi phuc thanh cong!" -ForegroundColor Green
