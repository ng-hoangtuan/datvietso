<#
.SYNOPSIS
  Đăng ký tác vụ Windows Task Scheduler tự động sao lưu MongoDB hằng ngày lúc 02:00 sáng.
  (Chạy bằng PowerShell với quyền Administrator trên máy server.)

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\register-backup-task.ps1
  powershell -ExecutionPolicy Bypass -File .\scripts\register-backup-task.ps1 -BackupDir "D:\Backups\datvietso" -Time "02:00"
#>
param(
    [string]$TaskName = "DatVietSo-MongoBackup-Daily",
    [string]$BackupDir = "",
    [string]$Time = "02:00",
    [int]$KeepDays = 14
)

$ErrorActionPreference = "Stop"

$BackupScript = Join-Path $PSScriptRoot "backup-mongo.ps1"
$ArgsList = "-NoProfile -ExecutionPolicy Bypass -File `"$BackupScript`" -KeepDays $KeepDays"
if (-not [string]::IsNullOrWhiteSpace($BackupDir)) {
    $ArgsList += " -BackupDir `"$BackupDir`""
}

$Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $ArgsList
$Trigger = New-ScheduledTaskTrigger -Daily -At $Time
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Force | Out-Null

Write-Host "[Task] Da dang ky lich sao luu tu dong '$TaskName' luc $Time moi ngay (giu $KeepDays ngay)." -ForegroundColor Green
Write-Host "[Task] Kiem tra bang lenh: Get-ScheduledTask -TaskName '$TaskName'" -ForegroundColor Gray
