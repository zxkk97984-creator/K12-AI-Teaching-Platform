#Requires -Version 5.1
<#
  Windows equivalent of scripts/prepare-runtime-storage.sh.

  Initialise or verify the host runtime-storage directory that host-run
  processes share. The Linux helper can also copy an older Compose named volume
  with tar; Windows never copies silently, because a partial copy of uploads or
  the Knodo budget ledger would be worse than a clear message.
#>
[CmdletBinding()]
param()

$K12Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $K12Root "scripts\windows\common.ps1")

function Invoke-K12PrepareRuntimeStorage {
    param([switch]$Quiet)
    $root = $env:K12_RUNTIME_STORAGE_ROOT
    if (-not $root) {
        Initialize-K12StorageEnv
        $root = $env:K12_RUNTIME_STORAGE_ROOT
    }
    Assert-K12AbsolutePath -Path $root -Label "K12_RUNTIME_STORAGE_ROOT"
    New-K12Directory -Path $root | Out-Null
    foreach ($name in @("private", "resources", "authoring", "authoring-bundles")) {
        New-K12Directory -Path (Join-Path $root $name) | Out-Null
    }

    $volumeName = "k12r1-app-storage"
    if ($env:K12_COMPOSE_STORAGE_VOLUME) { $volumeName = $env:K12_COMPOSE_STORAGE_VOLUME }
    if (Test-K12DockerDaemon) {
        $hasFiles = @(Get-ChildItem -LiteralPath $root -Force -ErrorAction SilentlyContinue).Count -gt 0
        if ((Test-K12ComposeVolume -Name $volumeName) -and -not $hasFiles) {
            Write-K12Warn "检测到旧 Compose 数据卷 $volumeName，但宿主机存储目录为空。"
            Write-K12Warn "Windows 入口不会自动复制该数据卷；如需沿用旧上传或预算账本，请手动导出后放入：$root"
        }
    }
    if (-not $Quiet) { Write-K12Info "运行时存储已就绪：$root" }
    return $root
}

# Run when executed directly; stay quiet when dot-sourced by another entry point.
# A missing runtime.env is not an error here: the storage roots have defaults,
# exactly like scripts/runtime-storage.sh.
if ($MyInvocation.InvocationName -ne ".") {
    Initialize-K12Console
    Initialize-K12StorageEnv
    Invoke-K12PrepareRuntimeStorage | Out-Null
}
