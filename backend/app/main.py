"""
FastAPI 应用入口 — Anime Blog
注册中间件、路由、生命周期事件、全局异常处理

依赖关系:
  - 本文件导入的关键模块:
    * app.config(settings) —— 全局配置单例
    * app.redis_client(init_redis/close_redis/get_redis) —— Redis 生命周期与获取
    * app.api(auth/posts/comments/categories/tags/upload/admin/plugins) —— 全部业务路由
    * app.middleware.audit(AuditLogMiddleware) —— 审计日志中间件
    * app.services.views_sync(start_views_sync) —— 浏览量回写定时任务
    * app.services.plugin_manager(auto_register_plugins_on_startup) —— 插件自动注册
    * app.database(Base, master_engine) —— 延迟导入用于开发模式自动建表
  - 被调用方: 由 uvicorn/gunicorn 启动命令加载,作为整个后端 ASGI 应用的根入口

架构作用:
  作为 FastAPI 应用的根节点,负责组装所有中间件(CORS 跨域 / Gzip 压缩 / 审计日志)、
  挂载静态文件目录(/uploads)与全部业务路由(/api 前缀),并通过 lifespan 上下文管理器
  统一管理 Redis 连接初始化、数据库自动建表、插件磁盘扫描注册、浏览量同步定时任务等
  关键生命周期资源,同时提供健康检查端点与全局异常兜底处理。
"""
import asyncio  # 异步 IO 库，用于创建定时任务
import uuid  # UUID 生成(用于 trace_id 关联日志)
from contextlib import asynccontextmanager  # 异步上下文管理器装饰器

from fastapi import FastAPI, Request  # FastAPI 核心框架与请求对象
from fastapi.middleware.cors import CORSMiddleware  # CORS 跨域中间件
from fastapi.middleware.gzip import GZipMiddleware  # Gzip 压缩中间件
from fastapi.responses import JSONResponse  # JSON 响应类
from fastapi.staticfiles import StaticFiles  # 静态文件服务
from loguru import logger  # 日志库

from app.config import settings  # 全局配置单例
from app.redis_client import init_redis, close_redis, get_redis  # Redis 初始化、关闭、获取函数
from app.api import auth, posts, comments, categories, tags, upload, admin, plugins, security, snapshot
from app.middleware.audit import AuditLogMiddleware  # 审计日志中间件
from app.middleware.security_headers import SecurityHeadersMiddleware  # 安全响应头中间件
from app.middleware.ai_security_guard import AISecurityGuardMiddleware  # AI 安全守卫中间件
from app.services.views_sync import start_views_sync  # 浏览量同步定时任务
from app.services.plugin_manager import auto_register_plugins_on_startup  # 插件自动注册
from sqlalchemy import text


async def _run_migrations():
    """执行增量迁移,添加新字段等"""
    from app.database import master_engine
    try:
        async with master_engine.begin() as conn:
            result = await conn.execute(text("PRAGMA table_info(snapshots)"))
            columns = [row[1] for row in result.fetchall()]
            if "expires_at" not in columns:
                await conn.execute(text(
                    "ALTER TABLE snapshots ADD COLUMN expires_at DATETIME"
                ))
                logger.info("✅ 迁移完成: snapshots 表新增 expires_at 字段")
    except Exception as e:
        logger.warning("⚠️ 增量迁移失败(忽略): {}", str(e))


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期: 启动时初始化资源,关闭时释放"""
    # ---------- 启动 ----------
    logger.info("🚀 {} 启动中...", settings.APP_NAME)  # 记录启动日志

    # 【安全加固:生产环境强校验】生产环境下禁止使用默认 JWT 密钥与默认管理员密码(防止中间人伪造 token 与弱口令爆破)
    is_production = settings.APP_ENV.casefold() in {"production", "prod"}  # 判定是否生产环境
    if is_production:  # 仅在生产环境强制校验(开发环境允许默认值)
        # (1) JWT 密钥校验: 必须修改 CHANGE_ME 默认值
        if settings.JWT_SECRET_KEY in {
            "CHANGE_ME", "change_me", "changeme", "default", "secret", "123456"
        } or len(settings.JWT_SECRET_KEY.strip()) < 16:
            raise RuntimeError(
                "[FATAL] 生产环境 JWT_SECRET_KEY 过弱或仍为默认值(CHANGE_ME)。"
                "请在 .env 中设置至少 32 位含数字/大小写字母/符号的高强度随机密钥,例如:\n"
                "JWT_SECRET_KEY=$(python -c 'import secrets;print(secrets.token_urlsafe(48))')"
            )
        # (2) 管理员初始密码校验: 必须修改 ChangeMe_2026 默认值
        if settings.ADMIN_PASSWORD in {
            "ChangeMe_2026", "changeme", "ChangeMe", "admin123", "password", "admin", "123456"
        } or len(settings.ADMIN_PASSWORD) < 10:
            raise RuntimeError(
                "[FATAL] 生产环境 ADMIN_PASSWORD 过弱或仍为默认值(ChangeMe_2026)。"
                "请在 .env 中设置至少 10 位包含大写字母+小写字母+数字+符号的强密码。"
            )
        # (3) MySQL 密码校验: 生产环境禁止空密码与弱默认值
        if settings.DATABASE_URL == "" and (
            not settings.MYSQL_PASSWORD or
            settings.MYSQL_PASSWORD in {"root", "admin", "password", "", "123456", "mysql"}
        ):
            raise RuntimeError(
                "[FATAL] 生产环境 MYSQL_PASSWORD 为空或过弱。请在 .env 中设置高强度 MySQL 密码。"
            )
        logger.info("🔐 生产环境安全密钥校验通过 (JWT/ADMIN/MySQL)")  # 记录校验通过日志
    else:
        logger.warning("⚠️  当前为非生产环境,跳过默认 JWT/ADMIN 强密钥校验(生产部署前务必修改!)")  # 开发模式告警

    # 初始化 Redis(或 fakeredis)
    await init_redis()  # 初始化 Redis 连接池
    logger.info("✅ Redis 连接成功" + ("(fakeredis)" if settings.USE_FAKE_REDIS else ""))  # 记录 Redis 连接状态

    # 开发模式: 自动创建数据库表(跳过 alembic 迁移)
    if settings.AUTO_CREATE_TABLES:  # 检查是否开启自动建表
        from app.database import Base, master_engine  # 延迟导入以避免循环依赖
        async with master_engine.begin() as conn:  # 获取主库连接
            await conn.run_sync(Base.metadata.create_all)  # 执行建表操作
        # 执行增量迁移(新增字段等)
        await _run_migrations()
        logger.info("✅ 数据库表已自动创建(开发模式)")  # 记录建表日志

    # 自动注册磁盘插件(扫描 plugins/ 目录,新插件入库,版本变化则升级)
    try:
        await auto_register_plugins_on_startup()  # 扫描并注册插件
    except Exception as e:
        logger.warning("⚠️ 插件自动注册失败(忽略继续启动): {}", e)  # 注册失败仅警告，不阻塞启动

    # 启动安全配置后台刷新任务
    try:
        from app.middleware.ai_security_guard import start_security_settings_refresh, _load_settings_from_db
        await _load_settings_from_db()
        await start_security_settings_refresh()
        logger.info("✅ 安全配置缓存已加载")
    except Exception as e:
        logger.warning("⚠️ 安全配置加载失败: {}", e)

    # 启动浏览量回写定时任务
    task = asyncio.create_task(start_views_sync())  # 创建后台定时任务

    logger.info("🎉 启动完成,监听端口 8000")  # 记录启动完成

    yield  # 应用运行期间（保持上下文）

    # ---------- 关闭 ----------
    task.cancel()          # 取消浏览量同步定时任务
    await close_redis()    # 关闭 Redis 连接
    logger.info("👋 应用已关闭")  # 记录关闭日志


# ---------- 创建 FastAPI 应用 ----------
app = FastAPI(
    title=settings.APP_NAME,  # 应用标题
    description="二次元风格开源博客系统 API",  # 应用描述
    version="1.0.0",  # 版本号
    docs_url="/api/docs",          # Swagger UI 文档地址
    redoc_url="/api/redoc",        # ReDoc 文档地址
    openapi_url="/api/openapi.json",  # OpenAPI Schema 地址
    lifespan=lifespan,  # 生命周期管理器
)

# ---------- 中间件 ----------

# AI 安全守卫(动态读取数据库配置,启用 SQL注入/XSS/限流/认证/安全头/错误脱敏 等防护)
app.add_middleware(AISecurityGuardMiddleware)

# 安全响应头(最外层,所有响应都带安全头)
app.add_middleware(SecurityHeadersMiddleware)

# CORS 跨域(允许前端域名访问 — 仅在生产环境限制,开发环境可放宽)
_is_prod = settings.APP_ENV.casefold() in {"production", "prod"}
if _is_prod:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
else:
    # 开发环境:放宽限制,便于调试
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS + ["http://localhost:*", "http://127.0.0.1:*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

# Gzip 压缩(超过 1000 字节的响应自动压缩)
app.add_middleware(GZipMiddleware, minimum_size=1000)

# 审计中间件(记录所有写操作到 audit_logs)
app.add_middleware(AuditLogMiddleware)


# ---------- 静态文件(上传的图片) ----------
import os  # 操作系统接口
# 上传目录(用户在管理后台/编辑器里上传的所有文件)
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)  # 确保上传目录存在
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")  # 挂载上传文件路由

# 项目自带的静态资源目录(光标/看板娘默认立绘等)放在后端,保证 dev/prod 都能被访问
# 注意:此 mount 必须在所有 include_router 之后追加,避免拦截 /api/* 请求
# __file__ = backend/app/main.py, dirname 一层 = backend/app, 两层 = backend, 即 backend/public
_BACKEND_PUBLIC_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public")  # backend/public 绝对路径
os.makedirs(_BACKEND_PUBLIC_DIR, exist_ok=True)  # 确保目录存在


# ---------- 注册路由 ----------
api_prefix = "/api"  # API 统一前缀
app.include_router(auth.router, prefix=api_prefix)  # 认证路由
app.include_router(posts.router, prefix=api_prefix)  # 文章路由
app.include_router(comments.router, prefix=api_prefix)  # 评论路由
app.include_router(categories.router, prefix=api_prefix)  # 分类路由
app.include_router(tags.router, prefix=api_prefix)  # 标签路由
app.include_router(upload.router, prefix=api_prefix)  # 文件上传路由
app.include_router(admin.router, prefix=api_prefix)
app.include_router(security.router, prefix=api_prefix)
app.include_router(snapshot.router, prefix=api_prefix)
app.include_router(plugins.admin_router, prefix=api_prefix)
app.include_router(plugins.public_router, prefix=api_prefix)


# ---------- 根路径静态资源(必须放在所有 include_router 之后,否则会拦截 /api/*) ----------
# 仅静态文件,不做 SPA 回退;提供项目自带的初音未来立绘等本地资源
app.mount("/", StaticFiles(directory=_BACKEND_PUBLIC_DIR, html=False), name="public")


# ---------- 健康检查 ----------
@app.get("/health", tags=["系统"])
async def health_check():
    """健康检查端点(供 Nginx/Docker 探针使用)"""
    redis = get_redis()  # 获取 Redis 客户端
    redis_ok = False  # Redis 健康状态
    if redis:  # Redis 客户端存在
        try:
            redis_ok = await redis.ping()  # 发送 PING 检测存活
        except Exception:
            redis_ok = False  # 异常时标记为不可用

    return {
        "status": "ok",  # 应用状态
        "app": settings.APP_NAME,  # 应用名称
        "env": settings.APP_ENV,  # 运行环境
        "redis": "ok" if redis_ok else "down",  # Redis 状态
    }


# ---------- 全局异常处理 ----------
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """捕获未处理的异常,返回统一的 500 响应
    【安全加固】生成 trace_id 关联服务端日志,便于定位问题
    【安全加固】生产环境不返回详细错误信息,避免泄露内部细节
    """
    trace_id = uuid.uuid4().hex[:16]  # 生成 16 位 trace_id(便于日志关联)
    logger.error(
        "未处理异常 [trace_id={}]: {} | 路径: {} | 方法: {}",
        trace_id, exc, request.url.path, request.method,
    )
    # 生产环境不返回详细异常信息(避免泄露路径/堆栈/版本)
    if settings.APP_DEBUG:
        # 开发环境: 返回 trace_id + 异常类型(便于调试)
        return JSONResponse(
            status_code=500,
            content={
                "detail": f"服务器内部错误: {type(exc).__name__}",
                "trace_id": trace_id,
            },
        )
    # 生产环境: 统一脱敏响应
    return JSONResponse(
        status_code=500,
        content={
            "detail": "服务器内部错误,请稍后重试",
            "trace_id": trace_id,  # 用户可凭 trace_id 反馈,管理员可据此查日志
        },
    )


# ---------- 根路径 ----------
@app.get("/", tags=["系统"])
async def root():
    """根路径欢迎信息"""
    return {
        "name": settings.APP_NAME,  # 应用名称
        "version": "1.0.0",  # 版本号
        "docs": "/api/docs",  # 文档链接
        "health": "/health",  # 健康检查链接
    }
