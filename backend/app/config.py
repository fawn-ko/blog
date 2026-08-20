"""
应用配置模块 — Anime Blog
使用 pydantic-settings 从环境变量加载配置,支持类型校验和默认值
"""
from typing import List  # 类型提示：列表类型
from pydantic_settings import BaseSettings, SettingsConfigDict  # pydantic-settings：配置管理基类与配置字典


class Settings(BaseSettings):
    """全局配置类,所有配置项从环境变量读取"""

    # ---------- 应用配置 ----------
    APP_NAME: str = "Anime Blog"              # 应用名称
    APP_ENV: str = "development"              # 运行环境
    APP_DEBUG: bool = True                    # 调试模式

    # ---------- MySQL 主库(写)配置 ----------
    MYSQL_HOST: str = "localhost"             # 主库地址
    MYSQL_PORT: int = 3306                    # 端口
    MYSQL_USER: str = "blog"                  # 用户名
    MYSQL_PASSWORD: str = ""                  # 密码
    MYSQL_DATABASE: str = "anime_blog"        # 数据库名

    # ---------- MySQL 从库(读)配置 ----------
    MYSQL_SLAVE_HOST: str = ""                # 从库地址(空则走主库)
    MYSQL_SLAVE_PORT: int = 3306              # 从库端口
    MYSQL_SLAVE_USER: str = ""                # 从库只读账号
    MYSQL_SLAVE_PASSWORD: str = ""            # 从库密码

    # ---------- Redis 配置 ----------
    REDIS_HOST: str = "localhost"             # Redis 服务器地址
    REDIS_PORT: int = 6379                    # Redis 端口
    REDIS_PASSWORD: str = ""                  # 密码(可空)
    REDIS_DB: int = 0                         # 数据库编号

    # ---------- JWT 认证配置 ----------
    JWT_SECRET_KEY: str = "CHANGE_ME"         # JWT 密钥(生产环境必须修改)
    JWT_ALGORITHM: str = "HS256"              # 签名算法
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30     # access_token 有效期(分钟)
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7        # refresh_token 有效期(天)

    # ---------- CORS 配置 ----------
    BACKEND_CORS_ORIGINS: List[str] = [       # 允许的前端源
        "http://localhost",
        "http://localhost:5173",
        "http://localhost:3000",
    ]

    # ---------- 文件上传配置 ----------
    UPLOAD_DIR: str = "/app/uploads"          # 上传目录
    MAX_UPLOAD_SIZE_MB: int = 10              # 最大上传大小(MB)

    # ---------- 管理员初始账号 ----------
    # ⚠️  安全: 默认值仅供开发环境使用。生产部署必须在 .env 中显式设置,
    #     main.py 的生产模式启动校验会强制拒绝 ChangeMe_2026 等弱默认值
    ADMIN_USERNAME: str = "admin"             # 管理员用户名
    ADMIN_PASSWORD: str = "ChangeMe_2026"     # 管理员初始密码(占位符,生产环境必须覆盖)
    ADMIN_EMAIL: str = "admin@example.com"    # 管理员邮箱(占位符)

    # ---------- 备份配置 ----------
    BACKUP_DIR: str = "backups"               # 备份目录
    BACKUP_RETENTION_DAYS: int = 7            # 备份保留天数

    # ---------- 快照配置 ----------
    SNAPSHOT_DIR: str = "snapshots"           # 快照存储目录
    MAX_SNAPSHOTS: int = 3                    # 最大快照数量(超出自动删除最旧)
    SNAPSHOT_RETENTION_DAYS: int = 7          # 快照保留天数(过期自动删除)

    # ---------- 开发模式配置 ----------
    DATABASE_URL: str = ""                    # 自定义数据库URL(设置后优先使用,如SQLite)
    USE_FAKE_REDIS: bool = False              # 使用 fakeredis 替代真实Redis(开发模式)
    AUTO_CREATE_TABLES: bool = False          # 启动时自动创建表(开发模式,跳过alembic)

    # ---------- AI 大模型配置(DeepSeek) ----------
    DEEPSEEK_API_KEY: str = ""                # DeepSeek API Key(留空则使用本地规则引擎)
    DEEPSEEK_API_BASE: str = "https://api.deepseek.com"  # DeepSeek API 地址
    DEEPSEEK_MODEL: str = "deepseek-chat"     # 使用的模型名称
    AI_AUDIT_ENABLED: bool = True             # 是否启用 AI 审计(无 Key 时自动回退规则引擎)
    AI_AUDIT_TIMEOUT: int = 30                # AI 调用超时(秒)

    # ---------- pydantic-settings 配置 ----------
    model_config = SettingsConfigDict(
        env_file=".env",                      # 从 .env 文件加载
        env_file_encoding="utf-8",             # .env 文件编码
        case_sensitive=True,                  # 环境变量大小写敏感
        extra="ignore",                       # 忽略未声明的环境变量
    )

    # ---------- 数据库连接 URL(主库) ----------
    @property
    def mysql_url(self) -> str:
        """主库异步连接 URL(写操作),若设置了 DATABASE_URL 则优先使用"""
        if self.DATABASE_URL:  # 若设置了自定义数据库 URL(如 SQLite)
            return self.DATABASE_URL            # 开发模式: SQLite 等
        return (
            f"mysql+aiomysql://{self.MYSQL_USER}:{self.MYSQL_PASSWORD}"
            f"@{self.MYSQL_HOST}:{self.MYSQL_PORT}/{self.MYSQL_DATABASE}"
            f"?charset=utf8mb4"  # 指定字符集为 utf8mb4
        )

    @property
    def mysql_slave_url(self) -> str:
        """从库异步连接 URL(读操作),未配置从库时回退到主库"""
        if self.DATABASE_URL:  # 若设置了自定义数据库 URL
            return self.DATABASE_URL            # 开发模式: 读写同一库
        if not self.MYSQL_SLAVE_HOST:  # 未配置从库地址
            return self.mysql_url  # 无从库,读走主库
        user = self.MYSQL_SLAVE_USER or self.MYSQL_USER  # 从库用户名，回退到主库用户名
        pwd = self.MYSQL_SLAVE_PASSWORD or self.MYSQL_PASSWORD  # 从库密码，回退到主库密码
        return (
            f"mysql+aiomysql://{user}:{pwd}"
            f"@{self.MYSQL_SLAVE_HOST}:{self.MYSQL_SLAVE_PORT}/{self.MYSQL_DATABASE}"
            f"?charset=utf8mb4"  # 指定字符集为 utf8mb4
        )

    @property
    def mysql_sync_url(self) -> str:
        """同步连接 URL(Alembic 迁移用)"""
        return (
            f"mysql+pymysql://{self.MYSQL_USER}:{self.MYSQL_PASSWORD}"
            f"@{self.MYSQL_HOST}:{self.MYSQL_PORT}/{self.MYSQL_DATABASE}"
            f"?charset=utf8mb4"  # 使用 pymysql 驱动（同步）
        )


# 全局配置单例 —— 整个应用共享同一个 Settings 实例
settings = Settings()
