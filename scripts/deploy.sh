#!/bin/bash
# ===========================================================================
# Anime Blog 一键部署脚本 — Linux 生产环境
# 功能: 检查环境 → 启动服务 → 健康检查 → 报告状态
# 用法:
#   ./scripts/deploy.sh              # 生产环境部署
#   ./scripts/deploy.sh --local      # 本地验证部署(SQLite+fakeredis)
#   ./scripts/deploy.sh --down       # 停止所有服务
#   ./scripts/deploy.sh --status     # 查看服务状态
#   ./scripts/deploy.sh --logs       # 查看实时日志
# ===========================================================================
set -euo pipefail

# ---------- 颜色定义 ----------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# ---------- 项目根目录 ----------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

# ---------- 默认参数 ----------
MODE="prod"
ACTION="up"
COMPOSE_FILE="docker-compose.prod.yml"
ENV_FILE=".env"

# ---------- 解析参数 ----------
while [[ $# -gt 0 ]]; do
    case $1 in
        --local)
            MODE="local"
            COMPOSE_FILE="docker-compose.local.yml"
            ENV_FILE=".env.local"
            shift
            ;;
        --down)
            ACTION="down"
            shift
            ;;
        --status)
            ACTION="status"
            shift
            ;;
        --logs)
            ACTION="logs"
            shift
            ;;
        --help|-h)
            echo "用法: $0 [--local] [--down] [--status] [--logs]"
            echo "  (无参数)   生产环境部署 (docker-compose.prod.yml)"
            echo "  --local    本地验证部署 (docker-compose.local.yml)"
            echo "  --down     停止所有服务"
            echo "  --status   查看服务状态"
            echo "  --logs     查看实时日志"
            exit 0
            ;;
        *)
            echo "未知参数: $1"
            exit 1
            ;;
    esac
done

# ===========================================================================
# 函数定义
# ===========================================================================

print_info()    { echo -e "${BLUE}[INFO]${NC}  $1"; }
print_success() { echo -e "${GREEN}[OK]${NC}    $1"; }
print_warn()    { echo -e "${YELLOW}[WARN]${NC}  $1"; }
print_error()   { echo -e "${RED}[ERROR]${NC} $1"; }

# ---------- 检查前置依赖 ----------
check_prerequisites() {
    print_info "检查前置依赖..."

    # Docker
    if ! command -v docker &> /dev/null; then
        print_error "Docker 未安装! 请先安装 Docker: https://docs.docker.com/engine/install/"
        exit 1
    fi
    print_success "Docker $(docker --version | awk '{print $3}' | tr -d ',')"

    # Docker Compose
    if ! docker compose version &> /dev/null; then
        print_error "Docker Compose 未安装! 请安装 Docker Compose v2+"
        exit 1
    fi
    print_success "Docker Compose $(docker compose version --short)"

    # Docker 守护进程
    if ! docker info &> /dev/null; then
        print_error "Docker 守护进程未运行! 请执行: sudo systemctl start docker"
        exit 1
    fi
    print_success "Docker 守护进程运行中"
}

# ---------- 检查环境变量文件 ----------
check_env_file() {
    if [ ! -f "$ENV_FILE" ]; then
        print_warn "$ENV_FILE 不存在"
        if [ "$MODE" = "local" ]; then
            print_info "从模板创建 .env.local..."
            cp .env.local.example .env.local
            print_warn "请修改 .env.local 中的 JWT_SECRET_KEY 后重新运行"
            exit 0
        else
            print_info "从模板创建 .env..."
            cp .env.example .env
            print_warn "请修改 .env 中的密码和密钥后重新运行"
            exit 0
        fi
    fi
    print_success "环境变量文件: $ENV_FILE"

    # 检查是否修改了默认密码(生产环境)
    if [ "$MODE" = "prod" ]; then
        if grep -qE "ChangeMe|REPLACE_WITH_" "$ENV_FILE" 2>/dev/null; then
            print_error "$ENV_FILE 中仍包含占位符密码(ChangeMe 或 REPLACE_WITH_*)! 请替换为强密码后重新运行"
            exit 1
        fi
        print_success "密码检查通过(无占位符密码)"
    fi
}

# ---------- 启动服务 ----------
start_services() {
    print_info "启动服务 (模式: $MODE, 文件: $COMPOSE_FILE)..."

    if [ "$MODE" = "local" ]; then
        docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --build
    else
        docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --build
    fi

    print_success "所有服务已启动"
}

# ---------- 健康检查 ----------
wait_for_health() {
    print_info "等待服务健康检查完成(最多 120 秒)..."

    local max_wait=120
    local waited=0
    local interval=5

    while [ $waited -lt $max_wait ]; do
        # 获取所有服务状态
        local statuses
        statuses=$(docker compose -f "$COMPOSE_FILE" ps --format json 2>/dev/null | \
            python3 -c "
import sys, json
healthy = 0
total = 0
for line in sys.stdin:
    try:
        s = json.loads(line)
        total += 1
        health = s.get('Health', '')
        state = s.get('State', '')
        if state == 'running' and (health == 'healthy' or health == ''):
            healthy += 1
    except: pass
print(f'{healthy}/{total}')
" 2>/dev/null || echo "0/0")

        print_info "服务健康状态: $statuses (已等待 ${waited}s)"

        if [ "$statuses" != "0/0" ] && [ "${statuses#*/}" = "${statuses%/*}" ]; then
            print_success "所有服务已健康!"
            return 0
        fi

        sleep $interval
        waited=$((waited + interval))
    done

    print_warn "部分服务未在 ${max_wait}s 内变为健康状态,请手动检查"
}

# ---------- 检查端点可达性 ----------
check_endpoints() {
    print_info "检查端点可达性..."

    local endpoints=(
        "http://localhost/health|Nginx"
        "http://localhost/health/backend|Backend"
    )

    for ep in "${endpoints[@]}"; do
        local url="${ep%%|*}"
        local name="${ep##*|}"
        if curl -sf --max-time 5 "$url" &> /dev/null; then
            print_success "$name 端点可达: $url"
        else
            print_warn "$name 端点不可达: $url (可能仍在启动中)"
        fi
    done
}

# ---------- 显示服务状态 ----------
show_status() {
    echo ""
    echo "========================================"
    echo "  服务状态 (模式: $MODE)"
    echo "========================================"
    docker compose -f "$COMPOSE_FILE" ps
    echo "========================================"
    echo ""
}

# ---------- 停止服务 ----------
stop_services() {
    print_info "停止所有服务..."
    docker compose -f "$COMPOSE_FILE" down
    print_success "所有服务已停止"
}

# ---------- 显示日志 ----------
show_logs() {
    print_info "显示实时日志(Ctrl+C 退出)..."
    docker compose -f "$COMPOSE_FILE" logs -f
}

# ===========================================================================
# 主流程
# ===========================================================================
case $ACTION in
    up)
        check_prerequisites
        check_env_file
        start_services
        wait_for_health
        check_endpoints
        show_status
        echo ""
        print_success "🎉 部署完成!"
        echo ""
        print_info "访问地址:"
        if [ "$MODE" = "local" ]; then
            echo "  前台:  http://localhost"
            echo "  后台:  http://localhost/admin"
            echo "  登录:  admin / (见 .env.local 中 ADMIN_PASSWORD)"
        else
            echo "  前台:  https://your-domain.com"
            echo "  后台:  https://your-domain.com/admin"
        fi
        echo ""
        print_info "查看日志: $0 --logs"
        print_info "停止服务: $0 --down"
        ;;
    down)
        stop_services
        ;;
    status)
        show_status
        ;;
    logs)
        show_logs
        ;;
esac
