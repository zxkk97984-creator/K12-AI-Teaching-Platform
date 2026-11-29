<#
.SYNOPSIS
  Back up the dsh-knodo-agents preset bundle and the desktop profile state.

.DESCRIPTION
  Copies the installed creator bundle (eight K12 presets, skills, deterministic
  tools) and the desktop profile's link/patch digests into a timestamped folder
  outside the repository. The repository mirror under platform/dsh/bundle is the
  version-controlled source; this backup proves the pre-migration state and can
  be restored with restore-presets.ps1.

.EXAMPLE
  powershell -NoProfile -File scripts\dsh\backup-presets.ps1
#>
[CmdletBinding()]
param(
    [string]$Source = "E:\Deepseek-harness project\knodo-agents",
    [string]$BackupRoot = "$env:LOCALAPPDATA\k12\backups",
    [string]$DesktopProfile = "$env:USERPROFILE\.dsh\profiles\desktop"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path -LiteralPath $Source -PathType Container)) {
    throw "preset source not found: $Source"
}
$stamp = Get-Date -Format "yyyyMMddTHHmmss"
$backup = Join-Path $BackupRoot "dsh-knodo-agents-$stamp"
$tree = Join-Path $backup "knodo-agents"
New-Item -ItemType Directory -Force -Path $tree | Out-Null
Copy-Item -LiteralPath (Join-Path $Source "*") -Destination $tree -Recurse -Force

$root = (Resolve-Path -LiteralPath $tree).Path
$lines = Get-ChildItem -LiteralPath $root -Recurse -File | Sort-Object FullName | ForEach-Object {
    $relative = $_.FullName.Substring($root.Length + 1).Replace('\', '/')
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $relative"
}
[System.IO.File]::WriteAllLines((Join-Path $backup "SHA256SUMS.txt"), $lines, (New-Object System.Text.UTF8Encoding($false)))

$profilePackage = Join-Path $DesktopProfile "package.json"
$profilePatch = Join-Path $DesktopProfile "cordis.patch.yml"
$state = [ordered]@{
    created = (Get-Date).ToString("o")
    source = $Source
    backup = $backup
    files = @($lines).Count
    desktop_profile = $DesktopProfile
    desktop_package_sha256 = if (Test-Path -LiteralPath $profilePackage) { (Get-FileHash -LiteralPath $profilePackage -Algorithm SHA256).Hash.ToLowerInvariant() } else { $null }
    desktop_patch_sha256 = if (Test-Path -LiteralPath $profilePatch) { (Get-FileHash -LiteralPath $profilePatch -Algorithm SHA256).Hash.ToLowerInvariant() } else { $null }
}
[System.IO.File]::WriteAllText((Join-Path $backup "desktop-state.json"), ($state | ConvertTo-Json -Depth 5), (New-Object System.Text.UTF8Encoding($false)))
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "restore-presets.ps1") -Destination (Join-Path $backup "restore-presets.ps1") -Force

Write-Host "backup written: $backup"
Write-Host "files: $($state.files)"
Write-Host "restore: powershell -NoProfile -File `"$(Join-Path $backup 'restore-presets.ps1')`" -Backup `"$backup`""
