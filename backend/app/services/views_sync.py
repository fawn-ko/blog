"""
浏览量同步服务 — Anime Blog
将 Redis 中累计的浏览量定时回写到 MySQL,避免频繁写库
"""
import asyncio  # 异步 IO

from sqlalchemy import update, select  # SQL 更新与查询

from app.database import MasterSessionLocal  # 主库会话
from app.redis_client import get_redis  # Redis 客户端
from app.models.post import Post  # 文章数据模型
from loguru import logger  # 结构化日志


async def sync_views_to_db():
    """
    将 Redis 中的浏览量计数器回写到数据库
    - 扫描 post:views:* 键
    - 累加到 posts.views 字段
    - 清零 Redis 计数器
    """
    redis = get_redis()  # 获取 Redis 客户端
    if not redis:
        return  # Redis 不可用则跳过

    # 扫描所有浏览量计数器键
    async for key in redis.scan_iter(match="post:views:*", count=100):  # 迭代扫描匹配键
        try:
            # 提取文章ID(post:views:{id})
            post_id = int(key.split(":")[-1])  # 从键名解析文章 ID
            # 获取累计浏览量
            views = await redis.get(key)  # 获取当前浏览量
            if views and int(views) > 0:
                # 回写到数据库
                async with MasterSessionLocal() as session:  # 使用主库写入
                    await session.execute(
                        update(Post)  # 构造 UPDATE 语句
                        .where(Post.id == post_id)  # 按文章 ID 过滤
                        .values(views=Post.views + int(views))  # 累加浏览量
                    )
                    await session.commit()  # 提交事务
                # 清零计数器(用 set 而非 delete,避免丢失期间的增量)
                await redis.set(key, 0)  # 重置为 0
        except Exception as e:
            logger.error(f"浏览量回写失败 {key}: {e}")  # 记录错误


async def start_views_sync(interval: int = 600):
    """
    启动浏览量同步定时任务
    :param interval: 同步间隔(秒),默认 10 分钟
    """
    logger.info("📊 浏览量同步任务已启动,间隔 {} 秒", interval)  # 记录启动日志
    while True:  # 无限循环
        try:
            await asyncio.sleep(interval)  # 等待指定间隔
            await sync_views_to_db()  # 执行同步
            logger.debug("浏览量同步完成")  # 记录完成日志
        except asyncio.CancelledError:
            logger.info("浏览量同步任务已停止")  # 记录停止日志
            break  # 退出循环
        except Exception as e:
            logger.error(f"浏览量同步异常: {e}")  # 记录异常日志