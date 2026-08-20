"""
安全模块 — Anime Blog
提供密码哈希、JWT 令牌生成/校验/黑名单、密码强度验证

【迁移说明 2026-08-08】
  - JWT: python-jose(已停止维护) → PyJWT(官方维护,更安全)
  - 密码哈希: passlib(已停止维护且与 bcrypt 5.x 不兼容) → 直接使用 bcrypt 库
  - 函数签名保持不变,确保调用方零改动
"""
import re
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt                          # 密码哈希库(直接调用,不再经过 passlib)
import jwt                             # JWT 编解码(替代 python-jose,官方维护)
from jwt import PyJWTError             # PyJWT 基础异常类(替代 jose.JWTError)

from app.config import settings        # 全局配置单例
from app.redis_client import get_redis  # Redis 客户端(用于令牌黑名单)


# ---------- bcrypt 配置 ----------
# bcrypt 算法最大密码长度为 72 字节,超出会抛 ValueError
# passlib 内部会自动截断到 72 字节;为保持与旧哈希兼容,此处同样截断
_BCRYPT_MAX_PASSWORD_BYTES = 72        # bcrypt 算法的密码字节上限
_BCRYPT_ROUNDS = 12                    # bcrypt 计算轮数(与旧 passlib 配置一致)


def _encode_password(password: str) -> bytes:
    """
    将密码编码为 UTF-8 字节并截断到 bcrypt 上限(72 字节)
    截断行为与 passlib 一致,确保旧哈希仍可正常校验
    """
    return password.encode("utf-8")[:_BCRYPT_MAX_PASSWORD_BYTES]


def hash_password(password: str) -> str:
    """
    将明文密码哈希为 bcrypt 字符串
    - 使用 12 轮计算(与旧 passlib 配置一致)
    - 返回形如 $2b$12$... 的哈希字符串
    """
    salt = bcrypt.gensalt(rounds=_BCRYPT_ROUNDS)           # 生成随机盐(12 轮)
    hashed = bcrypt.hashpw(_encode_password(password), salt)  # 哈希密码
    return hashed.decode("utf-8")                          # 转为字符串存储


def verify_password(plain: str, hashed: str) -> bool:
    """
    校验明文密码是否与哈希匹配
    - 截断明文到 72 字节后与哈希比对
    - 哈希格式错误或类型异常时返回 False(不抛异常)
    """
    try:
        return bcrypt.checkpw(
            _encode_password(plain),   # 明文(截断后)
            hashed.encode("utf-8"),     # 哈希(编码为字节)
        )
    except (ValueError, TypeError):
        # 哈希格式不合法或 None 输入,返回 False
        return False


def validate_password_strength(password: str) -> tuple[bool, str]:
    """
    验证密码强度
    返回 (是否通过, 错误信息)
    """
    if len(password) < 8:
        return False, "密码长度至少8位"
    if len(password) > 128:
        return False, "密码长度不能超过128位"
    if not re.search(r"[A-Za-z]", password):
        return False, "密码必须包含字母"
    if not re.search(r"\d", password):
        return False, "密码必须包含数字"
    if re.search(r"\s", password):
        return False, "密码不能包含空格"
    return True, ""


# ---------- JWT 令牌 ----------
def create_access_token(subject: str, extra: Optional[dict] = None) -> str:
    """
    生成 access_token(短期,用于 API 鉴权)
    """
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    payload = {
        "sub": subject,
        "exp": expire,
        "type": "access",
        "iat": datetime.now(timezone.utc),
        "jti": f"{subject}-{datetime.now(timezone.utc).timestamp()}",
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(subject: str) -> str:
    """
    生成 refresh_token(长期,用于续期 access_token)
    """
    expire = datetime.now(timezone.utc) + timedelta(
        days=settings.REFRESH_TOKEN_EXPIRE_DAYS
    )
    payload = {
        "sub": subject,
        "exp": expire,
        "type": "refresh",
        "iat": datetime.now(timezone.utc),
        "jti": f"{subject}-refresh-{datetime.now(timezone.utc).timestamp()}",
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str) -> Optional[dict]:
    """
    解码并校验 JWT 令牌(含过期时间、签发时间校验)
    - PyJWT 默认校验 exp(过期)和 iat(签发时间)声明
    - 令牌为空、格式错误、签名不符或已过期时返回 None
    """
    if not token:                      # 空字符串或 None 直接返回 None
        return None
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        return payload
    except PyJWTError:
        # 涵盖: DecodeError / ExpiredSignatureError / InvalidSignatureError 等
        return None


async def blacklist_token(token: str, ttl: int = None):
    """
    将令牌加入黑名单(存入 Redis)
    """
    redis = get_redis()
    if not redis:
        return
    if ttl is None:
        payload = decode_token(token)
        if payload:
            exp = payload.get("exp", 0)
            now = datetime.now(timezone.utc).timestamp()
            ttl = max(int(exp - now), 60)
        else:
            ttl = 3600
    await redis.setex(f"blacklist:{token}", ttl, "1")


async def is_token_blacklisted(token: str) -> bool:
    """
    检查令牌是否在黑名单中
    """
    redis = get_redis()
    if not redis:
        return False
    return bool(await redis.exists(f"blacklist:{token}"))
