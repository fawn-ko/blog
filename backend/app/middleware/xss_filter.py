"""
XSS 过滤中间件 — 自动生成的安全加固组件
对用户输入进行 XSS 特征检测和过滤
"""
import re
import html
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse

XSS_PATTERNS = [
    r"<script[^>]*>.*?</script>",
    r"(?i)javascript\s*:",
    r"(?i)on(load|error|click|mouseover|focus|blur|submit|change|keypress|keydown|keyup)\s*=",
    r"(?i)<\s*(iframe|object|embed|applet|form|input|textarea|select|button|link|img|video|audio)\s",
    r"(?i)<\s*svg[\s/>]|<\s*math[\s/>]|<\s*dialog[\s/>]",
    r"(?i)expression\s*\(",
    r"(?i)url\s*\(\s*['\"]?javascript:",
    r"(?i)<\s*[^>]+\s+[^>]*on\w+\s*=",
    r"(?i)data\s*:\s*text/html",
]

def sanitize_input(value: str) -> str:
    cleaned = html.escape(value, quote=True)
    for pattern in XSS_PATTERNS:
        cleaned = re.sub(pattern, "", cleaned, flags=re.DOTALL | re.IGNORECASE)
    cleaned = re.sub(r"<[^>]+>", "", cleaned)
    return cleaned.strip()

class XSSFilterMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.method in ("POST", "PUT", "PATCH"):
            try:
                body = await request.body()
                body_str = body.decode("utf-8", errors="ignore")
                for pattern in XSS_PATTERNS:
                    if re.search(pattern, body_str, re.IGNORECASE):
                        return JSONResponse(
                            status_code=400,
                            content={"detail": "请求包含可疑的 XSS 特征,已被安全系统拦截"}
                        )
            except Exception:
                pass

        response = await call_next(request)

        content_type = response.headers.get("content-type", "")
        if "text/html" in content_type or "application/json" in content_type:
            pass

        return response
