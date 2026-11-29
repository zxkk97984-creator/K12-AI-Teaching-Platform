<#
.SYNOPSIS
  Restore the dsh-knodo-agents preset bundle from a backup.

.DESCRIPTION
  Restores the source tree recorded by backup-presets.ps1. If the original path
  already exists it is moved aside first (never overwritten silently). The
  desktop profile's link dependency is left untouched, so the presets keep
  working without reinstalling anything.

.EXAMPLE
  powershell -NoProfile -File scripts\dsh\restore-presets.ps1 -Backup "$env:LOCALAPPDATA\k12\backups\dsh-knodo-agents-20261124T100324"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Backup,
    [string]$Target = "E:\Deepseek-harness project\knodo-agents"
)

$ErrorActionPreference = "Stop"
$tree = Join-Path $Backup "knodo-agents"
if (-not (Test-Path -LiteralPath $tree -PathType Container)) {
    throw "backup tree missing: $tree"
}
if (Test-Path -LiteralPath $Target) {
    $aside = "$Target.pre-restore-" + (Get-Date -Format "yyyyMMddTHHmmss")
    Move-Item -LiteralPath $Target -Destination $aside
    Write-Host "existing directory preserved at: $aside"
}
Copy-Item -LiteralPath (Join-Path $tree "*") -Destination $Target -Recurse -Force
Write-Host "restored preset bundle to: $Target"
