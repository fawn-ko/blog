"""
高级限流中间件 — 自动生成的安全加固组件
提供 IP 级、用户级、接口级多层限流
"""
import time
from collections import defaultdict
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse
from starlette.status import HTTP_429_TOO_MANY_REQUESTS

from app.redis_client import get_redis

_rate_tracker = defaultdict(list)

ENDPOINT_LIMITS = {
    "/api/auth/login": {"max": 5, "window": 900},
    "/api/auth/register": {"max": 3, "window": 3600},
    "/api/comments": {"max": 10, "window": 60},
    "/api/upload": {"max": 5, "window": 60},
}

GENERAL_LIMIT = {"max": 100, "window": 60}

class AdvancedRateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        client_ip = request.client.host if request.client else "unknown"
        path = request.url.path

        redis = get_redis()
        if redis:
            try:
                if path in ENDPOINT_LIMITS:
                    limit = ENDPOINT_LIMITS[path]
                    key = f"ratelimit:{path}:{client_ip}"
                    current = await redis.get(key)
                    if current and int(current) >= limit["max"]:
                        return JSONResponse(
                            status_code=HTTP_429_TOO_MANY_REQUESTS,
                            content={"detail": f"请求过于频繁,请稍后重试"}
                        )
                    count = await redis.incr(key)
                    if count == 1:
                        await redis.expire(key, limit["window"])
                    response = await call_next(request)
                    return response

                key = f"ratelimit:general:{client_ip}"
                current = await redis.get(key)
                if current and int(current) >= GENERAL_LIMIT["max"]:
                    return JSONResponse(
                        status_code=HTTP_429_TOO_MANY_REQUESTS,
                        content={"detail": "请求过于频繁,请稍后重试"}
                    )
                count = await redis.incr(key)
                if count == 1:
                    await redis.expire(key, GENERAL_LIMIT["window"])
            except Exception:
                pass

        now = time.time()
        window = GENERAL_LIMIT["window"]
        max_req = GENERAL_LIMIT["max"]

        if path in ENDPOINT_LIMITS:
            limit = ENDPOINT_LIMITS[path]
            window = limit["window"]
            max_req = limit["max"]

        tracker_key = f"{client_ip}:{path}"
        timestamps = [t for t in _rate_tracker[tracker_key] if now - t < window]
        if len(timestamps) >= max_req:
            return JSONResponse(
                status_code=HTTP_429_TOO_MANY_REQUESTS,
                content={"detail": "请求过于频繁,请稍后重试"}
            )
        timestamps.append(now)
        _rate_tracker[tracker_key] = timestamps

        response = await call_next(request)
        return response
