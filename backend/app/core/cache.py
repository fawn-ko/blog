"""
Redis 缓存模块 — Anime Blog
提供缓存装饰器,自动序列化/反序列化 JSON 数据
"""
import json  # JSON 序列化/反序列化
from typing import Optional, Callable  # 类型提示：可选类型、可调用对象
from functools import wraps  # 函数装饰器工具

from app.redis_client import get_redis  # 获取 Redis 客户端


async def cache_get(key: str) -> Optional[str]:
    """从 Redis 获取缓存值"""
    redis = get_redis()  # 获取 Redis 客户端
    if not redis:
        return None  # Redis 不可用时返回 None
    data = await redis.get(key)  # 从 Redis 读取键
    if data:
        return json.loads(data)  # 反序列化 JSON 数据
    return None  # 键不存在返回 None


async def cache_set(key: str, value, ttl: int = 600) -> None:
    """写入 Redis 缓存(带 TTL 过期时间)"""
    redis = get_redis()  # 获取 Redis 客户端
    if not redis:
        return  # Redis 不可用时静默返回
    await redis.setex(key, ttl, json.dumps(value, default=str))  # 序列化并设置带过期时间的键值


async def cache_delete(key: str) -> None:
    """删除 Redis 缓存键"""
    redis = get_redis()  # 获取 Redis 客户端
    if not redis:
        return  # Redis 不可用时静默返回
    await redis.delete(key)  # 删除指定键


async def cache_delete_pattern(pattern: str) -> None:
    """按模式批量删除缓存键(如 posts:list*)"""
    redis = get_redis()  # 获取 Redis 客户端
    if not redis:
        return  # Redis 不可用时静默返回
    # 使用 scan 迭代删除(避免 keys 命令阻塞)
    async for key in redis.scan_iter(match=pattern, count=100):  # 分批扫描匹配的键
        await redis.delete(key)  # 逐个删除


def cached(key_builder: Callable, ttl: int = 600):
    """
    缓存装饰器: 自动缓存异步函数的返回值
    :param key_builder: 构建缓存键的函数,接收与被装饰函数相同的参数
    :param ttl: 缓存过期时间(秒)
    """
    def decorator(func):
        @wraps(func)  # 保留原函数的元信息（名称、文档等）
        async def wrapper(*args, **kwargs):
            cache_key = key_builder(*args, **kwargs)  # 使用 key_builder 构建缓存键
            # 先查缓存
            cached_val = await cache_get(cache_key)  # 尝试从缓存读取
            if cached_val is not None:
                return cached_val  # 缓存命中，直接返回
            # 未命中,执行函数
            result = await func(*args, **kwargs)  # 执行原函数获取结果
            # 写入缓存
            await cache_set(cache_key, result, ttl)  # 将结果写入缓存
            return result  # 返回结果
        return wrapper  # 返回包装后的函数
    return decorator  # 返回装饰器
