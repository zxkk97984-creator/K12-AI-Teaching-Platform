#Requires -Version 5.1
<#
  Ensure every PowerShell entry point is UTF-8 with a byte-order mark.

  Windows PowerShell 5.1 decodes a .ps1 without a BOM using the ANSI code page,
  which corrupts non-ASCII messages and can even break parsing. PowerShell 7
  accepts either form, so the BOM is always safe to keep.

  This file is intentionally ASCII-only so it can run before the files it fixes.

  Usage:
    powershell -File scripts/windows/format-utf8bom.ps1          # rewrite files
    powershell -File scripts/windows/format-utf8bom.ps1 -Check   # verify only
#>
[CmdletBinding()]
param(
    [switch]$Check,
    [string[]]$Path = @()
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if (@($Path).Count -eq 0) {
    $Path = @(Get-ChildItem -LiteralPath $root -Recurse -Filter "*.ps1" -File |
        Where-Object { $_.FullName -notmatch "\\node_modules\\" -and $_.FullName -notmatch "\\\.venv\\" } |
        ForEach-Object { $_.FullName })
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$utf8Bom = New-Object System.Text.UTF8Encoding($true)
$missing = 0
foreach ($file in @($Path)) {
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $hasBom = ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
    if ($hasBom) {
        Write-Host "OK    $file"
        continue
    }
    if ($Check) {
        Write-Host "FAIL  $file (missing UTF-8 BOM)"
        $missing++
        continue
    }
    $text = [System.IO.File]::ReadAllText($file, $utf8NoBom)
    [System.IO.File]::WriteAllText($file, $text, $utf8Bom)
    Write-Host "FIXED $file"
}

if ($Check -and $missing -gt 0) {
    Write-Host "$missing PowerShell file(s) need a UTF-8 BOM." -ForegroundColor Red
    exit 1
}
exit 0
