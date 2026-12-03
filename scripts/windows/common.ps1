# Shared helpers for the Windows entry points (k12.ps1, scripts/windows/*.ps1).
#
# This mirrors scripts/load-runtime-env.sh and scripts/runtime-storage.sh: the
# same private runtime.env, the same absolute storage roots, and the same
# fail-closed checks. It is dot-sourced, never executed on its own.
#
# Compatible with Windows PowerShell 5.1 and PowerShell 7.
# Deliberately no Set-StrictMode: $LASTEXITCODE is unset until a native command
# runs, and strict mode would turn that engine detail into a script failure.

function Get-K12Root {
    # scripts/windows/common.ps1 -> repository root
    return (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
}

function Initialize-K12Console {
    # Chinese messages are UTF-8. Windows PowerShell 5.1 would otherwise decode
    # native-command output with the OEM code page and mangle them.
    try {
        [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    } catch {
        # Redirected or hostless consoles reject the change; output still works.
    }
    $global:OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    $env:PYTHONUTF8 = "1"
    $env:PYTHONIOENCODING = "utf-8"
    # The uv cache usually lives on C: while the checkout may live elsewhere;
    # hardlinking across volumes is unsupported.
    if (-not $env:UV_LINK_MODE) { $env:UV_LINK_MODE = "copy" }
}

function Get-K12AccountHome {
    if ($env:USERPROFILE) { return $env:USERPROFILE }
    $accountHome = [Environment]::GetFolderPath("UserProfile")
    if (-not $accountHome) { throw "无法确定当前账户的主目录。" }
    return $accountHome
}

function Get-K12ConfigPath {
    if ($env:K12_RUNTIME_ENV_FILE) {
        return $env:K12_RUNTIME_ENV_FILE
    }
    $accountHome = Get-K12AccountHome
    return (Join-Path (Join-Path $accountHome ".config\k12") "runtime.env")
}

function Assert-K12AbsolutePath {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)][string]$Label)
    if (-not [System.IO.Path]::IsPathRooted($Path)) {
        throw "$Label 必须是绝对路径：$Path"
    }
}

function Get-K12EnvValue {
    param([Parameter(Mandatory = $true)][string]$Name)
    return [Environment]::GetEnvironmentVariable($Name, "Process")
}

function Set-K12EnvValue {
    param([Parameter(Mandatory = $true)][string]$Name, [string]$Value = "")
    [Environment]::SetEnvironmentVariable($Name, $Value, "Process")
}

function Initialize-K12StorageEnv {
    # Host equivalents of the /app/backend/storage paths used by Compose.
    if (-not $env:K12_RUNTIME_STORAGE_ROOT) {
        $accountHome = Get-K12AccountHome
        $env:K12_RUNTIME_STORAGE_ROOT = Join-Path (Join-Path $accountHome ".local\share\k12") "runtime-storage"
    }
    if (-not $env:K12_RUNTIME_STATE_DIR) {
        $accountHome = Get-K12AccountHome
        $env:K12_RUNTIME_STATE_DIR = Join-Path (Join-Path $accountHome ".local/state") "k12"
    }
    Assert-K12AbsolutePath -Path $env:K12_RUNTIME_STORAGE_ROOT -Label "K12_RUNTIME_STORAGE_ROOT"
    Assert-K12AbsolutePath -Path $env:K12_RUNTIME_STATE_DIR -Label "K12_RUNTIME_STATE_DIR"
    # Compose sets the container paths explicitly in compose.yaml; a host-run
    # process always uses the shared host root, exactly like runtime-storage.sh,
    # even when runtime.env still carries the old /app/backend/storage default.
    if ($env:K12_RUNTIME_CONTAINER -ne "1") {
        $env:RESOURCE_STORAGE_ROOT = Join-Path $env:K12_RUNTIME_STORAGE_ROOT "resources"
        $env:AUTHORING_ARTIFACT_ROOT = Join-Path $env:K12_RUNTIME_STORAGE_ROOT "authoring"
        $env:AUTHORING_BUNDLE_ROOT = Join-Path $env:K12_RUNTIME_STORAGE_ROOT "authoring-bundles"
        $env:KNODO_BUDGET_LEDGER_PATH = Join-Path $env:K12_RUNTIME_STORAGE_ROOT "private\knodo-runtime-budget.json"
    }
}

function Import-K12RuntimeEnv {
    <#
      Load the private NAME=value runtime configuration into this process.
      Values stay literal: no quoting, expansion, or shell syntax, matching
      scripts/load-runtime-env.sh. Windows has no POSIX mode bits, so the
      0600 requirement is replaced by the account-profile ACL boundary.
    #>
    $path = Get-K12ConfigPath
    Assert-K12AbsolutePath -Path $path -Label "K12_RUNTIME_ENV_FILE"
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "缺少本机运行配置：$path`n请先执行 k12.ps1 setup。"
    }
    $env:K12_RUNTIME_ENV_FILE = $path
    $lineNumber = 0
    foreach ($line in [System.IO.File]::ReadAllLines($path)) {
        $lineNumber++
        if ($line.Length -eq 0) { continue }
        if ($line.StartsWith("#")) { continue }
        $index = $line.IndexOf("=")
        if ($index -lt 1) {
            throw "运行配置第 $lineNumber 行缺少 NAME=value：$line"
        }
        $name = $line.Substring(0, $index)
        $value = $line.Substring($index + 1)
        if ($name -notmatch '^[A-Z][A-Z0-9_]*$') {
            throw "运行配置第 $lineNumber 行的变量名不合法：$name"
        }
        Set-K12EnvValue -Name $name -Value $value
    }
    Initialize-K12StorageEnv
    if ($env:POSTGRES_DEV_PASSWORD) {
        if (-not $env:DATABASE_URL) {
            $env:DATABASE_URL = "postgresql+asyncpg://k12r1_app:$($env:POSTGRES_DEV_PASSWORD)@127.0.0.1:55433/k12r1_dev"
        }
    }
    if ($env:POSTGRES_TEST_PASSWORD) {
        if (-not $env:TEST_DATABASE_URL) {
            $env:TEST_DATABASE_URL = "postgresql+asyncpg://k12r1_test:$($env:POSTGRES_TEST_PASSWORD)@127.0.0.1:55434/k12r1_test"
        }
    }
}

function Assert-K12RuntimeConfigLoaded {
    param([switch]$RequireTestDatabase)
    foreach ($name in @("POSTGRES_DEV_PASSWORD", "APP_SESSION_SECRET")) {
        if (-not (Get-K12EnvValue -Name $name)) {
            throw "运行配置缺少 $name；请重新执行 k12.ps1 setup。"
        }
    }
    if ($RequireTestDatabase -and -not (Get-K12EnvValue -Name "TEST_DATABASE_URL")) {
        throw "运行配置缺少 TEST_DATABASE_URL；测试拒绝非隔离数据库。"
    }
}

function New-K12Secret {
    param([int]$Bytes = 36)
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $buffer = New-Object byte[] $Bytes
        $rng.GetBytes($buffer)
    } finally {
        $rng.Dispose()
    }
    $text = [Convert]::ToBase64String($buffer)
    return $text.TrimEnd("=").Replace("+", "-").Replace("/", "_")
}

function Write-K12Info { param([string]$Message) Write-Host $Message }
function Write-K12Step { param([string]$Message) Write-Host "==> $Message" -ForegroundColor Cyan }
function Write-K12Warn { param([string]$Message) Write-Host "WARN $Message" -ForegroundColor Yellow }
function Write-K12Error { param([string]$Message) Write-Host "FAIL $Message" -ForegroundColor Red }

function Test-K12Command {
    param([Parameter(Mandatory = $true)][string]$Name)
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Resolve-K12Executable {
    param([Parameter(Mandatory = $true)][string]$Name, [string]$Hint = "")
    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if (-not $command) {
        $suffix = ""
        if ($Hint) { $suffix = "（$Hint）" }
        throw "找不到命令：$Name$suffix"
    }
    return $command.Source
}

function Get-K12Uv {
    return (Resolve-K12Executable -Name "uv" -Hint "安装：winget install --id astral-sh.uv")
}

function Invoke-K12Native {
    <#
      Run a native command and return its exit code.

      uv, docker and npm write progress to stderr. With $ErrorActionPreference
      set to Stop, PowerShell turns that ordinary output into a terminating
      NativeCommandError, so native calls always run under Continue and report
      failure through $LASTEXITCODE.
    #>
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [string]$WorkingDirectory = ""
    )
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $pushed = $false
    try {
        if ($WorkingDirectory) {
            Push-Location -LiteralPath $WorkingDirectory
            $pushed = $true
        }
        # Interpolating each item to a string keeps the command's own output on
        # the console without mixing it into this function's return value, which
        # must stay the exit code. It also renders uv/docker/npm progress as
        # plain text instead of PowerShell's NativeCommandError wrapper.
        & $FilePath @Arguments 2>&1 | ForEach-Object { Write-Host "$_" }
        $code = $LASTEXITCODE
    } finally {
        if ($pushed) { Pop-Location }
        $ErrorActionPreference = $previousPreference
    }
    return $code
}

function Invoke-K12Uv {
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [switch]$AllowFailure
    )
    $uv = Get-K12Uv
    $code = Invoke-K12Native -FilePath $uv -Arguments $Arguments -WorkingDirectory (Get-K12Root)
    if ($code -ne 0 -and -not $AllowFailure) {
        throw "uv 失败（退出码 $code）：$($Arguments -join ' ')"
    }
    return $code
}

function Invoke-K12UvPython {
    <#
      Run a Python module or expression from the locked backend environment.
      The Windows venv lives in backend\.venv\Scripts, so plain `python` from
      PATH is never assumed.
    #>
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [string]$WorkingDirectory = "",
        [switch]$AllowFailure
    )
    $uv = Get-K12Uv
    $root = Get-K12Root
    if (-not $WorkingDirectory) { $WorkingDirectory = $root }
    $fullArguments = @("run", "--project", (Join-Path $root "backend"), "--locked") + $Arguments
    if ($Arguments.Count -gt 0 -and ($Arguments[0] -eq "-c" -or $Arguments[0] -eq "-m" -or $Arguments[0].EndsWith(".py"))) {
        $fullArguments = @("run", "--project", (Join-Path $root "backend"), "--locked", "python") + $Arguments
    }
    $code = Invoke-K12Native -FilePath $uv -Arguments $fullArguments -WorkingDirectory $WorkingDirectory
    if ($code -ne 0 -and -not $AllowFailure) {
        throw "uv run 失败（退出码 $code）：$($Arguments -join ' ')"
    }
    return $code
}

function Invoke-K12Npm {
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [switch]$AllowFailure
    )
    $npm = Resolve-K12Executable -Name "npm.cmd" -Hint "安装 Node.js 18 以上版本"
    $code = Invoke-K12Native -FilePath $npm -Arguments $Arguments -WorkingDirectory (Get-K12Root)
    if ($code -ne 0 -and -not $AllowFailure) {
        throw "npm 失败（退出码 $code）：$($Arguments -join ' ')"
    }
    return $code
}

function Invoke-K12Compose {
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [switch]$AllowFailure,
        [switch]$Quiet
    )
    $root = Get-K12Root
    $docker = Resolve-K12Executable -Name "docker" -Hint "安装 Docker Desktop 并启动"
    $fullArguments = @("compose") + $Arguments
    if ($Quiet) {
        $previousPreference = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            Push-Location -LiteralPath $root
            try {
                $output = & $docker @fullArguments 2>&1
                $code = $LASTEXITCODE
            } finally {
                Pop-Location
            }
        } finally {
            $ErrorActionPreference = $previousPreference
        }
        if ($code -ne 0 -and -not $AllowFailure) {
            $output | Write-Host
            throw "docker compose 失败（退出码 $code）：$($Arguments -join ' ')"
        }
        return [pscustomobject]@{ Code = $code; Output = $output }
    }
    $code = Invoke-K12Native -FilePath $docker -Arguments $fullArguments -WorkingDirectory $root
    if ($code -ne 0 -and -not $AllowFailure) {
        throw "docker compose 失败（退出码 $code）：$($Arguments -join ' ')"
    }
    return $code
}

function Test-K12DockerDaemon {
    $docker = Get-Command "docker" -ErrorAction SilentlyContinue
    if (-not $docker) { return $false }
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $docker.Source info --format "{{.ServerVersion}}" *> $null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $previous
    }
}

function Start-K12DockerIfNeeded {
    if (Test-K12DockerDaemon) { return $true }
    $desktop = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"
    if (Test-Path -LiteralPath $desktop) {
        Write-K12Info "Docker 守护进程未运行，正在启动 Docker Desktop……"
        Start-Process -FilePath $desktop | Out-Null
    } else {
        return $false
    }
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        if (Test-K12DockerDaemon) { return $true }
        Start-Sleep -Seconds 2
    }
    return (Test-K12DockerDaemon)
}

function Get-K12ComposeContainer {
    <#
      Return the single container id for a Compose service in this project, or
      an empty string. Multiple matches are ambiguous and fail closed.
    #>
    param([Parameter(Mandatory = $true)][string]$Service)
    $docker = Resolve-K12Executable -Name "docker"
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $ids = & $docker ps -aq --filter "label=com.docker.compose.project=k12r1" `
            --filter "label=com.docker.compose.service=$Service" 2>$null
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    if ($code -ne 0) { return "" }
    $list = @($ids | Where-Object { $_ -and $_.Trim().Length -gt 0 })
    if ($list.Count -gt 1) {
        throw "找到多个 K12 $Service 容器，无法安全推断凭据。"
    }
    if ($list.Count -eq 0) { return "" }
    return $list[0].Trim()
}

function Get-K12ContainerEnvValue {
    param([string]$Container, [Parameter(Mandatory = $true)][string]$Name)
    if (-not $Container) { return "" }
    $docker = Resolve-K12Executable -Name "docker"
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $lines = & $docker inspect $Container --format "{{range .Config.Env}}{{println .}}{{end}}" 2>$null
    } finally {
        $ErrorActionPreference = $previous
    }
    foreach ($line in @($lines)) {
        if ($line -and $line.StartsWith("$Name=")) {
            return $line.Substring($Name.Length + 1).Trim()
        }
    }
    return ""
}

function Test-K12ComposeVolume {
    param([Parameter(Mandatory = $true)][string]$Name)
    $docker = Resolve-K12Executable -Name "docker"
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $docker volume inspect $Name *> $null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $previous
    }
}

function Wait-K12Database {
    param([Parameter(Mandatory = $true)][string]$Service, [int]$TimeoutSeconds = 90)
    $container = Get-K12ComposeContainer -Service $Service
    if (-not $container) { throw "数据库容器未创建：$Service" }
    $docker = Resolve-K12Executable -Name "docker"
    $state = "unknown"
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $previous = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            $state = (& $docker inspect -f "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}" $container 2>$null | Select-Object -First 1)
        } finally {
            $ErrorActionPreference = $previous
        }
        if ($state -eq "healthy") { return $true }
        Start-Sleep -Seconds 1
    }
    throw "数据库未就绪：$Service（$state）"
}

function Get-K12PortListener {
    param([Parameter(Mandatory = $true)][int]$Port)
    $connections = @()
    if (Get-Command "Get-NetTCPConnection" -ErrorAction SilentlyContinue) {
        $connections = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
    }
    if ($connections.Count -gt 0) {
        $owners = @()
        foreach ($connection in $connections) {
            $process = Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue
            if ($process) { $owners += "$($process.ProcessName)($($process.Id))" }
        }
        return ($owners -join ", ")
    }
    # Fall back to a connect probe when the NetTCPIP module is unavailable.
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        if ($async.AsyncWaitHandle.WaitOne(300)) {
            try {
                $client.EndConnect($async)
                return "unknown listener"
            } catch {
                return ""
            }
        }
        return ""
    } finally {
        $client.Close()
    }
}

function Test-K12PortFree {
    param([Parameter(Mandatory = $true)][int]$Port)
    return ((Get-K12PortListener -Port $Port) -eq "")
}

function Wait-K12PortFree {
    param([Parameter(Mandatory = $true)][int]$Port, [int]$TimeoutSeconds = 20)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-K12PortFree -Port $Port) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return (Test-K12PortFree -Port $Port)
}

function Get-K12PrivateWifiAddress {
    try {
        $wireless = @(Get-NetAdapter -Physical -ErrorAction Stop | Where-Object {
            $_.Status -eq "Up" -and [int]$_.NdisPhysicalMedium -in @(1, 9)
        })
        $addresses = @(foreach ($adapter in $wireless) {
            Get-NetIPAddress -InterfaceIndex $adapter.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
                Where-Object { $_.AddressState -eq "Preferred" -and -not $_.SkipAsSource -and
                    $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } |
                Select-Object -ExpandProperty IPAddress
        })
        if ($addresses.Count -eq 1) { return $addresses[0] }
    } catch {
        Write-Warning "未能读取物理 Wi-Fi 网卡。"
    }
}

function Test-K12Http {
    param([Parameter(Mandatory = $true)][string]$Url, [int]$TimeoutSeconds = 3)
    try {
        $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSeconds
        return ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300)
    } catch {
        return $false
    }
}

function ConvertTo-K12Argument {
    <#
      Quote one argument for a Windows command line (CreateProcess rules), so a
      checkout path containing spaces survives being passed to uv, npm or cmd.
    #>
    param([string]$Value = "")
    if ($Value -eq "") { return '""' }
    if ($Value -notmatch '[\s"]') { return $Value }
    $builder = New-Object System.Text.StringBuilder
    [void]$builder.Append('"')
    $backslashes = 0
    foreach ($character in $Value.ToCharArray()) {
        if ($character -eq '\') {
            $backslashes++
            continue
        }
        if ($character -eq '"') {
            [void]$builder.Append('\' * ($backslashes * 2 + 1))
            [void]$builder.Append('"')
            $backslashes = 0
            continue
        }
        if ($backslashes -gt 0) {
            [void]$builder.Append('\' * $backslashes)
            $backslashes = 0
        }
        [void]$builder.Append($character)
    }
    if ($backslashes -gt 0) { [void]$builder.Append('\' * ($backslashes * 2)) }
    [void]$builder.Append('"')
    return $builder.ToString()
}

function Start-K12Process {
    <#
      Start one child process and return it.

      Deliberately uses System.Diagnostics.Process instead of Start-Process:
      Start-Process rebuilds the environment into a case-sensitive dictionary
      and throws when a Windows process carries both NO_PROXY and no_proxy.
      Leaving the environment untouched also inherits the parent block exactly.

      With -StdoutPath/-StderrPath the child is launched through cmd.exe so the
      redirection belongs to the child and this process never pumps pipes.
    #>
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [string]$WorkingDirectory = "",
        [string]$StdoutPath = "",
        [string]$StderrPath = "",
        [switch]$Hidden
    )
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $quoted = @($Arguments | ForEach-Object { ConvertTo-K12Argument $_ })
    if ($StdoutPath -or $StderrPath) {
        $inner = '"' + $FilePath + '"'
        if ($quoted.Count -gt 0) { $inner += " " + ($quoted -join " ") }
        if ($StdoutPath -and $StderrPath -and ($StdoutPath -eq $StderrPath)) {
            $inner += ' > "' + $StdoutPath + '" 2>&1'
        } else {
            if ($StdoutPath) { $inner += ' > "' + $StdoutPath + '"' }
            if ($StderrPath) { $inner += ' 2> "' + $StderrPath + '"' }
        }
        $info.FileName = $env:ComSpec
        if (-not $info.FileName) { $info.FileName = "cmd.exe" }
        # /s keeps cmd's quote stripping predictable for a fully quoted command.
        $info.Arguments = '/d /s /c "' + $inner + '"'
        $info.CreateNoWindow = $true
    } else {
        $info.FileName = $FilePath
        $info.Arguments = ($quoted -join " ")
        $info.CreateNoWindow = [bool]$Hidden
    }
    if ($WorkingDirectory) { $info.WorkingDirectory = $WorkingDirectory }
    $info.UseShellExecute = $false
    return [System.Diagnostics.Process]::Start($info)
}

function Stop-K12ProcessTree {
    param([Parameter(Mandatory = $true)][int]$ProcessId)
    $taskkill = Join-Path $env:SystemRoot "System32\taskkill.exe"
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $taskkill /PID $ProcessId /T /F *> $null
    } finally {
        $ErrorActionPreference = $previous
    }
}

function Test-K12ProcessAlive {
    param([Parameter(Mandatory = $true)][int]$ProcessId)
    return [bool](Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)
}

function Get-K12ProcessCommandLine {
    param([Parameter(Mandatory = $true)][int]$ProcessId)
    try {
        $process = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop
        if ($process) { return [string]$process.CommandLine }
    } catch {
        return ""
    }
    return ""
}

function New-K12Directory {
    param([Parameter(Mandatory = $true)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) {
        New-Item -ItemType Directory -Path $Path -Force | Out-Null
    }
    return $Path
}

function Get-K12LogDirectory {
    $state = $env:K12_RUNTIME_STATE_DIR
    if (-not $state) {
        $state = Join-Path (Join-Path (Get-K12AccountHome) ".local\state") "k12"
        $env:K12_RUNTIME_STATE_DIR = $state
    }
    $directory = Join-Path $state "logs"
    New-K12Directory -Path $directory | Out-Null
    return $directory
}

function Start-K12LoggedProcess {
    <#
      Start one host service with its output captured to the state directory.
      The bash runtime uses setsid plus a process group; Windows needs the whole
      child tree, so callers stop services through Stop-K12ProcessTree.
    #>
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$WorkingDirectory,
        [string]$LogDirectory = ""
    )
    if (-not $LogDirectory) { $LogDirectory = Get-K12LogDirectory }
    $stdout = Join-Path $LogDirectory "$Name.out.log"
    $stderr = Join-Path $LogDirectory "$Name.err.log"
    $process = Start-Process -FilePath $FilePath -ArgumentList $Arguments `
        -WorkingDirectory $WorkingDirectory -NoNewWindow -PassThru `
        -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    return [pscustomobject]@{ Name = $Name; Process = $process; Stdout = $stdout; Stderr = $stderr }
}
