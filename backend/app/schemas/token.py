"""
Token 数据模型 — JWT 令牌的请求/响应结构
"""
from pydantic import BaseModel  # Pydantic 基础模型


class Token(BaseModel):
    """登录成功返回的令牌"""
    access_token: str           # 短期访问令牌,用于API认证
    refresh_token: str          # 长期刷新令牌,用于获取新access_token
    token_type: str = "bearer"  # 令牌类型,默认为bearer


class RefreshRequest(BaseModel):
    """刷新令牌请求"""
    refresh_token: str          # 刷新令牌,用于换取新的access_token