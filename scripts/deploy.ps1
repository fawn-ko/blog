# ===========================================================================
# Anime Blog 一键部署脚本 — Windows PowerShell
# 功能: 检查环境 → 启动服务 → 健康检查 → 报告状态
# 用法:
#   .\scripts\deploy.ps1              # 生产环境部署
#   .\scripts\deploy.ps1 -Mode local  # 本地验证部署(SQLite+fakeredis)
#   .\scripts\deploy.ps1 -Action down # 停止所有服务
#   .\scripts\deploy.ps1 -Action status # 查看服务状态
#   .\scripts\deploy.ps1 -Action logs # 查看实时日志
# ===========================================================================
param(
    [ValidateSet('prod', 'local')]
    [string]$Mode = 'prod',

    [ValidateSet('up', 'down', 'status', 'logs')]
    [string]$Action = 'up'
)

# ---------- 项目根目录 ----------
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
Set-Location $ProjectRoot

# ---------- 确定配置文件 ----------
if ($Mode -eq 'local') {
    $ComposeFile = 'docker-compose.local.yml'
    $EnvFile = '.env.local'
} else {
    $ComposeFile = 'docker-compose.prod.yml'
    $EnvFile = '.env'
}

# ---------- 辅助函数 ----------
function Write-Info($msg)    { Write-Host "[INFO]  $msg" -ForegroundColor Blue }
function Write-Ok($msg)      { Write-Host "[OK]    $msg" -ForegroundColor Green }
function Write-WarnMsg($msg) { Write-Host "[WARN]  $msg" -ForegroundColor Yellow }
function Write-Err($msg)     { Write-Host "[ERROR] $msg" -ForegroundColor Red }

# ---------- 检查前置依赖 ----------
function Test-Prerequisites {
    Write-Info "检查前置依赖..."

    # Docker
    $dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $dockerCmd) {
        Write-Err "Docker 未安装!"
        Write-Host ""
        Write-Host "安装方法:" -ForegroundColor Cyan
        Write-Host "  1. 下载 Docker Desktop: https://www.docker.com/products/docker-desktop/"
        Write-Host "  2. 运行安装程序并重启电脑"
        Write-Host "  3. 启动 Docker Desktop(等待右下角图标变为绿色)"
        Write-Host "  4. 重新运行此脚本"
        exit 1
    }
    $dockerVer = (docker --version 2>$null) -replace 'Docker version ', '' -replace ', build.*', ''
    Write-Ok "Docker $dockerVer"

    # Docker Compose
    $composeVer = docker compose version --short 2>$null
    if (-not $composeVer) {
        Write-Err "Docker Compose 未安装! Docker Desktop 自带 Compose v2,请确认 Docker Desktop 已正确安装"
        exit 1
    }
    Write-Ok "Docker Compose $composeVer"

    # Docker 守护进程
    $dockerInfo = docker info 2>$null
    if (-not $dockerInfo) {
        Write-Err "Docker 守护进程未运行!"
        Write-Host "  请启动 Docker Desktop(开始菜单 → Docker Desktop)"
        exit 1
    }
    Write-Ok "Docker 守护进程运行中"
}

# ---------- 检查环境变量文件 ----------
function Test-EnvFile {
    if (-not (Test-Path $EnvFile)) {
        Write-WarnMsg "$EnvFile 不存在"
        if ($Mode -eq 'local') {
            Write-Info "从模板创建 .env.local..."
            Copy-Item .env.local.example .env.local
            Write-WarnMsg "请修改 .env.local 中的 JWT_SECRET_KEY 后重新运行: .\scripts\deploy.ps1 -Mode local"
            exit 0
        } else {
            Write-Info "从模板创建 .env..."
            Copy-Item .env.example .env
            Write-WarnMsg "请修改 .env 中的密码和密钥后重新运行: .\scripts\deploy.ps1"
            exit 0
        }
    }
    Write-Ok "环境变量文件: $EnvFile"

    # 生产环境检查默认密码
    if ($Mode -eq 'prod') {
        $envContent = Get-Content $EnvFile -Raw
        if ($envContent -match 'ChangeMe|REPLACE_WITH_') {
            Write-Err "$EnvFile 中仍包含占位符密码(ChangeMe 或 REPLACE_WITH_*)! 请替换为强密码后重新运行"
            exit 1
        }
        Write-Ok "密码检查通过(无占位符密码)"
    }
}

# ---------- 启动服务 ----------
function Start-Services {
    Write-Info "启动服务 (模式: $Mode, 文件: $ComposeFile)..."
    docker compose -f $ComposeFile --env-file $EnvFile up -d --build
    if ($LASTEXITCODE -ne 0) {
        Write-Err "服务启动失败!"
        exit 1
    }
    Write-Ok "所有服务已启动"
}

# ---------- 健康检查 ----------
function Wait-ForHealth {
    Write-Info "等待服务健康检查完成(最多 120 秒)..."

    $maxWait = 120
    $waited = 0
    $interval = 5

    while ($waited -lt $maxWait) {
        # 获取容器状态
        $containers = docker compose -f $ComposeFile ps --format "{{.Name}} {{.Status}}" 2>$null
        $total = ($containers | Measure-Object).Count
        $healthy = 0

        foreach ($line in $containers) {
            if ($line -match 'Up.*\(healthy\)' -or ($line -match 'Up' -and $line -notmatch 'health')) {
                $healthy++
            }
        }

        Write-Info "服务健康状态: $healthy/$total (已等待 ${waited}s)"

        if ($total -gt 0 -and $healthy -eq $total) {
            Write-Ok "所有服务已健康!"
            return
        }

        Start-Sleep -Seconds $interval
        $waited += $interval
    }

    Write-WarnMsg "部分服务未在 ${maxWait}s 内变为健康状态,请手动检查"
}

# ---------- 检查端点 ----------
function Test-Endpoints {
    Write-Info "检查端点可达性..."

    $endpoints = @(
        @{ Url = 'http://localhost/health'; Name = 'Nginx' },
        @{ Url = 'http://localhost/health/backend'; Name = 'Backend' }
    )

    foreach ($ep in $endpoints) {
        try {
            $response = Invoke-WebRequest -Uri $ep.Url -TimeoutSec 5 -UseBasicParsing -ErrorAction Stop
            Write-Ok "$($ep.Name) 端点可达: $($ep.Url) [HTTP $($response.StatusCode)]"
        } catch {
            Write-WarnMsg "$($ep.Name) 端点不可达: $($ep.Url) (可能仍在启动中)"
        }
    }
}

# ---------- 显示状态 ----------
function Show-Status {
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host "  服务状态 (模式: $Mode)" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Cyan
    docker compose -f $ComposeFile ps
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host ""
}

# ---------- 停止服务 ----------
function Stop-Services {
    Write-Info "停止所有服务..."
    docker compose -f $ComposeFile down
    Write-Ok "所有服务已停止"
}

# ---------- 显示日志 ----------
function Show-Logs {
    Write-Info "显示实时日志(Ctrl+C 退出)..."
    docker compose -f $ComposeFile logs -f
}

# ===========================================================================
# 主流程
# ===========================================================================
switch ($Action) {
    'up' {
        Test-Prerequisites
        Test-EnvFile
        Start-Services
        Wait-ForHealth
        Test-Endpoints
        Show-Status
        Write-Host ""
        Write-Ok "🎉 部署完成!"
        Write-Host ""
        Write-Info "访问地址:"
        if ($Mode -eq 'local') {
            Write-Host "  前台:  http://localhost" -ForegroundColor White
            Write-Host "  后台:  http://localhost/admin" -ForegroundColor White
            Write-Host "  登录:  admin / (见 .env.local 中 ADMIN_PASSWORD)" -ForegroundColor White
        } else {
            Write-Host "  前台:  https://your-domain.com" -ForegroundColor White
            Write-Host "  后台:  https://your-domain.com/admin" -ForegroundColor White
        }
        Write-Host ""
        Write-Info "查看日志: .\scripts\deploy.ps1 -Action logs"
        Write-Info "停止服务: .\scripts\deploy.ps1 -Action down"
    }
    'down' { Stop-Services }
    'status' { Show-Status }
    'logs' { Show-Logs }
}
