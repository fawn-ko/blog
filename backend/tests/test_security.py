"""
安全模块单元测试 — 密码哈希与 JWT 令牌
测试: hash_password / verify_password / create_access_token / decode_token
"""
import pytest
from datetime import timedelta

from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
)


# ===========================================================================
# 密码哈希测试
# ===========================================================================
class TestPasswordHash:
    """密码哈希与校验"""

    def test_hash_password_returns_different_from_plain(self):
        """哈希后的密码不应等于明文"""
        plain = "MySecurePassword123"
        hashed = hash_password(plain)
        assert hashed != plain                    # 哈希值不等于明文
        assert len(hashed) > 20                   # bcrypt 哈希有固定长度(60字符)

    def test_hash_password_generates_different_hashes(self):
        """相同密码每次哈希结果不同(含随机盐)"""
        plain = "SamePassword456"
        hash1 = hash_password(plain)
        hash2 = hash_password(plain)
        assert hash1 != hash2                     # 盐不同 → 哈希不同

    def test_verify_password_correct(self):
        """正确密码校验通过"""
        plain = "CorrectPassword789"
        hashed = hash_password(plain)
        assert verify_password(plain, hashed) is True

    def test_verify_password_wrong(self):
        """错误密码校验失败"""
        plain = "RightPassword"
        wrong = "WrongPassword"
        hashed = hash_password(plain)
        assert verify_password(wrong, hashed) is False

    def test_verify_password_empty_string(self):
        """空字符串密码校验失败"""
        hashed = hash_password("RealPassword")
        assert verify_password("", hashed) is False


# ===========================================================================
# Access Token 测试
# ===========================================================================
class TestAccessToken:
    """access_token 生成与解码"""

    def test_create_access_token_returns_string(self):
        """生成的令牌是字符串"""
        token = create_access_token(subject="123")
        assert isinstance(token, str)
        assert len(token) > 0

    def test_decode_access_token_success(self):
        """正确解码 access_token,获取 subject"""
        token = create_access_token(subject="42", extra={"role": "admin"})
        payload = decode_token(token)
        assert payload is not None
        assert payload["sub"] == "42"             # 主题(用户ID)
        assert payload["type"] == "access"        # 令牌类型
        assert payload["role"] == "admin"         # 自定义载荷

    def test_decode_access_token_contains_exp(self):
        """令牌包含过期时间"""
        token = create_access_token(subject="1")
        payload = decode_token(token)
        assert payload is not None
        assert "exp" in payload                    # 过期时间字段
        assert "iat" in payload                    # 签发时间字段

    def test_decode_invalid_token_returns_none(self):
        """无效令牌解码返回 None"""
        payload = decode_token("invalid.token.here")
        assert payload is None

    def test_decode_tampered_token_returns_none(self):
        """篡改后的令牌解码返回 None"""
        token = create_access_token(subject="1")
        # 篡改签名部分(替换签名中间的字符,确保签名失效)
        # 注意: 仅修改最后一个字符可能因 base64url 填充特性而仍被接受
        parts = token.split(".")
        sig = list(parts[2])
        mid = len(sig) // 2
        sig[mid] = "a" if sig[mid] != "a" else "b"
        parts[2] = "".join(sig)
        tampered = ".".join(parts)
        payload = decode_token(tampered)
        assert payload is None


# ===========================================================================
# Refresh Token 测试
# ===========================================================================
class TestRefreshToken:
    """refresh_token 生成与解码"""

    def test_create_refresh_token_returns_string(self):
        """生成的刷新令牌是字符串"""
        token = create_refresh_token(subject="99")
        assert isinstance(token, str)

    def test_decode_refresh_token_success(self):
        """正确解码 refresh_token"""
        token = create_refresh_token(subject="7")
        payload = decode_token(token)
        assert payload is not None
        assert payload["sub"] == "7"
        assert payload["type"] == "refresh"       # 类型为 refresh

    def test_refresh_token_type_differs_from_access(self):
        """refresh_token 的类型与 access_token 不同"""
        access = create_access_token(subject="1")
        refresh = create_refresh_token(subject="1")
        access_payload = decode_token(access)
        refresh_payload = decode_token(refresh)
        assert access_payload["type"] == "access"
        assert refresh_payload["type"] == "refresh"


# ===========================================================================
# 令牌边界情况测试
# ===========================================================================
class TestTokenEdgeCases:
    """令牌边界情况"""

    def test_decode_empty_string_returns_none(self):
        """空字符串解码返回 None"""
        assert decode_token("") is None

    def test_decode_none_returns_none(self):
        """None 解码返回 None"""
        assert decode_token(None) is None

    def test_access_token_with_extra_claims(self):
        """令牌携带自定义载荷"""
        token = create_access_token(
            subject="100",
            extra={"role": "user", "ip": "192.168.1.1"},
        )
        payload = decode_token(token)
        assert payload["ip"] == "192.168.1.1"
        assert payload["role"] == "user"
