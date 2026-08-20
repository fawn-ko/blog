#!/bin/bash
# ===========================================================================
# MySQL 数据库恢复脚本 — Anime Blog
# 功能: 从备份文件恢复数据库
# 用法: ./restore.sh /backups/anime_blog_20260805_030000.sql.gz
#
# ⚠️  必传环境变量: MYSQL_ROOT_PASSWORD (从 .env 文件 export 后再执行)
# ===========================================================================

set -euo pipefail

# ---------- 配置 ----------
DB_CONTAINER="blog-mysql"
DB_NAME="anime_blog"
DB_USER="root"

# ⚠️  安全: 必须通过环境变量 MYSQL_ROOT_PASSWORD 传入,禁止硬编码 fallback
: "${MYSQL_ROOT_PASSWORD:?MYSQL_ROOT_PASSWORD 环境变量未设置,请在 .env 中配置后通过 'export \$(grep MYSQL_ROOT_PASSWORD .env | xargs)' 导入}"
DB_PASSWORD="${MYSQL_ROOT_PASSWORD}"

# ---------- 参数校验 ----------
if [ $# -lt 1 ]; then
    echo "用法: $0 <备份文件路径>"
    echo "示例: $0 /backups/anime_blog_20260805_030000.sql.gz"
    exit 1
fi

BACKUP_FILE="$1"

if [ ! -f "${BACKUP_FILE}" ]; then
    echo "❌ 备份文件不存在: ${BACKUP_FILE}"
    exit 1
fi

# ---------- 确认提示 ----------
echo "⚠️  警告: 此操作将覆盖数据库 ${DB_NAME} 的所有数据!"
echo "📋 备份文件: ${BACKUP_FILE}"
read -p "确认恢复? (输入 yes 继续): " confirm

if [ "${confirm}" != "yes" ]; then
    echo "已取消"
    exit 0
fi

# ---------- 开始恢复 ----------
echo "🔄 开始恢复..."

# 解压并导入
gunzip -c "${BACKUP_FILE}" | docker exec -i "${DB_CONTAINER}" \
    mysql -u"${DB_USER}" -p"${DB_PASSWORD}" "${DB_NAME}"

echo "✅ 恢复完成: ${DB_NAME}"
echo "💡 建议重启后端服务以刷新缓存: docker compose restart backend"
