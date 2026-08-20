"""
数据库连接模块 — Anime Blog
提供主库(写)和从库(读)两个异步引擎,实现读写分离
支持 MySQL(生产) 和 SQLite(开发模式) 两种后端
"""
from sqlalchemy import event  # SQLAlchemy 事件监听，用于监听数据库连接事件
from sqlalchemy.ext.asyncio import (  # 异步 ORM 扩展
    AsyncSession,  # 异步会话类
    async_sessionmaker,  # 异步会话工厂
    create_async_engine,  # 创建异步引擎
)
from sqlalchemy.orm import DeclarativeBase  # ORM 模型声明基类
from sqlalchemy.pool import StaticPool  # 静态连接池（SQLite 单文件数据库需要）

from app.config import settings  # 全局配置单例


# ---------- ORM 基类 ----------
class Base(DeclarativeBase):
    """所有 ORM 模型的基类"""
    pass


# ---------- 判断是否为 SQLite ----------
IS_SQLITE = settings.mysql_url.startswith("sqlite")  # 根据数据库 URL 判断是否使用 SQLite


# ---------- 创建引擎的工厂函数 ----------
def _create_engine(url: str):
    """根据数据库类型创建异步引擎"""
    if url.startswith("sqlite"):
        # SQLite: 使用 StaticPool 共享连接(单文件库需要),启用外键和 WAL 模式
        engine = create_async_engine(
            url,  # SQLite 数据库连接 URL
            echo=settings.APP_DEBUG,  # 调试模式下输出 SQL 语句
            poolclass=StaticPool,  # 使用静态连接池（SQLite 单文件库需要）
            connect_args={
                "check_same_thread": False,  # 允许跨线程使用 SQLite 连接
                "timeout": 30,  # 连接超时 30 秒
            },
        )
        # 启用 SQLite 外键约束(默认关闭)和 WAL 模式
        @event.listens_for(engine.sync_engine, "connect")
        def _enable_sqlite_pragmas(dbapi_conn, connection_record):
            cursor = dbapi_conn.cursor()  # 获取数据库游标
            cursor.execute("PRAGMA foreign_keys=ON")  # 启用外键约束
            cursor.execute("PRAGMA journal_mode=WAL")  # 启用 WAL 模式支持并发读写
            cursor.close()  # 关闭游标
        return engine
    else:
        # MySQL: 标准连接池配置
        return create_async_engine(
            url,  # MySQL 数据库连接 URL
            echo=settings.APP_DEBUG,  # 调试模式下输出 SQL 语句
            pool_size=10,  # 连接池大小（持久连接数）
            max_overflow=20,  # 连接池溢出（临时额外连接数）
            pool_recycle=3600,  # 连接回收时间（秒），防止 MySQL 断开空闲连接
            pool_pre_ping=True,  # 获取连接前先检测存活
            charset="utf8mb4",  # 字符集
        )


# ---------- 主库引擎(写操作) ----------
master_engine = _create_engine(settings.mysql_url)  # 创建主库异步引擎

# 主库会话工厂 —— 用于创建主库会话（写操作）
MasterSessionLocal = async_sessionmaker(
    bind=master_engine,  # 绑定主库引擎
    class_=AsyncSession,  # 使用异步会话类
    expire_on_commit=False,  # 提交后不自动刷新对象属性
    autoflush=False,  # 不自动 flush（需显式调用）
)


# ---------- 从库引擎(读操作) ----------
# 若未配置从库或使用 SQLite,则与主库共用引擎
if settings.MYSQL_SLAVE_HOST and not IS_SQLITE:  # 存在从库地址且不是 SQLite
    slave_engine = _create_engine(settings.mysql_slave_url)  # 创建从库引擎
else:
    slave_engine = master_engine  # 无从库,读走主库

# 从库会话工厂 —— 用于创建从库会话（读操作）
SlaveSessionLocal = async_sessionmaker(
    bind=slave_engine,  # 绑定从库引擎
    class_=AsyncSession,  # 使用异步会话类
    expire_on_commit=False,  # 提交后不自动刷新对象属性
    autoflush=False,  # 不自动 flush（需显式调用）
)


# ---------- 依赖注入函数 ----------
async def get_db():
    """
    获取从库会话(默认读操作)
    用法: db: AsyncSession = Depends(get_db)
    """
    async with SlaveSessionLocal() as session:  # 从从库会话工厂获取会话
        try:
            yield session  # 将会话交给 FastAPI 使用
        except Exception:
            await session.rollback()  # 异常时回滚
            raise  # 重新抛出异常
        finally:
            await session.close()  # 最终关闭会话


async def get_master_db():
    """
    获取主库会话(写操作)
    用法: db: AsyncSession = Depends(get_master_db)
    """
    async with MasterSessionLocal() as session:  # 从主库会话工厂获取会话
        try:
            yield session  # 将会话交给 FastAPI 使用
        except Exception:
            await session.rollback()  # 异常时回滚
            raise  # 重新抛出异常
        finally:
            await session.close()  # 最终关闭会话
