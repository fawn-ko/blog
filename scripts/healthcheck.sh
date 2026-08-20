#!/bin/bash
# ===========================================================================
# 健康检查脚本 — Anime Blog
# 检查所有服务状态,异常时发出告警
# 用法: crontab → */5 * * * * /path/to/healthcheck.sh
# ===========================================================================

# ---------- 配置 ----------
API_URL="http://localhost/api"           # 通过 Nginx 访问
# API_URL="http://localhost:8000"        # 直连后端(调试用)
WEBHOOK_URL=""                           # 告警 Webhook(钉钉/企业微信)
ALERT_EMAIL=""                           # 告警邮箱

# ---------- 日志 ----------
log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"; }

# ---------- 告警发送 ----------
send_alert() {
    local msg="$1"
    log "🚨 告警: ${msg}"
    # Webhook 告警
    if [ -n "${WEBHOOK_URL}" ]; then
        curl -s -X POST "${WEBHOOK_URL}" \
            -H "Content-Type: application/json" \
            -d "{\"msg\": \"[Anime Blog] ${msg}\"}" > /dev/null
    fi
}

# ---------- 检查函数 ----------
check_http() {
    local url="$1"
    local name="$2"
    local code
    code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "${url}")
    if [ "${code}" = "200" ]; then
        log "✅ ${name}: 正常 (HTTP ${code})"
        return 0
    else
        send_alert "${name} 异常: HTTP ${code}"
        return 1
    fi
}

check_container() {
    local name="$1"
    if docker ps --format '{{.Names}}' | grep -q "^${name}$"; then
        log "✅ ${name}: 运行中"
        return 0
    else
        send_alert "容器 ${name} 已停止!"
        return 1
    fi
}

# ---------- 执行检查 ----------
log "🔍 开始健康检查..."

STATUS=0

# 检查容器状态
check_container "blog-nginx" || STATUS=1
check_container "blog-backend" || STATUS=1
check_container "blog-mysql" || STATUS=1
check_container "blog-redis" || STATUS=1

# 检查 HTTP 接口
check_http "${API_URL%api}/health" "Nginx" || STATUS=1
check_http "${API_URL}/mascot/dialogue" "后端API" || STATUS=1

# ---------- 汇总 ----------
if [ ${STATUS} -eq 0 ]; then
    log "🎉 所有服务正常"
else
    log "⚠️ 存在异常,请检查"
fi

exit ${STATUS}
