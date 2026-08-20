"""
API 依赖注入 — Anime Blog

文件功能描述:
    本模块提供 FastAPI 路由层共用的依赖注入函数,包括:
    - get_current_user:从 Authorization 头解析 JWT 并返回当前登录用户
    - get_current_admin:在 get_current_user 基础上额外校验管理员角色
    - get_optional_user:可选认证(未登录或令牌无效时返回 None,不抛异常)
    另配置 OAuth2PasswordBearer 方案(tokenUrl 指向登录接口)。

依赖关系:
    - import app.config.settings(应用配置)
    - import app.database.get_db(数据库会话依赖)
    - import app.core.security.decode_token(JWT 解码)
    - import app.models.user.User(用户数据模型)
    - 被 auth/posts/comments/categories/tags/upload/admin/plugins 等路由模块 import 使用

架构作用:
    表现层依赖组件:被各路由通过 Depends() 注入,完成"认证+鉴权+用户查询"前置流程,
    使路由函数专注于业务逻辑,不重复编写令牌解析与权限校验代码。
"""
from fastapi import Depends, HTTPException, status  # 依赖注入、异常、状态码
from fastapi.security import OAuth2PasswordBearer  # OAuth2 密码模式
from sqlalchemy import select  # SQL 查询构造
from sqlalchemy.ext.asyncio import AsyncSession  # 异步数据库会话

from app.config import settings  # 应用配置
from app.database import get_db  # 获取数据库会话依赖
from app.core.security import decode_token, is_token_blacklisted  # JWT 令牌解码与黑名单检查
from app.models.user import User  # 用户数据模型


# OAuth2 密码模式,tokenUrl 指向登录接口
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)  # 配置 OAuth2 方案


async def get_current_user(
    token: str = Depends(oauth2_scheme),  # 从 Authorization 头提取 token
    db: AsyncSession = Depends(get_db),  # 注入数据库会话
) -> User:
    """
    从 JWT 令牌解析当前登录用户
    :raises HTTPException 401: 令牌无效或用户不存在
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,  # 401 状态码
        detail="无法验证凭据,请重新登录",  # 错误信息
        headers={"WWW-Authenticate": "Bearer"},  # 认证头
    )

    if not token:  # 无 token
        raise credentials_exception  # 无 token 则抛异常

    # 解码 JWT
    payload = decode_token(token)  # 解析令牌
    if payload is None or payload.get("type") != "access":  # 令牌无效或非 access 类型
        raise credentials_exception  # 无效令牌或非 access 类型

    # 提取用户ID
    user_id = payload.get("sub")  # 从 sub 字段获取用户 ID
    if user_id is None:  # 无用户 ID
        raise credentials_exception  # 无用户 ID

    # 查询用户
    result = await db.execute(select(User).where(User.id == int(user_id)))  # 按 ID 查询用户
    user = result.scalar_one_or_none()  # 获取用户对象

    if user is None:  # 用户不存在
        raise credentials_exception  # 用户不存在
    if not user.is_active:  # 账号被禁用
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,  # 403 状态码
            detail="账号已被禁用",  # 错误信息
        )

    return user  # 返回当前用户


async def get_current_admin(
    current_user: User = Depends(get_current_user),  # 依赖当前用户
) -> User:
    """
    校验当前用户是否为管理员
    :raises HTTPException 403: 非管理员
    """
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,  # 403 状态码
            detail="需要管理员权限",  # 错误信息
        )
    return current_user  # 返回管理员用户


async def get_optional_user(
    token: str = Depends(oauth2_scheme),  # 从 Authorization 头提取 token
    db: AsyncSession = Depends(get_db),  # 注入数据库会话
) -> User | None:
    """获取当前用户(可选,未登录返回 None)"""
    if not token:  # 无 token
        return None  # 无 token 返回 None
    try:
        return await get_current_user(token, db)  # 尝试获取用户
    except HTTPException:
        return None  # 认证失败返回 None