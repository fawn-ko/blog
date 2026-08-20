# ===========================================================================
# Makefile — Anime Blog 常用命令快捷方式
# 使用: make <target>
# ===========================================================================

.PHONY: help dev build up down logs ps init-db init-admin backup restore health deploy

# 默认: 显示帮助
help:
	@echo "🌸 Anime Blog — 常用命令"
	@echo ""
	@echo "开发环境:"
	@echo "  make dev        启动开发环境(热重载)"
	@echo "  make up         启动所有服务(后台)"
	@echo "  make down       停止所有服务"
	@echo "  make logs       查看日志"
	@echo "  make ps         查看容器状态"
	@echo ""
	@echo "数据库:"
	@echo "  make init-db    执行数据库迁移"
	@echo "  make init-admin 创建管理员账号"
	@echo "  make backup     备份数据库"
	@echo "  make restore    恢复数据库(需 FILE=xxx)"
	@echo ""
	@echo "部署:"
	@echo "  make build      构建镜像"
	@echo "  make deploy     部署生产环境"
	@echo "  make health     健康检查"

# ---------- 开发环境 ----------
dev:
	docker compose up

up:
	docker compose up -d

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

ps:
	docker compose ps

# ---------- 数据库 ----------
init-db:
	docker compose exec backend python -m alembic upgrade head

init-admin:
	docker compose exec backend python -m app.services.init_admin

backup:
	bash scripts/backup.sh

restore:
	@if [ -z "$(FILE)" ]; then echo "用法: make restore FILE=/backups/xxx.sql.gz"; exit 1; fi
	bash scripts/restore.sh $(FILE)

# ---------- 构建/部署 ----------
build:
	docker compose build

deploy:
	bash scripts/deploy.sh prod

health:
	bash scripts/healthcheck.sh
