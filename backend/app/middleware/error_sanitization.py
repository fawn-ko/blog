"""
错误脱敏中间件 — 自动生成的安全加固组件
确保生产环境不泄露敏感信息
"""
import traceback
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse

SENSITIVE_KEYWORDS = [
    "password", "secret", "api_key", "token", "credential",
    "database", "sql", "query", "stack", "traceback",
    "FileNotFoundError", "ImportError", "ModuleNotFoundError",
]

class ErrorSanitizationMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        try:
            response = await call_next(request)
            return response
        except Exception as e:
            error_str = str(e).lower()
            is_sensitive = any(kw in error_str for kw in SENSITIVE_KEYWORDS)

            if settings.APP_ENV == "production" or is_sensitive:
                return JSONResponse(
                    status_code=500,
                    content={
                        "detail": "服务器内部错误,请稍后重试或联系管理员",
                        "error_id": id(e),
                    }
                )
            raise
