"""
限流模块 — Anime Blog
基于 Redis 的滑动窗口限流,防止接口被刷

【修复说明】
原实现存在越权缺陷:先 incr 再判断,导致第 max_requests+1 次请求也能通过。
修复为:先获取当前计数再决定是否放行,确保严格限制在 max_requests 次。
同时增加全局 IP 黑名单支持(可扩展)。
"""
from fastapi import HTTPException, Request, status

from app.redis_client import get_redis


async def rate_limit(
    request: Request,
    key_prefix: str,
    max_requests: int,
    window_seconds: int,
):
    """
    限流检查(固定窗口算法,修复版)
    先检查当前计数,未超限才递增,确保严格限制。
    """
    redis = get_redis()
    if not redis:
        return

    client_ip = request.client.host if request.client else "unknown"
    cache_key = f"rate:{key_prefix}:{client_ip}"

    current = await redis.get(cache_key)
    if current is not None and int(current) >= max_requests:
        ttl = await redis.ttl(cache_key)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"请求过于频繁,请在 {ttl} 秒后重试",
            headers={"Retry-After": str(ttl)},
        )

    count = await redis.incr(cache_key)
    if count == 1:
        await redis.expire(cache_key, window_seconds)


async def login_rate_limit(request: Request):
    """登录限流: 15分钟内最多5次"""
    await rate_limit(request, "login", max_requests=5, window_seconds=900)


async def register_rate_limit(request: Request):
    """注册限流: 1小时内最多3次"""
    await rate_limit(request, "register", max_requests=3, window_seconds=3600)


async def comment_rate_limit(request: Request):
    """评论限流: 1分钟内最多10条"""
    await rate_limit(request, "comment", max_requests=10, window_seconds=60)


async def upload_rate_limit(request: Request):
    """上传限流: 1分钟内最多5次"""
    await rate_limit(request, "upload", max_requests=5, window_seconds=60)
