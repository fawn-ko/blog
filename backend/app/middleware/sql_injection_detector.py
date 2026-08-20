"""
SQL 注入检测中间件 — 自动生成的安全加固组件
检测请求参数中的 SQL 注入特征并拦截
"""
import re
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse

SQL_INJECTION_PATTERNS = [
    r"(?i)(\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXEC|EXECUTE)\b.*\b(FROM|INTO|SET|WHERE|TABLE|DATABASE)\b)",
    r"(?i)(--|#|/\*|\*/|;--|;\s*$)",
    r"(?i)(\bOR\b\s+\d+\s*=\s*\d+|\bAND\b\s+\d+\s*=\s*\d+)",
    r"(?i)(\bUNION\b\s+\bSELECT\b)",
    r"(?i)(\bxp_cmdshell\b|\bxp_sprintf\b|\bxp_spi_xmlpreparedocument\b)",
    r"(?i)(\bsleep\s*\(|\bbenchmark\s*\(|\bwaitfor\s+delay\b)",
    r"(?i)(\bCHAR\s*\(\s*\d+\s*\)|\bCONVERT\s*\(|\bCAST\s*\()",
    r"(?i)(0x[0-9a-fA-F]+)",
    r"(?i)(\bSUBSTRING\b|\bSUBSTR\b|\bMID\b).*\bFROM\b",
    r"(?i)(\bINFORMATION_SCHEMA\b|\bSYSADMIN\b|\bSYSOBJECTS\b)",
]

class SQLInjectionMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.method in ("POST", "PUT", "PATCH"):
            try:
                body = await request.body()
                body_str = body.decode("utf-8", errors="ignore")
                for pattern in SQL_INJECTION_PATTERNS:
                    if re.search(pattern, body_str):
                        return JSONResponse(
                            status_code=400,
                            content={"detail": "请求包含可疑的 SQL 注入特征,已被安全系统拦截"}
                        )
            except Exception:
                pass

        params = request.query_params
        for key, value in params.items():
            for pattern in SQL_INJECTION_PATTERNS:
                if re.search(pattern, value):
                    return JSONResponse(
                        status_code=400,
                        content={"detail": "请求参数包含可疑的 SQL 注入特征,已被安全系统拦截"}
                    )

        response = await call_next(request)
        return response
