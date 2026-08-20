"""
AI 安全守卫中间件 — 统一安全防护组件
======================================
动态读取数据库安全配置,自动启用以下防护:
1. SQL 注入检测与拦截
2. XSS 特征过滤
3. 安全响应头强化
4. 多级限流保护
5. 错误信息脱敏
6. 认证加固(登录锁定等)

工作原理:
- 中间件在应用启动时加载,但所有防护功能通过读取 site_settings 表动态控制
- 当安全中心启用某项防护时,此中间件立即生效,无需重启服务
- AI 自动修复只需更新数据库配置,即可激活真实防护
- 使用内存缓存存储安全配置,通过 invalidate_settings_cache() 强制刷新
"""
import re
import html
import time
import asyncio
from typing import Optional
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse
from starlette.status import HTTP_429_TOO_MANY_REQUESTS, HTTP_400_BAD_REQUEST

from app.config import settings

_sql_patterns = [
    re.compile(r"(?i)(\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXEC|EXECUTE)\b.*\b(FROM|INTO|SET|WHERE|TABLE|DATABASE)\b)"),
    re.compile(r"(?i)(--|#|/\*|\*/|;--|;\s*$)"),
    re.compile(r"(?i)(\bOR\b\s+\d+\s*=\s*\d+|\bAND\b\s+\d+\s*=\s*\d+)"),
    re.compile(r"(?i)(\bUNION\b\s+\bSELECT\b)"),
    re.compile(r"(?i)(\bxp_cmdshell\b|\bxp_sprintf\b|\bxp_spi_xmlpreparedocument\b)"),
    re.compile(r"(?i)(\bsleep\s*\(|\bbenchmark\s*\(|\bwaitfor\s+delay\b)"),
    re.compile(r"(?i)(\bCHAR\s*\(\s*\d+\s*\)|\bCONVERT\s*\(|\bCAST\s*\()"),
    re.compile(r"(0x[0-9a-fA-F]+)"),
    re.compile(r"(?i)(\bSUBSTRING\b|\bSUBSTR\b|\bMID\b).*\bFROM\b"),
    re.compile(r"(?i)(\bINFORMATION_SCHEMA\b|\bSYSADMIN\b|\bSYSOBJECTS\b)"),
]

_xss_patterns = [
    re.compile(r"<script[^>]*>.*?</script>", re.DOTALL | re.IGNORECASE),
    re.compile(r"(?i)javascript\s*:"),
    re.compile(r"(?i)on(load|error|click|mouseover|focus|blur|submit|change|keypress|keydown|keyup)\s*="),
    re.compile(r"(?i)<\s*(iframe|object|embed|applet|form|input|textarea|select|button|link|img|video|audio)\s"),
    re.compile(r"(?i)<\s*svg[\s/>]|<\s*math[\s/>]|<\s*dialog[\s/>]"),
    re.compile(r"(?i)expression\s*\("),
    re.compile(r"(?i)url\s*\(\s*['\"]?javascript:"),
    re.compile(r"(?i)<\s*[^>]+[\s^>]*on\w+\s*="),
    re.compile(r"(?i)data\s*:\s*text/html"),
]

_rate_tracker: dict = {}
_login_attempts: dict = {}
_ip_blacklist: set = set()
_settings_cache: dict = {}


def invalidate_settings_cache():
    """强制刷新安全配置缓存(修复操作后调用,立即从数据库重新加载)"""
    global _settings_cache
    import asyncio
    try:
        loop = asyncio.get_event_loop()
        if loop.is_running():
            asyncio.ensure_future(_load_settings_from_db())
    except Exception:
        _settings_cache = {}


async def reload_settings_cache():
    """同步重新加载安全配置缓存(可等待)"""
    await _load_settings_from_db()


async def _load_settings_from_db():
    """从数据库加载安全配置"""
    global _settings_cache
    try:
        from app.database import MasterSessionLocal
        from app.models.site_setting import SiteSetting
        from sqlalchemy import select

        async with MasterSessionLocal() as session:
            result = await session.execute(
                select(SiteSetting.key, SiteSetting.value)
                .where(SiteSetting.key.like("security_%"))
            )
            _settings_cache = {row[0]: row[1] for row in result.fetchall()}
            await session.commit()
    except Exception as e:
        pass


async def start_security_settings_refresh():
    """初始化安全配置(应用启动时调用)"""
    await _load_settings_from_db()


class AISecurityGuardMiddleware(BaseHTTPMiddleware):
    """
    AI 安全守卫中间件 — 动态防护
    所有防护通过读取缓存的 site_settings 配置控制
    缓存由后台任务定期刷新,避免请求处理中访问数据库
    """

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        method = request.method
        client_ip = request.client.host if request.client else "unknown"

        settings_dict = _settings_cache

        sql_protected = settings_dict.get("security_sql_injection_protected", "false") == "true"
        xss_protected = settings_dict.get("security_xss_protected", "false") == "true"
        rate_enabled = settings_dict.get("security_rate_limit_enabled", "false") == "true"
        auth_protected = settings_dict.get("security_auth_protected", "false") == "true"
        headers_enhanced = settings_dict.get("security_headers_enhanced_mode", "false") == "true"
        error_sanitized = settings_dict.get("security_error_sanitization", "false") == "true"
        debug_disabled = settings_dict.get("security_app_debug", "true") == "false"

        if sql_protected and method in ("POST", "PUT", "PATCH", "DELETE"):
            body_str = ""
            try:
                body = await request.body()
                body_str = body.decode("utf-8", errors="ignore")
            except Exception:
                pass

            if body_str:
                for p in _sql_patterns:
                    if p.search(body_str):
                        return JSONResponse(
                            status_code=HTTP_400_BAD_REQUEST,
                            content={"detail": "请求包含可疑的 SQL 注入特征,已被安全系统拦截"}
                        )

            for key, value in request.query_params.items():
                for p in _sql_patterns:
                    if p.search(value):
                        return JSONResponse(
                            status_code=HTTP_400_BAD_REQUEST,
                            content={"detail": "请求参数包含可疑的 SQL 注入特征,已被安全系统拦截"}
                        )

        if xss_protected and method in ("POST", "PUT", "PATCH"):
            body_str = ""
            try:
                body = await request.body()
                body_str = body.decode("utf-8", errors="ignore")
            except Exception:
                pass

            if body_str:
                for p in _xss_patterns:
                    if p.search(body_str):
                        return JSONResponse(
                            status_code=HTTP_400_BAD_REQUEST,
                            content={"detail": "请求包含可疑的 XSS 特征,已被安全系统拦截"}
                        )

        if rate_enabled:
            rate_map = {
                "/api/auth/login": (settings_dict.get("security_rate_limit_login_max", "5"),
                                    settings_dict.get("security_rate_limit_login_window", "900")),
                "/api/auth/register": (settings_dict.get("security_rate_limit_register_max", "3"),
                                       settings_dict.get("security_rate_limit_register_window", "3600")),
                "/api/comments": (settings_dict.get("security_rate_limit_comment_max", "10"),
                                  settings_dict.get("security_rate_limit_comment_window", "60")),
                "/api/upload": (settings_dict.get("security_rate_limit_upload_max", "5"),
                                 settings_dict.get("security_rate_limit_upload_window", "60")),
            }

            if path in rate_map:
                max_req, window = rate_map[path]
                max_req = int(max_req)
                window = int(window)
                key = f"{client_ip}:{path}"
                now = time.time()
                if key not in _rate_tracker:
                    _rate_tracker[key] = []
                _rate_tracker[key] = [t for t in _rate_tracker[key] if now - t < window]
                if len(_rate_tracker[key]) >= max_req:
                    return JSONResponse(
                        status_code=HTTP_429_TOO_MANY_REQUESTS,
                        content={"detail": "请求过于频繁,请稍后重试"}
                    )
                _rate_tracker[key].append(now)
            else:
                max_req = int(settings_dict.get("security_rate_limit_general_max", "100"))
                window = int(settings_dict.get("security_rate_limit_general_window", "60"))
                key = f"{client_ip}:general"
                now = time.time()
                if key not in _rate_tracker:
                    _rate_tracker[key] = []
                _rate_tracker[key] = [t for t in _rate_tracker[key] if now - t < window]
                if len(_rate_tracker[key]) >= max_req:
                    return JSONResponse(
                        status_code=HTTP_429_TOO_MANY_REQUESTS,
                        content={"detail": "请求过于频繁,请稍后重试"}
                    )
                _rate_tracker[key].append(now)

        if auth_protected and path == "/api/auth/login" and method == "POST":
            now = time.time()
            max_attempts = int(settings_dict.get("security_login_max_attempts", "5"))
            lockout_minutes = int(settings_dict.get("security_login_lockout_minutes", "30"))

            if client_ip in _ip_blacklist:
                return JSONResponse(
                    status_code=HTTP_429_TOO_MANY_REQUESTS,
                    content={"detail": "IP 已被临时封禁,请稍后再试"}
                )

            attempts = _login_attempts.get(client_ip, {"count": 0, "reset_time": now})
            if now > attempts.get("reset_time", 0):
                attempts = {"count": 0, "reset_time": now}

            attempts["count"] += 1
            if attempts["count"] >= max_attempts:
                _ip_blacklist.add(client_ip)
                attempts["count"] = 0
                attempts["reset_time"] = now + (lockout_minutes * 60)

            _login_attempts[client_ip] = attempts

        try:
            response = await call_next(request)
        except Exception as e:
            if error_sanitized or debug_disabled:
                return JSONResponse(
                    status_code=500,
                    content={"detail": "服务器内部错误,请稍后重试或联系管理员"}
                )
            raise

        if headers_enhanced:
            enhanced_headers = {
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "DENY",
                "X-XSS-Protection": "1; mode=block",
                "Referrer-Policy": "strict-origin-when-cross-origin",
                "Permissions-Policy": "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
                # 【安全加固】CSP 与 security_headers.py 保持一致:禁止 unsafe-inline/eval,外链仅允许 https
                "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
                "X-Permitted-Cross-Domain-Policies": "none",
                "X-Robots-Tag": "noindex, nofollow",
                "Cache-Control": "no-store, no-cache, must-revalidate",
            }
            for header, value in enhanced_headers.items():
                response.headers[header] = value

        return response