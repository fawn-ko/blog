"""
Alembic 迁移环境配置 — Anime Blog
支持从应用配置读取数据库 URL,自动检测模型变更
"""
from logging.config import fileConfig

from sqlalchemy import engine_from_config, pool
from alembic import context

from app.config import settings
from app.database import Base
# 导入所有模型,确保 Alembic 能检测到表结构
from app.models import User, Post, Comment, Category, Tag, post_categories, post_tags

# Alembic 配置对象
config = context.config

# 从应用配置覆盖数据库 URL(同步驱动)
config.set_main_option("sqlalchemy.url", settings.mysql_sync_url)

# 日志配置
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# 目标元数据(Alembic 据此生成迁移脚本)
target_metadata = Base.metadata


def run_migrations_offline():
    """离线模式: 生成 SQL 脚本(不连接数据库)"""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,         # 比较列类型
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online():
    """在线模式: 直接连接数据库执行迁移"""
    connectable = engine_from_config(
        config.get_section(config.config_ini_section),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
            compare_server_default=True,
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
