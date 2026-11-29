#Requires -Version 5.1
<#
  Windows equivalent of scripts/build-runner.sh: build the fixed CodeLab image.
  The image itself is Linux; only the docker CLI runs on Windows.
#>
[CmdletBinding()]
param()

$K12Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $K12Root "scripts\windows\common.ps1")

Initialize-K12Console
$image = $env:RUNNER_IMAGE
if (-not $image) { $image = "k12-codelab-runner:0.1.0" }
$docker = Resolve-K12Executable -Name "docker" -Hint "安装并启动 Docker Desktop"

if (-not (Start-K12DockerIfNeeded)) {
    throw "Docker 守护进程不可用；无法构建 runner 镜像。"
}

Set-Location -LiteralPath $K12Root
$code = Invoke-K12Native -FilePath $docker `
    -Arguments @("build", "--pull=false", "--file", "runner/Dockerfile", "--tag", $image, "runner") `
    -WorkingDirectory $K12Root
if ($code -ne 0) {
    throw "runner 镜像构建失败（退出码 $code）。首次构建需要能访问 Docker Hub 的基础镜像。"
}
Invoke-K12Native -FilePath $docker `
    -Arguments @("image", "inspect", $image, "--format", "runner image={{index .RepoTags 0}} id={{.Id}}") `
    -WorkingDirectory $K12Root | Out-Null
