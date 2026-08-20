"""
Redis 客户端模块 — Anime Blog
提供异步 Redis 连接,用于缓存/会话/限流
支持真实 Redis(生产) 和 fakeredis(开发模式)

【迁移说明 2026-08-08】
  - retry_on_timeout(已弃用) → retry=Retry(ExponentialBackoff, 3)
  - close()(已弃用) → aclose()
"""
import redis.asyncio as redis  # Redis 异步客户端库
from redis.retry import Retry  # 重试策略
from redis.backoff import ExponentialBackoff  # 指数退避

from app.config import settings  # 全局配置单例


# 全局 Redis 连接池(应用启动时初始化,关闭时释放)
redis_client: redis.Redis = None  # 类型标注：redis.Redis，初始为 None


async def init_redis():
    """初始化 Redis 连接池(在 FastAPI lifespan 中调用)"""
    global redis_client  # 声明使用全局变量

    # ---------- 开发模式: 使用 fakeredis ----------
    if settings.USE_FAKE_REDIS:  # 判断是否使用 fake redis
        import fakeredis.aioredis  # 导入 fake redis 异步实现
        redis_client = fakeredis.aioredis.FakeRedis(
            decode_responses=True,  # 自动将响应解码为字符串
            server=fakeredis.FakeServer(),  # 独立的服务器实例(隔离数据)
        )
        # 测试连接
        await redis_client.ping()  # 发送 PING 命令验证连接
        return

    # ---------- 生产模式: 连接真实 Redis ----------
    redis_client = redis.Redis(
        host=settings.REDIS_HOST,  # Redis 服务器地址
        port=settings.REDIS_PORT,  # Redis 端口
        password=settings.REDIS_PASSWORD or None,  # 密码（空字符串转 None）
        db=settings.REDIS_DB,  # 数据库编号
        max_connections=20,  # 最大连接数
        decode_responses=True,  # 自动将响应解码为字符串
        socket_timeout=5,  # 读写超时（秒）
        socket_connect_timeout=5,  # 连接超时（秒）
        retry=Retry(ExponentialBackoff(), 3),  # 超时后指数退避重试 3 次(替代已弃用的 retry_on_timeout)
    )
    # 测试连接
    await redis_client.ping()  # 发送 PING 命令验证连接


async def close_redis():
    """关闭 Redis 连接(在 FastAPI lifespan 中调用)"""
    global redis_client  # 声明使用全局变量
    if redis_client:  # 检查客户端是否存在
        await redis_client.aclose()  # 关闭 Redis 连接(使用 aclose 替代已弃用的 close)
        redis_client = None  # 置空，防止误用


def get_redis() -> redis.Redis:
    """获取 Redis 客户端实例（依赖注入用）"""
    return redis_client  # 返回全局 Redis 客户端
