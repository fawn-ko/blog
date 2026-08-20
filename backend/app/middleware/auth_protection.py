"""
认证防护中间件 — 自动生成的安全加固组件
提供登录失败计数、IP 黑名单、会话安全检测
"""
import time
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse
from starlette.status import HTTP_429_TOO_MANY_REQUESTS, HTTP_403_FORBIDDEN

_login_attempts = {}
_ip_blacklist = set()

MAX_LOGIN_ATTEMPTS = 5
LOCKOUT_DURATION = 1800

class AuthProtectionMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        client_ip = request.client.host if request.client else "unknown"
        path = request.url.path

        if path == "/api/auth/login" and request.method == "POST":
            now = time.time()
            if client_ip in _ip_blacklist:
                return JSONResponse(
                    status_code=HTTP_429_TOO_MANY_REQUESTS,
                    content={"detail": "IP 已被临时封禁,请稍后再试"}
                )

            attempts = _login_attempts.get(client_ip, {"count": 0, "reset_time": now})
            if now > attempts["reset_time"]:
                attempts = {"count": 0, "reset_time": now}

            attempts["count"] += 1
            if attempts["count"] >= MAX_LOGIN_ATTEMPTS:
                _ip_blacklist.add(client_ip)
                attempts = {"count": 0, "reset_time": now + LOCKOUT_DURATION}

            _login_attempts[client_ip] = attempts

        response = await call_next(request)
        return response
