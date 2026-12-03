#Requires -Version 5.1
<#
  Host development runtime for Windows: API, Vite, memory worker and an optional
  loopback CodeLab runner, with PostgreSQL from Docker Compose.

  Mirrors scripts/dev.sh. Foreground mode streams every service to this console
  and stops the whole process tree on Ctrl-C or exit. --detach keeps the same
  services running in the background with logs in the K12 state directory.
#>
[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)][string[]]$Options = @()
)

$ErrorActionPreference = "Stop"
$K12Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $K12Root "scripts\windows\common.ps1")

Initialize-K12Console
Set-Location -LiteralPath $K12Root

$withRunner = $false
$detach = $false
$preview = $false
$enableLan = $false
foreach ($option in @($Options)) {
    switch ($option) {
        "--with-runner" { $withRunner = $true }
        "--detach" { $detach = $true }
        "--preview" { $preview = $true }
        "--lan" { $enableLan = $true }
        { $_ -in @("-h", "--help") } {
            Write-Host "用法：k12.ps1 dev [--with-runner]"
            exit 0
        }
        default {
            Write-K12Error "未知参数：$option"
            exit 2
        }
    }
}

Import-K12RuntimeEnv
Assert-K12RuntimeConfigLoaded
$env:APP_ENV = if ($env:APP_ENV) { $env:APP_ENV } else { "development" }

& (Join-Path $K12Root "scripts\windows\prepare-runtime-storage.ps1")

$stateDirectory = New-K12Directory -Path $env:K12_RUNTIME_STATE_DIR
$logDirectory = Get-K12LogDirectory
$statePath = Join-Path $stateDirectory "host-runtime.json"
$stopFlag = Join-Path $stateDirectory "host-runtime.stop"

if (Test-Path -LiteralPath $stopFlag) { Remove-Item -LiteralPath $stopFlag -Force -ErrorAction SilentlyContinue }

function Get-K12RunningSupervisor {
    if (-not (Test-Path -LiteralPath $statePath -PathType Leaf)) { return $null }
    try {
        $state = Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json
    } catch {
        return $null
    }
    $supervisor = [int]$state.SupervisorPid
    if ($supervisor -le 0) { return $null }
    if (-not (Test-K12ProcessAlive -ProcessId $supervisor)) { return $null }
    if ((Get-K12ProcessCommandLine -ProcessId $supervisor) -notmatch "dev\.ps1") { return $null }
    return $state
}

$existing = Get-K12RunningSupervisor
if ($existing) {
    Write-K12Error "本项目开发服务已运行（PID $($existing.SupervisorPid)）。"
    exit 1
}

# The previous run's file may be stale; a verified check above already ran.
if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath -Force -ErrorAction SilentlyContinue }

# Host mode owns these ports. Stop only containers of this Compose project, then
# fail closed if an unknown process still holds a port.
foreach ($service in @("api", "worker", "memory-worker", "web")) {
    $container = Get-K12ComposeContainer -Service $service
    if ($container) {
        Write-K12Info "停止本项目 Compose $service（保留数据库和数据卷）"
        Invoke-K12Compose -Arguments @("stop", "--timeout", "10", $service) -AllowFailure -Quiet | Out-Null
    }
}
$hostPorts = @(18081, 15173)
if ($env:LOCAL_AGENT_BASE_URL) { $hostPorts += 18082 }
foreach ($port in $hostPorts) {
    if (-not (Wait-K12PortFree -Port $port -TimeoutSeconds 15)) {
        Write-K12Error "端口 $port 仍被占用，未停止未知进程：$(Get-K12PortListener -Port $port)"
        exit 1
    }
}

if (-not (Start-K12DockerIfNeeded)) {
    Write-K12Error "Docker 守护进程不可用；PostgreSQL 由 Docker Compose 提供。"
    exit 1
}
Invoke-K12Compose -Arguments @("up", "-d", "postgres-dev", "postgres-test") | Out-Null
Wait-K12Database -Service "postgres-dev" | Out-Null

Write-K12Step "执行数据库迁移（alembic upgrade head）"
Invoke-K12UvPython -Arguments @("alembic", "-c", "alembic.ini", "upgrade", "head") `
    -WorkingDirectory (Join-Path $K12Root "backend") | Out-Null

if ($env:APP_ENV -eq "development" -and $env:DEMO_QUICK_LOGIN_PASSWORD) {
    $demoStatus = Invoke-K12UvPython -Arguments @("-m", "app.modules.identity.demo", "--quick-login") `
        -WorkingDirectory (Join-Path $K12Root "backend") -AllowFailure
    if ($demoStatus -ne 0) {
        $env:DEMO_QUICK_LOGIN_PASSWORD = ""
        Write-Warning "演示快捷账号准备失败，本次启动保留手动登录。"
    }
}

# ------------------------------------------------------------------ runner

$runnerToken = ""
if ($withRunner) {
    $runnerToken = $env:RUNNER_CONTROL_TOKEN
    $tokenFile = Join-Path $stateDirectory "runner-control-token"
    if (-not $runnerToken -and (Test-Path -LiteralPath $tokenFile -PathType Leaf)) {
        $runnerToken = (Get-Content -LiteralPath $tokenFile -Raw -Encoding UTF8).Trim()
    }
    if (-not $runnerToken) {
        $runnerToken = New-K12Secret -Bytes 32
        [System.IO.File]::WriteAllText($tokenFile, $runnerToken, (New-Object System.Text.UTF8Encoding($false)))
    }
    if ($runnerToken -notmatch '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$') {
        Write-K12Error "RUNNER_CONTROL_TOKEN 格式不合法。"
        exit 1
    }
    $env:RUNNER_CONTROL_TOKEN = $runnerToken
    $env:CODELAB_RUNNER_TOKEN = $runnerToken
    $env:RUNNER_HOST = "127.0.0.1"
    $env:RUNNER_PORT = "18090"
    if (-not $env:RUNNER_IMAGE) { $env:RUNNER_IMAGE = "k12-codelab-runner:0.1.0" }
    $env:CODELAB_RUNNER_URL = "http://127.0.0.1:18090"
} else {
    $env:CODELAB_RUNNER_URL = ""
    $env:CODELAB_RUNNER_TOKEN = ""
}

# ------------------------------------------------------------------ services

$uv = Get-K12Uv
$npm = Resolve-K12Executable -Name "npm.cmd" -Hint "安装 Node.js 18 以上版本"
$backendDirectory = Join-Path $K12Root "backend"
$env:PYTHONPATH = "$K12Root;$backendDirectory"

# A plain PowerShell array, not List[object]: Windows PowerShell 5.1 throws
# "参数类型不匹配" (ArgumentException) from PSEnumerableBinder when @() wraps a
# generic List[object] whose elements are PSCustomObjects.
$script:Services = @()

function Get-K12TabletAddress {
    if (-not $preview -or (-not $enableLan -and $env:K12_TABLET_WIFI -ne "1")) { return }
    if ($env:APP_ENV -eq "production" -or -not (Test-K12PortFree -Port 15273)) {
        Write-Warning "平板 HTTP 演示需要本地开发配置和空闲端口 15273；电脑端继续启动。"
        return
    }
    $address = Get-K12PrivateWifiAddress
    if ($address) { return $address }
    Write-Warning "平板入口需要一个已连接的 Wi-Fi 私网地址；电脑端继续启动。"
}

function Start-K12Service {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string[]]$ServiceArguments
    )
    if ($detach) {
        $process = Start-K12Process -FilePath $FilePath -Arguments $ServiceArguments `
            -WorkingDirectory $K12Root `
            -StdoutPath (Join-Path $logDirectory "$Name.out.log") `
            -StderrPath (Join-Path $logDirectory "$Name.err.log")
    } else {
        # No redirection: the service inherits this console, exactly like the
        # foreground bash runtime.
        $process = Start-K12Process -FilePath $FilePath -Arguments $ServiceArguments `
            -WorkingDirectory $K12Root
    }
    $script:Services += [pscustomobject]@{ Name = $Name; Pid = $process.Id; Process = $process }
    Write-K12Info ("已启动 {0}（PID {1}）" -f $Name, $process.Id)
}

function Start-K12Frontend {
    # npm is a .cmd shim, so it is launched through the command interpreter.
    $comspec = $env:ComSpec
    if (-not $comspec) { $comspec = "cmd.exe" }
    $frontendScript = "dev"
    if ($preview) {
        $distIndex = Join-Path $K12Root "frontend\dist\index.html"
        if (-not (Test-Path -LiteralPath $distIndex -PathType Leaf)) {
            Write-K12Step "缺少前端构建产物，正在构建前端（npm run build）"
            Invoke-K12Npm -Arguments @("run", "build", "--prefix", "frontend") | Out-Null
        }
        $frontendScript = "preview"
    }
    if ($detach) {
        $process = Start-K12Process -FilePath $comspec `
            -Arguments @("/d", "/c", "npm run $frontendScript --prefix frontend") `
            -WorkingDirectory $K12Root `
            -StdoutPath (Join-Path $logDirectory "web.out.log") `
            -StderrPath (Join-Path $logDirectory "web.err.log")
    } else {
        $process = Start-K12Process -FilePath $comspec `
            -Arguments @("/d", "/c", "npm run $frontendScript --prefix frontend") `
            -WorkingDirectory $K12Root
    }
    $script:Services += [pscustomobject]@{ Name = "web"; Pid = $process.Id; Process = $process }
    Write-K12Info ("已启动 web（{0}，PID {1}）" -f $frontendScript, $process.Id)
}

function Stop-K12Services {
    foreach ($service in @($script:Services)) {
        if ($service.Pid) { Stop-K12ProcessTree -ProcessId ([int]$service.Pid) }
    }
}

function Write-K12HostState {
    $payload = [pscustomobject]@{
        SupervisorPid = $PID
        StartedAt = (Get-Date).ToString("o")
        WithRunner = $withRunner
        Detached = $detach
        Preview = $preview
        TabletOrigin = $tabletOrigin
        Services = @($script:Services | ForEach-Object { [pscustomobject]@{ Name = $_.Name; Pid = $_.Pid } })
    }
    [System.IO.File]::WriteAllText($statePath, ($payload | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
}

$exitCode = 0
$tabletOrigin = ""
try {
    $tabletAddress = Get-K12TabletAddress
    if ($tabletAddress) {
        $tabletOrigin = "http://${tabletAddress}:15273"
        if (-not $env:ALLOWED_ORIGINS) { $env:ALLOWED_ORIGINS = "http://127.0.0.1:15173" }
        $env:ALLOWED_ORIGINS = (@($env:ALLOWED_ORIGINS -split "," | Where-Object { $_ }) + $tabletOrigin |
            Select-Object -Unique) -join ","
    }
    Start-K12Service -Name "api" -FilePath $uv -ServiceArguments @(
        "run", "--project", $backendDirectory, "--locked",
        "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "18081", "--reload"
    )
    Start-K12Frontend
    if ($tabletAddress) {
        $node = Resolve-K12Executable -Name "node.exe" -Hint "安装 Node.js"
        Start-K12Service -Name "tablet" -FilePath $node -ServiceArguments @(
            "frontend/node_modules/vite/bin/vite.js", "preview", "frontend", "--host", $tabletAddress,
            "--port", "15273", "--strictPort"
        )
    }
    if ($withRunner) {
        Start-K12Service -Name "worker" -FilePath $uv -ServiceArguments @(
            "run", "--project", $backendDirectory, "--locked", "python", "-m", "app.jobs.worker"
        )
        Start-K12Service -Name "runner" -FilePath $uv -ServiceArguments @(
            "run", "--project", $backendDirectory, "--locked", "python", "-m", "runner.host.server"
        )
    }
    Start-K12Service -Name "memory-worker" -FilePath $uv -ServiceArguments @(
        "run", "--project", $backendDirectory, "--locked", "python", "-m", "app.jobs.memory_worker"
    )
    if ($env:LOCAL_AGENT_BASE_URL) {
        if (-not $env:LOCAL_AGENT_TOKEN) {
            Write-K12Error "LOCAL_AGENT_BASE_URL 已配置但缺少 LOCAL_AGENT_TOKEN；未启动本地 Agent。"
            exit 1
        }
        $localAgentDirectory = Join-Path $K12Root "local-agent"
        Start-K12Service -Name "local-agent" -FilePath $uv -ServiceArguments @(
            "run", "--project", $localAgentDirectory, "--locked",
            "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "18082",
            "--app-dir", $localAgentDirectory
        )
    }

    if ($detach) { Write-K12HostState }

    $deadline = (Get-Date).AddSeconds(90)
    $ready = $false
    while ((Get-Date) -lt $deadline) {
        $localReady = (-not $env:LOCAL_AGENT_BASE_URL) -or
            (Test-K12Http -Url "http://127.0.0.1:18082/health/ready")
        if ((Test-K12Http -Url "http://127.0.0.1:18081/health/ready") -and
            (Test-K12Http -Url "http://127.0.0.1:15173/") -and $localReady) {
            $ready = $true
            break
        }
        $api = @($script:Services) | Where-Object { $_.Name -eq "api" } | Select-Object -First 1
        if ($api -and -not (Test-K12ProcessAlive -ProcessId ([int]$api.Pid))) {
            Write-K12Error "API 进程提前退出，请查看 api 日志。"
            $exitCode = 1
            break
        }
        Start-Sleep -Seconds 1
    }
    if (-not $ready -and $exitCode -eq 0) {
        Write-K12Error "API 或前端在 90 秒内未就绪，请查看日志。"
        $exitCode = 1
    }
    if ($ready) {
        Write-K12Info "K12 host runtime 已就绪：前端 http://127.0.0.1:15173，API http://127.0.0.1:18081"
        if ($detach) { Write-K12Info "日志目录：$logDirectory" }
    }

    if ($exitCode -eq 0) {
        # Keep the services alive until Ctrl-C (foreground) or k12.ps1 stop.
        while ($true) {
            Start-Sleep -Seconds 1
            if (Test-Path -LiteralPath $stopFlag) { break }
            foreach ($service in @($script:Services)) {
                if (-not (Test-K12ProcessAlive -ProcessId ([int]$service.Pid))) {
                    if ($service.Name -eq "tablet") {
                        Write-Warning "平板入口未运行；请检查 Wi-Fi 和 tablet.err.log。电脑端继续运行。"
                        $script:Services = @($script:Services | Where-Object { $_.Name -ne "tablet" })
                        $tabletOrigin = ""
                        if ($detach) { Write-K12HostState }
                        continue
                    }
                    Write-K12Error "$($service.Name) 已退出（PID $($service.Pid)）。"
                    $exitCode = 1
                    break
                }
            }
            if ($exitCode -ne 0) { break }
        }
    }
} finally {
    Stop-K12Services
    if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath -Force -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $stopFlag) { Remove-Item -LiteralPath $stopFlag -Force -ErrorAction SilentlyContinue }
    Write-K12Info "K12 host runtime 已停止。"
}

exit $exitCode
