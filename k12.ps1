#Requires -Version 5.1
<#
  霜铃 K12 Windows 入口（与 Linux 的 ./k12 对应）

  用法：k12.ps1 <命令> [选项]

    setup [--config-only] [--with-runner]  配置、安装依赖、迁移并导入演示课程
    dev [--with-runner]                    前台运行 API、Vite；可同时运行本机 runner
    start [--build] [--with-runner]        后台启动应用；--with-runner 启动本机执行服务
    lan [--build] [--without-runner]       启动 Wi-Fi 演示和编程判题，显示平板网址
    stop                                   停止本项目应用，保留数据库、上传和数据卷
    restart [--build] [--with-runner]      重启应用
    status                                 查看本项目服务
    logs [服务名]                          查看本项目日志，默认最近 100 行
    doctor                                 检查开发工具、配置和端口
    check                                  在隔离测试库运行完整本地检查

  运行配置：%USERPROFILE%\.config\k12\runtime.env，可由 K12_RUNTIME_ENV_FILE 指定。

  Windows 与 Linux 的差异：API、教学/记忆 worker 与 Vite 直接在本机运行，
  PostgreSQL 仍由 Docker Compose 提供；Compose 的 api/web 镜像依赖 Linux 虚拟环境，
  不在 Windows 上重建。详见 docs/operations/LOCAL_DEV_WINDOWS.md。
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)][string]$Command = "",
    [Parameter(Position = 1, ValueFromRemainingArguments = $true)][string[]]$Arguments = @()
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "scripts\windows\common.ps1")

Initialize-K12Console
$K12Root = Get-K12Root
Set-Location -LiteralPath $K12Root

$script:K12Ports = @(15173, 18081, 18082, 55433, 55434, 18090)

function Show-K12Usage {
    $lines = @(
        "霜铃 K12 Windows 本地入口",
        "",
        "用法：k12.ps1 <命令> [选项]",
        "",
        "  setup [--config-only] [--with-runner]  配置、安装依赖、迁移并导入演示课程",
        "  dev [--with-runner]                    前台运行 API、Vite；可同时运行本机 runner",
        "  start [--build] [--with-runner]        后台启动应用；--with-runner 启动本机执行服务",
        "  lan [--build] [--without-runner]       启动 Wi-Fi 演示和编程判题，显示平板网址",
        "  stop                                   停止本项目应用，保留数据库、上传和数据卷",
        "  restart [--build] [--with-runner]      重启应用",
        "  status                                 查看本项目服务",
        "  logs [服务名]                          查看本项目日志，默认最近 100 行",
        "  doctor                                 检查开发工具、配置和端口",
        "  check                                  在隔离测试库运行完整本地检查",
        "",
        "运行配置：$(Get-K12ConfigPath)，可由 K12_RUNTIME_ENV_FILE 指定。"
    )
    $lines | ForEach-Object { Write-Host $_ }
}

function Assert-K12NoExtraArguments {
    param([string[]]$Rest, [string]$Usage)
    if (@($Rest).Count -gt 0) {
        Write-K12Error "用法：$Usage"
        exit 2
    }
}

# Success is explicit: an earlier native command may have left -1 in
# $LASTEXITCODE, and k12.cmd forwards this script's exit code to the caller.

# ---------------------------------------------------------------- configuration

function New-K12RuntimeConfig {
    <#
      Create the private runtime configuration from config/runtime.env.example.
      Existing files are never overwritten. Database passwords and the session
      secret are reused from an existing Compose installation so a populated
      volume cannot be locked out.
    #>
    $target = Get-K12ConfigPath
    Assert-K12AbsolutePath -Path $target -Label "K12_RUNTIME_ENV_FILE"
    if (Test-Path -LiteralPath $target) {
        Write-K12Info "保留现有运行配置：$target"
        return $false
    }
    if (-not (Test-K12DockerDaemon)) {
        Write-K12Warn "Docker 守护进程未运行，无法核对既有数据库凭据；将生成新的本机凭据。"
    }

    $devContainer = ""
    $testContainer = ""
    $apiContainer = ""
    if (Test-K12DockerDaemon) {
        $devContainer = Get-K12ComposeContainer -Service "postgres-dev"
        $testContainer = Get-K12ComposeContainer -Service "postgres-test"
        $apiContainer = Get-K12ComposeContainer -Service "api"
        $devVolume = Test-K12ComposeVolume -Name "k12r1-postgres-dev-data"
        $testVolume = Test-K12ComposeVolume -Name "k12r1-postgres-test-data"
        if ((-not $devContainer -and $devVolume) -or (-not $testContainer -and $testVolume)) {
            throw "已有 K12 数据库卷但缺少对应容器，无法安全恢复密码；未写入配置。"
        }
    }
    $devPassword = Get-K12ContainerEnvValue -Container $devContainer -Name "POSTGRES_PASSWORD"
    $testPassword = Get-K12ContainerEnvValue -Container $testContainer -Name "POSTGRES_PASSWORD"
    $sessionSecret = Get-K12ContainerEnvValue -Container $apiContainer -Name "APP_SESSION_SECRET"
    if (($devContainer -and -not $devPassword) -or ($testContainer -and -not $testPassword)) {
        throw "已有 K12 数据库容器但无法读取其密码，未写入配置。"
    }
    $generated = $false
    if (-not $devPassword) { $devPassword = New-K12Secret; $generated = $true }
    if (-not $testPassword) { $testPassword = New-K12Secret; $generated = $true }
    if (-not $sessionSecret) { $sessionSecret = New-K12Secret; $generated = $true }

    $examplePath = Join-Path $K12Root "config\runtime.env.example"
    if (-not (Test-Path -LiteralPath $examplePath -PathType Leaf)) {
        throw "缺少配置模板：$examplePath"
    }
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($line in [System.IO.File]::ReadAllLines($examplePath)) {
        if ($line.StartsWith("POSTGRES_DEV_PASSWORD=")) {
            $lines.Add("POSTGRES_DEV_PASSWORD=$devPassword")
        } elseif ($line.StartsWith("POSTGRES_TEST_PASSWORD=")) {
            $lines.Add("POSTGRES_TEST_PASSWORD=$testPassword")
        } elseif ($line.StartsWith("APP_SESSION_SECRET=")) {
            $lines.Add("APP_SESSION_SECRET=$sessionSecret")
        } elseif ($line.StartsWith("GATEWAY_MODE=")) {
            $lines.Add("GATEWAY_MODE=fixture")
        } elseif ($line.StartsWith("KNODO_PAT=")) {
            $lines.Add("KNODO_PAT=")
        } else {
            $lines.Add($line)
        }
    }

    # Local synthetic demo accounts. Linux deployments carry these in their own
    # private configuration; a fresh Windows checkout has none, and without an
    # account the login flow cannot be demonstrated. Generated values stay in
    # this private file only and are never printed.
    $demoAccounts = @(
        @{ Prefix = "T05_DEMO_STUDENT_A"; Username = "k12_demo_lower"; Stage = "小学低段" },
        @{ Prefix = "T05_DEMO_STUDENT_B"; Username = "k12_demo_junior"; Stage = "初中" },
        @{ Prefix = "T05_DEMO_ADMIN"; Username = "k12_demo_admin"; Stage = "管理员" }
    )
    $demoPasswords = @{}
    $lines.Add("")
    $lines.Add("# 本机合成演示账号：仅用于本机开发库，生产模式拒绝创建。")
    foreach ($account in $demoAccounts) {
        $password = New-K12Secret -Bytes 18
        $demoPasswords[$account.Prefix] = @{ Username = $account.Username; Password = $password }
        $lines.Add("$($account.Prefix)_USERNAME=$($account.Username)")
        $lines.Add("$($account.Prefix)_PASSWORD=$password")
    }

    $directory = Split-Path -Parent $target
    New-K12Directory -Path $directory | Out-Null
    [System.IO.File]::WriteAllLines($target, $lines, (New-Object System.Text.UTF8Encoding($false)))
    Write-K12Info "已创建运行配置：$target（凭据未输出）"
    return [pscustomobject]@{ Created = $true; Path = $target; DemoAccounts = $demoPasswords; Generated = $generated }
}

function Invoke-K12InstallAndBuild {
    Write-K12Step "同步后端依赖（uv sync --locked）"
    $backendDirectory = Join-Path $K12Root "backend"
    Invoke-K12Uv -Arguments @("sync", "--project", $backendDirectory, "--locked") | Out-Null
    $localAgentDirectory = Join-Path $K12Root "local-agent"
    if (Test-Path -LiteralPath (Join-Path $localAgentDirectory "pyproject.toml") -PathType Leaf) {
        Write-K12Step "同步本地 Agent 依赖（uv sync --locked）"
        Invoke-K12Uv -Arguments @("sync", "--project", $localAgentDirectory, "--locked") | Out-Null
        Write-K12Step "安装本地 DSH 学生运行时"
        Invoke-K12UvPython -Arguments @(
            (Join-Path $localAgentDirectory "scripts\bootstrap_dsh_home.py")
        ) | Out-Null
    }
    Write-K12Step "安装前端依赖（npm ci）"
    Invoke-K12Npm -Arguments @("ci", "--prefix", "frontend") | Out-Null
    Write-K12Step "构建前端（npm run build）"
    Invoke-K12Npm -Arguments @("run", "build", "--prefix", "frontend") | Out-Null
}

function Initialize-K12RuntimeStorage {
    . (Join-Path $K12Root "scripts\windows\prepare-runtime-storage.ps1")
}

# ---------------------------------------------------------------- content import

function Invoke-K12Migrations {
    Write-K12Step "执行数据库迁移（alembic upgrade head）"
    Invoke-K12UvPython -Arguments @("alembic", "-c", "alembic.ini", "upgrade", "head") `
        -WorkingDirectory (Join-Path $K12Root "backend") | Out-Null
}

function Invoke-K12ContentImport {
    param([Parameter(Mandatory = $true)][string]$ReleaseDirectory)
    $release = Join-Path $K12Root $ReleaseDirectory
    if (-not (Test-Path -LiteralPath $release)) {
        Write-K12Warn "跳过缺失的内容源：$ReleaseDirectory"
        return
    }
    Write-K12Step "导入内容：$ReleaseDirectory"
    Invoke-K12UvPython -Arguments @(
        "-m", "app.scripts.import_content", "import",
        "--release-dir", $release,
        "--apply",
        "--mirror-dir", (Join-Path $K12Root "curriculum\releases")
    ) -WorkingDirectory (Join-Path $K12Root "backend") | Out-Null
}

function Invoke-K12Setup {
    param([string[]]$Options)
    $configOnly = $false
    $withRunner = $false
    foreach ($option in @($Options)) {
        switch ($option) {
            "--config-only" { $configOnly = $true }
            "--with-runner" { $withRunner = $true }
            { $_ -in @("-h", "--help") } { Write-Host "用法：k12.ps1 setup [--config-only] [--with-runner]"; return }
            default { Write-K12Error "未知参数：$option"; exit 2 }
        }
    }
    $created = New-K12RuntimeConfig
    Import-K12RuntimeEnv
    Assert-K12RuntimeConfigLoaded
    if ($configOnly) { return }
    if (-not (Start-K12DockerIfNeeded)) {
        Write-K12Warn "Docker 守护进程未运行；doctor 将报告该项，PostgreSQL 也需要它。"
    }
    if ((Invoke-K12Doctor) -ne 0) {
        throw "环境检查未通过；请先解决 doctor 报告的 FAIL 项。"
    }
    Invoke-K12InstallAndBuild
    if ($withRunner) {
        & (Join-Path $K12Root "scripts\windows\build-runner.ps1")
    }
    if (-not (Start-K12DockerIfNeeded)) {
        throw "Docker 守护进程不可用；PostgreSQL 由 Docker Compose 提供，请先启动 Docker Desktop。"
    }
    Invoke-K12Compose -Arguments @("up", "-d", "postgres-dev", "postgres-test") | Out-Null
    Wait-K12Database -Service "postgres-dev" | Out-Null
    Wait-K12Database -Service "postgres-test" | Out-Null
    Invoke-K12Migrations
    Invoke-K12ContentImport -ReleaseDirectory "curriculum\source\legacy\k12-library-696364f"
    if ($env:APP_ENV -ne "production") {
        Invoke-K12ContentImport -ReleaseDirectory "curriculum\source\synthetic\t06-fixtures-v1"
        Invoke-K12ContentImport -ReleaseDirectory "curriculum\source\synthetic\k12-demo-v1"
        Invoke-K12ContentImport -ReleaseDirectory "curriculum\source\imported\computing-ai-md-v1"
        Invoke-K12ContentImport -ReleaseDirectory "curriculum\source\original\original-books-v1"
        Invoke-K12ContentImport -ReleaseDirectory "curriculum\source\imported\ai-literacy-k12-v1"
    }
    $catalog = Join-Path $K12Root "curriculum\code-tasks"
    if (Test-Path -LiteralPath $catalog) {
        Write-K12Step "导入 CodeLab 题库"
        Invoke-K12UvPython -Arguments @("-m", "app.modules.codelab.importer", "--catalog-root", $catalog) `
            -WorkingDirectory (Join-Path $K12Root "backend") | Out-Null
    }
    if ($env:APP_ENV -ne "production" -and
        $env:T05_DEMO_STUDENT_A_USERNAME -and $env:T05_DEMO_STUDENT_A_PASSWORD -and
        $env:T05_DEMO_STUDENT_B_USERNAME -and $env:T05_DEMO_STUDENT_B_PASSWORD -and
        $env:T05_DEMO_ADMIN_USERNAME -and $env:T05_DEMO_ADMIN_PASSWORD) {
        Write-K12Step "创建本机合成演示账号"
        Invoke-K12UvPython -Arguments @("-m", "app.modules.identity.demo") `
            -WorkingDirectory (Join-Path $K12Root "backend") | Out-Null
    } else {
        Write-K12Warn "未配置 T05_DEMO_*，跳过演示账号创建；登录需要已有账号。"
    }
    if ($env:APP_ENV -ne "production") {
        Write-K12Step "导入内置互动内容"
        $playgrounds = Join-Path $K12Root "curriculum\interactive\ai-playgrounds-v1"
        if (Test-Path -LiteralPath $playgrounds) {
            Invoke-K12UvPython -Arguments @(
                "-m", "app.scripts.import_learning_activities", "--content-root", $playgrounds
            ) -WorkingDirectory (Join-Path $K12Root "backend") | Out-Null
        }
        $studio = Join-Path $K12Root "curriculum\interactive\ai-literacy-studio-v1"
        if (Test-Path -LiteralPath $studio) {
            Invoke-K12UvPython -Arguments @(
                "-m", "app.scripts.import_learning_activities", "--content-root", $studio
            ) -WorkingDirectory (Join-Path $K12Root "backend") | Out-Null
        }
    }
    if ($created -and $created.Created) {
        Write-K12Info ""
        Write-K12Info "本机合成演示账号（仅本机开发库）："
        foreach ($prefix in @("T05_DEMO_STUDENT_A", "T05_DEMO_STUDENT_B", "T05_DEMO_ADMIN")) {
            $account = $created.DemoAccounts[$prefix]
            if ($account) { Write-K12Info ("  {0}" -f $account.Username) }
        }
        Write-K12Info "密码保存在本机私有配置中，未打印：$(Get-K12ConfigPath)"
    }
    Write-K12Info "依赖、隔离数据库、迁移和课程已就绪；运行 k12.ps1 start 或 k12.ps1 dev。"
}

# ---------------------------------------------------------------- doctor

function Invoke-K12Doctor {
    $failed = 0
    $checks = @(
        @{ Label = "uv"; Run = { (Get-K12Uv) | Out-Null; & (Get-K12Uv) --version } },
        @{ Label = "Node.js"; Run = { & (Resolve-K12Executable -Name "node") --version } },
        @{ Label = "npm"; Run = { & (Resolve-K12Executable -Name "npm.cmd") --version } },
        @{ Label = "Docker CLI"; Run = { & (Resolve-K12Executable -Name "docker") --version } },
        @{ Label = "Docker Compose"; Run = { & (Resolve-K12Executable -Name "docker") compose version } },
        @{ Label = "Docker 守护进程"; Run = { if (Test-K12DockerDaemon) { "running" } else { throw "daemon unavailable" } } }
    )
    foreach ($check in $checks) {
        $previous = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            & $check.Run *> $null
            $ok = ($LASTEXITCODE -eq 0 -or $null -eq $LASTEXITCODE)
        } catch {
            $ok = $false
        } finally {
            $ErrorActionPreference = $previous
        }
        if ($ok) {
            Write-Host ("OK   {0}" -f $check.Label)
        } else {
            Write-Host ("FAIL {0}" -f $check.Label)
            $failed = 1
        }
    }
    $configPath = Get-K12ConfigPath
    if (Test-Path -LiteralPath $configPath) {
        try {
            Import-K12RuntimeEnv
            Write-Host "OK   本机运行配置（内容未输出）"
        } catch {
            Write-Host "FAIL 本机运行配置：$($_.Exception.Message)"
            $failed = 1
        }
    } else {
        Write-Host "INFO 运行配置尚未创建；执行 k12.ps1 setup"
    }
    foreach ($port in $script:K12Ports) {
        $listener = Get-K12PortListener -Port $port
        if ($listener) {
            Write-Host ("INFO 端口 {0} 已有监听（{1}）；启动时只管理 K12 自身服务" -f $port, $listener)
        } else {
            Write-Host ("OK   端口 {0} 可用" -f $port)
        }
    }
    return $failed
}

# ---------------------------------------------------------------- host runtime

function Get-K12HostStatePath {
    return (Join-Path $env:K12_RUNTIME_STATE_DIR "host-runtime.json")
}

function Get-K12HostState {
    $path = Get-K12HostStatePath
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return $null }
    try {
        return (Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json)
    } catch {
        return $null
    }
}

function Get-K12VerifiedHostState {
    $state = Get-K12HostState
    if (-not $state) { return $null }
    $supervisor = [int]$state.SupervisorPid
    if (-not (Test-K12ProcessAlive -ProcessId $supervisor)) { return $null }
    $commandLine = Get-K12ProcessCommandLine -ProcessId $supervisor
    if ($commandLine -notmatch "dev\.ps1") { return $null }
    return $state
}

function Stop-K12HostRuntime {
    $state = Get-K12VerifiedHostState
    if (-not $state) {
        $stale = Get-K12HostStatePath
        if (Test-Path -LiteralPath $stale) { Remove-Item -LiteralPath $stale -Force -ErrorAction SilentlyContinue }
        return $false
    }
    foreach ($service in @($state.Services)) {
        if ($service.Pid) {
            Stop-K12ProcessTree -ProcessId ([int]$service.Pid)
        }
    }
    Stop-K12ProcessTree -ProcessId ([int]$state.SupervisorPid)
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        if (-not (Test-K12ProcessAlive -ProcessId ([int]$state.SupervisorPid))) { break }
        Start-Sleep -Milliseconds 500
    }
    Remove-Item -LiteralPath (Get-K12HostStatePath) -Force -ErrorAction SilentlyContinue
    return $true
}

function Wait-K12App {
    param([int]$TimeoutSeconds = 90)
    $apiReady = $false
    $webReady = $false
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $apiReady = Test-K12Http -Url "http://127.0.0.1:18081/health/ready"
        $webReady = Test-K12Http -Url "http://127.0.0.1:15173/"
        if ($apiReady -and $webReady) { return $true }
        Start-Sleep -Seconds 1
    }
    Write-K12Error "应用未就绪（API=$apiReady，前端=$webReady）；查看 k12.ps1 logs。"
    return $false
}

function Invoke-K12Dev {
    param([string[]]$Options, [switch]$Detach)
    $script = Join-Path $K12Root "scripts\windows\dev.ps1"
    $arguments = @()
    foreach ($option in @($Options)) { $arguments += $option }
    $hostExecutable = Join-Path $PSHOME "powershell.exe"
    if ($PSVersionTable.PSEdition -eq "Core") {
        $hostExecutable = Join-Path $PSHOME "pwsh.exe"
    }
    if ($Detach) {
        $arguments += "--detach"
        # The supervisor must outlive this console; it owns the service tree so
        # k12.ps1 stop can terminate every child deterministically. Its services
        # inherit these handles, so one log pair captures the whole runtime.
        $stateDirectory = New-K12Directory -Path $env:K12_RUNTIME_STATE_DIR
        $stdout = Join-Path $stateDirectory "host.out.log"
        $stderr = Join-Path $stateDirectory "host.err.log"
        $supervisor = Start-K12Process -FilePath $hostExecutable `
            -Arguments (@("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $script) + $arguments) `
            -WorkingDirectory $K12Root -Hidden `
            -StdoutPath $stdout -StderrPath $stderr
        # Wait until the supervisor records its state or exits without doing so.
        $deadline = (Get-Date).AddSeconds(60)
        while ((Get-Date) -lt $deadline) {
            if (Get-K12VerifiedHostState) { return 0 }
            if ($supervisor.HasExited) { break }
            Start-Sleep -Milliseconds 500
        }
        Write-K12Error "后台运行进程未在 60 秒内就绪；查看 $stderr"
        return 1
    }
    $code = Invoke-K12Native -FilePath $hostExecutable `
        -Arguments (@("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $script) + $arguments) `
        -WorkingDirectory $K12Root
    return $code
}

# ---------------------------------------------------------------- start / stop

function Invoke-K12Start {
    param([string[]]$Options, [switch]$EnableLan)
    $build = $false
    $withRunner = $false
    foreach ($option in @($Options)) {
        switch ($option) {
            "--build" { $build = $true }
            "--with-runner" { $withRunner = $true }
            "--no-browser" { }
            { $_ -in @("-h", "--help") } { Write-Host "用法：k12.ps1 start [--build] [--with-runner]"; return }
            default { Write-K12Error "未知参数：$option"; exit 2 }
        }
    }
    Import-K12RuntimeEnv
    Assert-K12RuntimeConfigLoaded
    if ($env:GATEWAY_MODE -eq "knodo" -and -not $env:KNODO_PAT) {
        throw "GATEWAY_MODE=knodo 但本机配置缺少 KNODO_PAT；应用未启动。"
    }
    if ($env:GATEWAY_MODE -eq "local" -and -not $env:LOCAL_AGENT_BASE_URL) {
        throw "GATEWAY_MODE=local 但本机配置缺少 LOCAL_AGENT_BASE_URL；应用未启动。"
    }
    if ($env:LOCAL_AGENT_BASE_URL -and -not $env:LOCAL_AGENT_TOKEN) {
        throw "已配置 LOCAL_AGENT_BASE_URL，但缺少 LOCAL_AGENT_TOKEN；应用未启动。"
    }
    Initialize-K12RuntimeStorage
    if ($build) { Invoke-K12InstallAndBuild }
    $existing = Get-K12VerifiedHostState
    if ($existing) {
        Write-K12Error "K12 本机应用已运行（PID $($existing.SupervisorPid)）；如需重启，请执行 k12.ps1 restart。"
        exit 1
    }
    if ($withRunner -and $build) {
        & (Join-Path $K12Root "scripts\windows\build-runner.ps1")
    }
    if (-not (Start-K12DockerIfNeeded)) {
        throw "Docker 守护进程不可用；PostgreSQL 由 Docker Compose 提供，请先启动 Docker Desktop。"
    }
    Invoke-K12Compose -Arguments @("up", "-d", "postgres-dev", "postgres-test") | Out-Null
    Wait-K12Database -Service "postgres-dev" | Out-Null
    $devOptions = @("--preview")
    if ($withRunner) { $devOptions += "--with-runner" }
    if ($EnableLan) { $devOptions += "--lan" }
    $code = Invoke-K12Dev -Options $devOptions -Detach
    if ($code -ne 0) { throw "本机运行进程启动失败（退出码 $code）。" }
    if (-not (Wait-K12App)) { exit 1 }
    if ($env:LOCAL_AGENT_BASE_URL -and (Test-K12Http -Url "http://127.0.0.1:18082/health/ready") -eq $false) {
        Write-K12Error "本地 Agent 未就绪；查看 k12.ps1 logs local-agent。"
        exit 1
    }
    if ($withRunner) {
        if (-not (Test-K12Http -Url "http://127.0.0.1:18090/health")) {
            Write-K12Error "API 与前端已启动，但 runner 未就绪；查看 k12.ps1 logs runner。"
            exit 1
        }
        Write-K12Info "霜铃 K12 与真实 runner 已启动：前端 http://127.0.0.1:15173，API http://127.0.0.1:18081"
        return
    }
    Write-K12Info "霜铃 K12 已启动：前端 http://127.0.0.1:15173，API http://127.0.0.1:18081"
    Write-K12Info "运行日志：$(Join-Path $env:K12_RUNTIME_STATE_DIR 'host.out.log')"
}

function Invoke-K12Stop {
    param([string[]]$Options)
    Assert-K12NoExtraArguments -Rest $Options -Usage "k12.ps1 stop"
    Import-K12RuntimeEnv
    if (Stop-K12HostRuntime) {
        Write-K12Info "已停止本机开发进程。"
    }
    Invoke-K12Compose -Arguments @("stop", "api", "worker", "memory-worker", "web") -AllowFailure -Quiet | Out-Null
    Write-K12Info "K12 应用已停止；数据库、上传文件、预算账本和数据卷仍保留。"
}

function Invoke-K12Restart {
    param([string[]]$Options)
    $build = $false
    $withRunner = $false
    foreach ($option in @($Options)) {
        switch ($option) {
            "--build" { $build = $true }
            "--with-runner" { $withRunner = $true }
            "--no-browser" { }
            { $_ -in @("-h", "--help") } { Write-Host "用法：k12.ps1 restart [--build] [--with-runner]"; return }
            default { Write-K12Error "未知参数：$option"; exit 2 }
        }
    }
    Import-K12RuntimeEnv
    Assert-K12RuntimeConfigLoaded
    Initialize-K12RuntimeStorage
    if ($build) { Invoke-K12InstallAndBuild }
    Invoke-K12Stop -Options @()
    if ($withRunner) {
        Invoke-K12Start -Options @("--with-runner")
    } else {
        Invoke-K12Start -Options @()
    }
}

function Invoke-K12Lan {
    param([string[]]$Options)
    $usage = "用法：k12.cmd lan [--build] [--without-runner]"
    $build = $false
    $withRunner = $true
    foreach ($option in @($Options)) {
        switch ($option) {
            "--build" { $build = $true }
            "--with-runner" { $withRunner = $true }
            "--without-runner" { $withRunner = $false }
            { $_ -in @("-h", "--help") } { Write-Host $usage; return }
            default { throw "未知参数：$option。$usage" }
        }
    }

    Import-K12RuntimeEnv
    Assert-K12RuntimeConfigLoaded
    if ($env:APP_ENV -eq "production") { throw "Wi-Fi 演示入口仅用于本机开发配置。" }
    $address = Get-K12PrivateWifiAddress
    if (-not $address) {
        throw "未找到唯一的 Wi-Fi 私网地址。请将电脑连接到手机热点，再运行 k12-lan.cmd。"
    }
    $origin = "http://${address}:15273"
    $state = Get-K12VerifiedHostState
    if (-not $state.TabletOrigin -and -not (Test-K12PortFree -Port 15273)) {
        throw "端口 15273 已被占用：$(Get-K12PortListener -Port 15273)"
    }
    $ready = $state.TabletOrigin -eq $origin -and $state.WithRunner -eq $withRunner -and
        (Test-K12Http -Url "$origin/health/ready") -and
        (-not $withRunner -or (Test-K12Http -Url "http://127.0.0.1:18090/health"))
    if ($build) {
        Invoke-K12Npm -Arguments @("run", "build", "--prefix", "frontend") | Out-Null
    }
    if ($ready) {
        Write-K12Info "已复用当前 Wi-Fi 演示服务。"
    } else {
        if ($state) { Invoke-K12Stop -Options @() }
        $startOptions = @()
        if ($withRunner) { $startOptions += "--with-runner" }
        Invoke-K12Start -Options $startOptions -EnableLan
        $deadline = (Get-Date).AddSeconds(12)
        do {
            $state = Get-K12VerifiedHostState
            if ($state.TabletOrigin -eq $origin -and (Test-K12Http -Url "$origin/health/ready")) {
                $ready = $true
                break
            }
            Start-Sleep -Milliseconds 500
        } while ((Get-Date) -lt $deadline)
    }
    if (-not $ready) {
        throw "Wi-Fi 入口未就绪。确认电脑仍连着热点，并查看 k12.cmd logs tablet。"
    }
    Write-K12Info "平板登录：$origin/login"
    Write-K12Info "3D 体验：$origin/experiences-3d"
}

function Invoke-K12Status {
    param([string[]]$Options)
    Assert-K12NoExtraArguments -Rest $Options -Usage "k12.ps1 status"
    Import-K12RuntimeEnv
    Write-K12Info "—— 数据库容器 ——"
    if (Test-K12DockerDaemon) {
        Invoke-K12Compose -Arguments @("ps") -AllowFailure | Out-Null
    } else {
        Write-K12Info "Docker 守护进程未运行。"
    }
    $state = Get-K12VerifiedHostState
    if ($state) {
        Write-K12Info "本机开发进程：运行中（PID $($state.SupervisorPid)）"
        if ($state.PSObject.Properties["TabletOrigin"] -and $state.TabletOrigin) {
            Write-K12Info "平板 Wi-Fi 入口：$($state.TabletOrigin)/experiences-3d"
        }
        $memory = @($state.Services) | Where-Object { $_.Name -eq "memory-worker" } | Select-Object -First 1
        if ($memory -and (Test-K12ProcessAlive -ProcessId ([int]$memory.Pid))) {
            Write-K12Info "个人记忆 Worker：运行中（PID $($memory.Pid)）"
        } else {
            Write-K12Info "个人记忆 Worker：未运行；重启本机开发服务以加载新组件。"
        }
        if (Test-K12Http -Url "http://127.0.0.1:18090/health") {
            Write-K12Info "runner：健康（本机端口 18090）"
        } else {
            Write-K12Info "runner：未就绪，编程运行不可用"
        }
        if ($env:LOCAL_AGENT_BASE_URL) {
            if (Test-K12Http -Url "http://127.0.0.1:18082/health/ready") {
                Write-K12Info "本地 Agent：健康（本机端口 18082）"
            } else {
                Write-K12Info "本地 Agent：未就绪；查看 k12.ps1 logs local-agent。"
            }
        }
    } else {
        Write-K12Info "本机开发进程：未运行"
    }
}

function Invoke-K12Logs {
    param([string[]]$Options)
    Import-K12RuntimeEnv
    $stateDirectory = $env:K12_RUNTIME_STATE_DIR
    # Host services share one console in the background runtime, so their output
    # lands in host.out.log/host.err.log; PostgreSQL logs come from Compose.
    $hostServices = @("api", "web", "memory-worker", "worker", "runner", "local-agent", "host")
    $requested = @($Options)
    $wantedHost = ($requested.Count -eq 0)
    foreach ($name in $requested) {
        if ($hostServices -contains $name) { $wantedHost = $true }
    }
    $printed = $false
    if ($wantedHost) {
        foreach ($file in @("host.out.log", "host.err.log")) {
            $candidate = Join-Path $stateDirectory $file
            if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                Write-K12Info "—— $file（最近 100 行）——"
                Get-Content -LiteralPath $candidate -Tail 100 -Encoding UTF8
                $printed = $true
            }
        }
        if (-not $printed) {
            Write-K12Info "本机运行日志尚未生成；先执行 k12.ps1 start 或 k12.ps1 dev。"
        }
        if ($requested -contains "local-agent") {
            foreach ($file in @("local-agent.out.log", "local-agent.err.log")) {
                $candidate = Join-Path $stateDirectory $file
                if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                    Write-K12Info "—— $file（最近 100 行）——"
                    Get-Content -LiteralPath $candidate -Tail 100 -Encoding UTF8
                    $printed = $true
                }
            }
        }
    }
    $composeNames = @($requested | Where-Object { $hostServices -notcontains $_ })
    if ($requested.Count -eq 0) {
        if ($printed) { return }
        $composeNames = @("postgres-dev", "postgres-test")
    }
    if ($composeNames.Count -gt 0) {
        $arguments = @("logs", "--tail", "100") + $composeNames
        Invoke-K12Compose -Arguments $arguments -AllowFailure | Out-Null
    } elseif (-not $printed -and $requested.Count -gt 0) {
        Write-K12Error "未知服务：$($requested -join ' ')"
        exit 2
    }
}

# ---------------------------------------------------------------- check

function Assert-K12FilesEqual {
    param([Parameter(Mandatory = $true)][string]$Expected, [Parameter(Mandatory = $true)][string]$Actual, [string]$Label)
    $left = [System.IO.File]::ReadAllLines($Expected)
    $right = [System.IO.File]::ReadAllLines($Actual)
    $differences = @(Compare-Object -ReferenceObject $left -DifferenceObject $right)
    if ($differences.Count -gt 0) {
        Write-K12Error "$Label 与仓库不一致（$($differences.Count) 处差异）："
        $differences | Select-Object -First 40 | ForEach-Object {
            Write-Host ("  {0} {1}" -f $_.SideIndicator, $_.InputObject)
        }
        throw "$Label 校验失败"
    }
}

function Invoke-K12Check {
    param([string[]]$Options)
    Assert-K12NoExtraArguments -Rest $Options -Usage "k12.ps1 check"
    if (Test-Path -LiteralPath (Get-K12ConfigPath)) { Import-K12RuntimeEnv }
    Assert-K12RuntimeConfigLoaded -RequireTestDatabase
    $env:APP_ENV = "test"
    $env:GATEWAY_MODE = "fixture"
    # The backend tests import app.* and runner.* from the checkout, exactly like
    # the PYTHONPATH the bash check sets.
    $env:PYTHONPATH = "$K12Root;$K12Root\backend"
    if (-not (Start-K12DockerIfNeeded)) {
        throw "Docker 守护进程不可用；完整检查需要隔离测试库。"
    }
    Invoke-K12Compose -Arguments @("up", "-d", "postgres-test") | Out-Null
    Wait-K12Database -Service "postgres-test" | Out-Null

    Write-K12Step "校验隔离测试库地址"
    Invoke-K12UvPython -Arguments @(
        "-c",
        "from app.core.test_database import validate_test_database_url; import os; validate_test_database_url(os.environ.get('TEST_DATABASE_URL'))"
    ) | Out-Null

    Invoke-K12Migrations
    Write-K12Step "协议检查"
    Invoke-K12UvPython -Arguments @((Join-Path $K12Root "contracts\test_contracts.py"), "-v") | Out-Null

    $temporary = Join-Path ([System.IO.Path]::GetTempPath()) ("k12-check-" + [Guid]::NewGuid().ToString("N"))
    New-K12Directory -Path $temporary | Out-Null
    try {
        Write-K12Step "OpenAPI 与前端类型同步"
        foreach ($spec in @("identity", "content", "learning", "admin")) {
            $module = $spec
            if ($spec -eq "admin") { $module = "authoring" }
            $exported = Join-Path $temporary "$spec.json"
            Invoke-K12UvPython -Arguments @("-m", "app.modules.$module.openapi", $exported) `
                -WorkingDirectory (Join-Path $K12Root "backend") | Out-Null
            Assert-K12FilesEqual -Expected (Join-Path $K12Root "contracts\openapi.$spec.json") `
                -Actual $exported -Label "contracts/openapi.$spec.json"
            $generated = Join-Path $temporary "$spec.ts"
            Invoke-K12Npm -Arguments @(
                "--prefix", "frontend", "exec", "--", "openapi-typescript",
                (Join-Path $K12Root "contracts\openapi.$spec.json"), "-o", $generated
            ) | Out-Null
            Assert-K12FilesEqual -Expected (Join-Path $K12Root "frontend\src\shared\types\generated\$spec.ts") `
                -Actual $generated -Label "frontend/src/shared/types/generated/$spec.ts"
        }

        Write-K12Step "后端测试（pytest）"
        # The per-user system temp root can be left unusable by an earlier
        # sandboxed process (an inaccessible %TEMP%\pytest-of-<user>), and a
        # check must not depend on machine state outside this project. A
        # dedicated base also makes tmp_path deterministic between runs.
        $pytestBase = Join-Path $env:K12_RUNTIME_STATE_DIR "pytest-tmp"
        New-K12Directory -Path $pytestBase | Out-Null
        Invoke-K12UvPython -Arguments @(
            "pytest", (Join-Path $K12Root "backend\tests"), "-q", "--basetemp", $pytestBase
        ) | Out-Null
        Write-K12Step "后端静态检查（ruff）"
        Invoke-K12UvPython -Arguments @("ruff", "check", (Join-Path $K12Root "backend")) | Out-Null
        Invoke-K12UvPython -Arguments @("ruff", "format", "--check", (Join-Path $K12Root "backend")) | Out-Null
        Write-K12Step "前端单测、类型与构建"
        Invoke-K12Npm -Arguments @("test", "--prefix", "frontend") | Out-Null
        Invoke-K12Npm -Arguments @("run", "typecheck", "--prefix", "frontend") | Out-Null
        Invoke-K12Npm -Arguments @("run", "build", "--prefix", "frontend") | Out-Null
        Write-K12Step "Knodo 资产检查"
        Invoke-K12UvPython -Arguments @((Join-Path $K12Root "scripts\package-knodo.py"), "verify") | Out-Null
    } finally {
        Remove-Item -LiteralPath $temporary -Recurse -Force -ErrorAction SilentlyContinue
    }
    Write-K12Info "PASS: 协议、后端、前端、构建及 Knodo 资产检查完成。"
}

# ---------------------------------------------------------------- dispatch

switch ($Command) {
    "setup" { Invoke-K12Setup -Options $Arguments }
    "dev" { $code = Invoke-K12Dev -Options $Arguments; exit $code }
    "start" { Invoke-K12Start -Options $Arguments }
    "lan" { Invoke-K12Lan -Options $Arguments }
    "stop" { Invoke-K12Stop -Options $Arguments }
    "restart" { Invoke-K12Restart -Options $Arguments }
    "status" { Invoke-K12Status -Options $Arguments }
    "logs" { Invoke-K12Logs -Options $Arguments }
    "doctor" {
        Assert-K12NoExtraArguments -Rest $Arguments -Usage "k12.ps1 doctor"
        exit (Invoke-K12Doctor)
    }
    "check" { Invoke-K12Check -Options $Arguments }
    { $_ -in @("-h", "--help", "help", "") } { Show-K12Usage }
    default {
        Write-K12Error "未知命令：$Command"
        Show-K12Usage
        exit 2
    }
}
exit 0
