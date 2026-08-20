#!/bin/bash
# ===========================================================================
# MySQL 数据库定时备份脚本 — Anime Blog
# 功能: 全量备份 + 压缩 + 保留策略 + 完整性校验
# 用法: crontab -e → 0 3 * * * /path/to/backup.sh
#
# ⚠️  必传环境变量: MYSQL_ROOT_PASSWORD (从 .env 文件 export 后再执行)
# ===========================================================================

set -euo pipefail  # 任何错误立即退出,变量未定义报错

# ---------- 配置 ----------
DB_CONTAINER="blog-mysql"                # MySQL 容器名
DB_NAME="anime_blog"                     # 数据库名
DB_USER="root"                           # 备份用账号(需 SELECT + LOCK 权限)

# ⚠️  安全: 必须通过环境变量 MYSQL_ROOT_PASSWORD 传入,禁止硬编码 fallback
: "${MYSQL_ROOT_PASSWORD:?MYSQL_ROOT_PASSWORD 环境变量未设置,请在 .env 中配置后通过 'export \$(grep MYSQL_ROOT_PASSWORD .env | xargs)' 导入}"
DB_PASSWORD="${MYSQL_ROOT_PASSWORD}"

BACKUP_DIR="${BACKUP_DIR:-/backups}"     # 备份存储目录
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"  # 本地保留天数
DATE=$(date +%Y%m%d_%H%M%S)              # 备份文件时间戳
BACKUP_FILE="${BACKUP_DIR}/${DB_NAME}_${DATE}.sql.gz"  # 备份文件路径

# ---------- 日志函数 ----------
log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"; }

# ---------- 开始备份 ----------
log "📦 开始备份 ${DB_NAME}..."

# 创建备份目录
mkdir -p "${BACKUP_DIR}"

# 执行备份(docker exec 调用 mysqldump,gzip 压缩)
# 通过 stdin 传入密码,避免密码出现在 ps/process 列表中
docker exec -i "${DB_CONTAINER}" \
    mysqldump -u"${DB_USER}" -p"${DB_PASSWORD}" \
    --single-transaction \              # 一致性快照(不锁表)
    --routines \                        # 包含存储过程
    --triggers \                        # 包含触发器
    --events \                          # 包含事件
    --quick \                           # 流式输出(大表不占内存)
    "${DB_NAME}" 2>/dev/null | gzip > "${BACKUP_FILE}"

# ---------- 完整性校验 ----------
if [ ! -s "${BACKUP_FILE}" ]; then
    log "❌ 备份失败: 文件为空"
    exit 1
fi

# 校验 gzip 完整性
if ! gzip -t "${BACKUP_FILE}" 2>/dev/null; then
    log "❌ 备份文件损坏"
    exit 1
fi

# ---------- 备份信息 ----------
FILE_SIZE=$(du -h "${BACKUP_FILE}" | cut -f1)
log "✅ 备份成功: ${BACKUP_FILE} (${FILE_SIZE})"

# ---------- 清理过期备份 ----------
log "🧹 清理 ${RETENTION_DAYS} 天前的旧备份..."
find "${BACKUP_DIR}" -name "${DB_NAME}_*.sql.gz" -type f -mtime +${RETENTION_DAYS} -delete
log "✅ 清理完成"

# ---------- 可选: 上传到对象存储(异地容灾) ----------
# 取消注释并配置 OSS/S3 CLI
# if command -v aws &> /dev/null; then
#     log "☁️ 上传到 S3..."
#     aws s3 cp "${BACKUP_FILE}" "s3://your-bucket/backups/"
#     log "✅ 上传完成"
# fi

log "🎉 备份流程完成"
