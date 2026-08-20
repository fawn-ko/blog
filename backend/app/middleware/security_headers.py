"""
安全响应头中间件 — Anime Blog
为所有 HTTP 响应添加安全相关的响应头,防御常见的 Web 攻击
- Content-Security-Policy: 防止 XSS 和内容注入
- X-Content-Type-Options: 防止 MIME 类型嗅探
- X-Frame-Options: 防止点击劫持
- X-XSS-Protection: XSS 过滤
- Strict-Transport-Security: HTTPS 强制(生产环境)
- Referrer-Policy: 控制引用来源
- Permissions-Policy: 控制浏览器功能
"""
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """为所有响应添加安全头"""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)

        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "accelerometer=(), camera=(), geolocation=(), gyroscope=(),"
            " magnetometer=(), microphone=(), payment=(), usb=()"
        )
        response.headers["Content-Security-Policy"] = (
            # 【安全加固】移除 unsafe-inline/unsafe-eval 防 XSS,增加 object-src 'none' 防插件注入,外链协议限制
            "default-src 'self'; "                                          # 默认同源策略
            "script-src 'self'; "                                           # 禁止内联脚本和 eval(防 XSS 核心指令)
            "style-src 'self' 'unsafe-inline'; "                            # inline-style 为 Tailwind 运行时所必需
            "img-src 'self' data: blob: https:; "                           # 图片允许自源/内联数据/二进制/外链 https CDN
            "font-src 'self' data:; "                                       # 字体允许自源/内联 data
            "connect-src 'self' https:; "                                   # fetch/XHR 允许自源 + 外链 AI API(https 加密)
            "frame-ancestors 'none'; "                                      # 禁止 iframe 嵌入(防点击劫持)
            "base-uri 'self'; "                                             # 禁止篡改 <base>
            "form-action 'self'; "                                          # 表单提交只允许同源
            "object-src 'none';"                                            # 完全禁止 Flash/Applet/Java 插件(防 CVE-202X 类 0day)
        )
        response.headers["X-Permitted-Cross-Domain-Policies"] = "none"

        if request.headers.get("x-forwarded-proto", "http") == "https":
            response.headers["Strict-Transport-Security"] = (
                "max-age=31536000; includeSubDomains"
            )

        return response
