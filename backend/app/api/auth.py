"""
认证路由 — Anime Blog

文件功能描述:
    本模块提供 /auth 前缀下的认证相关端点:
    - POST /auth/register  用户注册(限流:1小时3次)
    - POST /auth/login     用户登录(限流:15分钟5次,返回 access_token + refresh_token)
    - POST /auth/refresh   用 refresh_token 换取新令牌对
    - POST /auth/logout    退出登录(删除 Redis 中的 refresh_token)
    - GET  /auth/me        获取当前登录用户信息
    另含登录日志记录辅助函数 _record_login(成功/失败均记录)。

依赖关系:
    - import app.database(get_db/get_master_db)获取从库/主库会话
    - import app.core.security(hash_password/verify_password/create_access_token/create_refresh_token/decode_token)
    - import app.core.rate_limit(login_rate_limit/register_rate_limit)限流
    - import app.redis_client.get_redis(Redis 客户端,存储 refresh_token)
    - import app.models.user.User / app.models.login_log.LoginLog(数据模型)
    - import app.schemas.user(UserCreate/UserLogin/UserResponse)/app.schemas.token(Token/RefreshRequest)
    - import app.api.deps.get_current_user(当前用户依赖)
    - import app.utils.request(get_client_ip/get_user_agent)
    - 被 main.py 挂载到 /api/auth 前缀

架构作用:
    表现层:接收 HTTP 认证请求 → 调用 security 工具与数据库 → 返回 Token/UserResponse JSON。
    负责参数校验、限流、登录日志记录,密码哈希与令牌生成委托给 app.core.security。
"""
from datetime import datetime  # 日期时间处理

from fastapi import APIRouter, Depends, HTTPException, Request, status  # 路由、依赖、异常、请求、状态码
from loguru import logger  # 结构化日志
from sqlalchemy import select  # SQL 查询构造
from sqlalchemy.ext.asyncio import AsyncSession  # 异步数据库会话

from app.database import get_db, get_master_db  # 获取从库/主库会话
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    blacklist_token,
    validate_password_strength,
)
from app.core.rate_limit import login_rate_limit, register_rate_limit  # 限流装饰器
from app.redis_client import get_redis  # Redis 客户端
from app.models.user import User  # 用户数据模型
from app.models.login_log import LoginLog  # 登录日志模型
from app.schemas.user import UserCreate, UserLogin, UserResponse  # 用户 Schema
from app.schemas.token import Token, RefreshRequest  # 令牌 Schema
from app.api.deps import get_current_user  # 获取当前用户依赖
from app.utils.request import get_client_ip, get_user_agent  # 请求工具函数

router = APIRouter(prefix="/auth", tags=["认证"])  # 认证路由器,前缀 /auth


# ---------- 登录日志记录辅助 ----------
async def _record_login(
    db: AsyncSession,  # 数据库会话
    user: User | None,  # 用户对象(登录失败时为 None)
    username: str,  # 用户名
    ip: str,  # 客户端 IP
    ua: str,  # User-Agent
    success: bool,  # 是否成功
    failure_reason: str | None,  # 失败原因
):
    """写入登录日志(失败也记录,便于安全审计与活跃用户统计)"""
    try:
        log = LoginLog(
            user_id=user.id if user else None,  # 用户 ID(失败时为 None)
            username=username,  # 用户名
            ip=ip,  # 客户端 IP
            user_agent=ua,  # User-Agent
            success=success,  # 是否成功
            failure_reason=failure_reason,  # 失败原因
        )
        db.add(log)  # 添加到会话
        await db.commit()  # 提交事务
    except Exception as e:
        # 日志写入失败不影响登录主流程,仅记录警告
        logger.warning("写入登录日志失败: {} (username={})", e, username)


@router.post("/register", response_model=UserResponse, status_code=201)
async def register(
    user_in: UserCreate,  # 用户注册数据
    request: Request,  # 请求对象(用于限流)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写用户数据
):
    """
    用户注册
    - 限流: 1小时3次
    - 校验用户名/邮箱唯一性
    """
    # 限流检查
    await register_rate_limit(request)

    # 密码强度验证
    is_valid, error_msg = validate_password_strength(user_in.password)
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=error_msg,
        )

    # 校验用户名是否已存在
    result = await db.execute(select(User).where(User.username == user_in.username))  # 按用户名查询
    if result.scalar_one_or_none():  # 用户名已存在
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,  # 409 冲突状态码
            detail="用户名已被注册",  # 错误信息
        )

    # 校验邮箱是否已存在
    result = await db.execute(select(User).where(User.email == user_in.email))  # 按邮箱查询
    if result.scalar_one_or_none():  # 邮箱已存在
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,  # 409 冲突状态码
            detail="邮箱已被注册",  # 错误信息
        )

    # 创建用户(密码哈希存储)
    user = User(
        username=user_in.username,  # 用户名
        email=user_in.email,  # 邮箱
        hashed_password=hash_password(user_in.password),  # 哈希密码
        nickname=user_in.username,  # 昵称默认同用户名
    )
    db.add(user)  # 添加到会话
    await db.commit()  # 提交事务
    await db.refresh(user)  # 刷新对象

    return user  # 返回创建的用户


@router.post("/login", response_model=Token)
async def login(
    user_in: UserLogin,  # 登录数据
    request: Request,  # 请求对象(用于限流和 IP 提取)
    db: AsyncSession = Depends(get_master_db),  # 主库: 需写登录日志+更新last_login
):
    """
    用户登录
    - 限流: 15分钟5次
    - 支持用户名或邮箱登录
    - 返回 access_token + refresh_token
    - 记录登录日志(成功/失败均记,含IP/UA/时间)
    """
    ip = get_client_ip(request)  # 提取客户端 IP
    ua = get_user_agent(request)  # 提取 User-Agent
    logger.info("login 入口: username={} ip={}", user_in.username, ip)  # 记录入口日志

    # 限流检查(被限流时记录 rate_limited)
    try:
        await login_rate_limit(request)  # 执行限流检查
    except HTTPException:
        await _record_login(db, None, user_in.username, ip, ua, False, "rate_limited")  # 记录限流日志
        logger.warning("login 限流触发: username={} ip={}", user_in.username, ip)  # 记录警告
        raise  # 重新抛出异常

    # 查询用户(支持用户名或邮箱)
    result = await db.execute(
        select(User).where(
            (User.username == user_in.username) | (User.email == user_in.username)  # 用户名或邮箱匹配
        )
    )
    user = result.scalar_one_or_none()  # 获取用户

    # 用户不存在(内部记录具体原因,对外统一提示防枚举)
    if not user:  # 用户不存在
        await _record_login(db, None, user_in.username, ip, ua, False, "user_not_found")  # 记录失败日志
        logger.warning("login 用户不存在: username={} ip={}", user_in.username, ip)  # 记录警告
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,  # 401 状态码
            detail="用户名或密码错误",  # 统一错误信息防枚举
        )

    # 密码错误(内部记录 wrong_password,对外统一提示)
    if not verify_password(user_in.password, user.hashed_password):  # 验证密码
        await _record_login(db, user, user_in.username, ip, ua, False, "wrong_password")  # 记录失败日志
        logger.warning("login 密码错误: username={} ip={}", user_in.username, ip)  # 记录警告
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,  # 401 状态码
            detail="用户名或密码错误",  # 统一错误信息防枚举
        )

    # 账号被禁用
    if not user.is_active:  # 账号被禁用
        await _record_login(db, user, user_in.username, ip, ua, False, "disabled")  # 记录失败日志
        logger.warning("login 账号禁用: username={} ip={}", user_in.username, ip)  # 记录警告
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,  # 403 状态码
            detail="账号已被禁用",  # 错误信息
        )

    # ---------- 登录成功 ----------
    # 更新最后登录时间与IP
    user.last_login = datetime.now()  # 更新最后登录时间
    user.last_login_ip = ip  # 更新最后登录 IP
    await _record_login(db, user, user.username, ip, ua, True, None)  # 记录成功日志
    logger.info("login 成功: user={}({}) ip={}", user.username, user.id, ip)  # 记录成功日志

    # 生成令牌(extra 含 username,供审计中间件无需查库即可记录操作人)
    access_token = create_access_token(
        subject=str(user.id),  # 主题:用户 ID
        extra={"role": user.role, "username": user.username},  # 附加信息:角色和用户名
    )
    refresh_token = create_refresh_token(subject=str(user.id))  # 刷新令牌

    # 将 refresh_token 存入 Redis(便于黑名单/主动失效)
    redis = get_redis()  # 获取 Redis 客户端
    if redis:  # Redis 可用
        await redis.setex(
            f"refresh:{user.id}",  # 缓存键
            7 * 24 * 3600,  # 7天过期
            refresh_token,  # 存储令牌
        )

    return Token(
        access_token=access_token,  # 访问令牌
        refresh_token=refresh_token,  # 刷新令牌
    )


@router.post("/refresh", response_model=Token)
async def refresh_token(
    body: RefreshRequest,  # 刷新请求数据
    db: AsyncSession = Depends(get_db),  # 从库会话
):
    """
    刷新令牌: 用 refresh_token 换取新的 access_token
    """
    # 解码 refresh_token
    payload = decode_token(body.refresh_token)  # 解析刷新令牌
    if payload is None or payload.get("type") != "refresh":  # 令牌无效或非 refresh 类型
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,  # 401 状态码
            detail="刷新令牌无效或已过期",  # 错误信息
        )

    user_id = payload.get("sub")  # 获取用户 ID

    # 校验 Redis 中的 refresh_token 是否匹配(防止重放)
    redis = get_redis()  # 获取 Redis 客户端
    if redis:  # Redis 可用
        stored = await redis.get(f"refresh:{user_id}")  # 获取存储的令牌
        if stored != body.refresh_token:  # 令牌不匹配(已被撤销)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,  # 401 状态码
                detail="刷新令牌已被撤销",  # 错误信息
            )

    # 查询用户
    result = await db.execute(select(User).where(User.id == int(user_id)))  # 按 ID 查询用户
    user = result.scalar_one_or_none()  # 获取用户
    if not user or not user.is_active:  # 用户不存在或已禁用
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,  # 401 状态码
            detail="用户不存在或已禁用",  # 错误信息
        )

    # 生成新令牌(extra 含 username,供审计中间件)
    new_access = create_access_token(
        subject=str(user.id),  # 主题:用户 ID
        extra={"role": user.role, "username": user.username},  # 附加信息
    )
    new_refresh = create_refresh_token(subject=str(user.id))  # 新刷新令牌
    if redis:  # Redis 可用
        await redis.setex(f"refresh:{user.id}", 7 * 24 * 3600, new_refresh)  # 更新 Redis 中的令牌

    return Token(access_token=new_access, refresh_token=new_refresh)  # 返回新令牌对


@router.post("/logout")
async def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
):
    """退出登录: 从 Redis 删除 refresh_token 并将 access_token 加入黑名单"""
    auth = request.headers.get("authorization", "")
    if auth.startswith("Bearer "):
        access_token = auth[7:]
        await blacklist_token(access_token)

    redis = get_redis()
    if redis:
        await redis.delete(f"refresh:{current_user.id}")
    return {"message": "已退出登录"}


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    """获取当前登录用户信息"""
    return current_user  # 返回当前用户信息