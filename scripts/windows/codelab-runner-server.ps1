#Requires -Version 5.1
<#
  Windows equivalent of scripts/codelab-runner-server.sh: run the loopback
  control plane with the locked backend environment.
#>
[CmdletBinding()]
param()

$K12Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $K12Root "scripts\windows\common.ps1")

Initialize-K12Console
if (-not $env:RUNNER_CONTROL_TOKEN) {
    throw "RUNNER_CONTROL_TOKEN is required"
}
if (-not $env:RUNNER_HOST) { $env:RUNNER_HOST = "127.0.0.1" }
if (-not $env:RUNNER_PORT) { $env:RUNNER_PORT = "18090" }
if (-not $env:RUNNER_IMAGE) { $env:RUNNER_IMAGE = "k12-codelab-runner:0.1.0" }
$backendDirectory = Join-Path $K12Root "backend"
$env:PYTHONPATH = "$K12Root;$backendDirectory"

Set-Location -LiteralPath $K12Root
$uv = Get-K12Uv
$code = Invoke-K12Native -FilePath $uv `
    -Arguments @("run", "--project", $backendDirectory, "--locked", "python", "-m", "runner.host.server") `
    -WorkingDirectory $K12Root
exit $code
