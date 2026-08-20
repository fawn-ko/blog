"""
认证 API 测试 — 注册/登录/刷新/登出/获取用户信息
测试端点: POST /api/auth/register, /login, /refresh, /logout, GET /api/auth/me
"""
import pytest


# ===========================================================================
# 注册测试
# ===========================================================================
class TestRegister:
    """用户注册接口"""

    async def test_register_success(self, client):
        """正常注册: 返回201 + 用户信息(不含密码)"""
        resp = await client.post("/api/auth/register", json={
            "username": "newuser",
            "email": "new@example.com",
            "password": "SecurePass123",
        })
        assert resp.status_code == 201
        data = resp.json()
        assert data["username"] == "newuser"
        assert data["email"] == "new@example.com"
        assert "hashed_password" not in data   # 响应不含密码哈希
        assert data["role"] == "user"           # 默认角色
        assert data["is_active"] is True        # 默认激活

    async def test_register_duplicate_username(self, client, test_user):
        """重复用户名: 返回409"""
        resp = await client.post("/api/auth/register", json={
            "username": "testuser",             # 与 test_user 相同
            "email": "other@example.com",
            "password": "SecurePass123",
        })
        assert resp.status_code == 409
        assert "用户名" in resp.json()["detail"]

    async def test_register_duplicate_email(self, client, test_user):
        """重复邮箱: 返回409"""
        resp = await client.post("/api/auth/register", json={
            "username": "another",
            "email": "test@example.com",        # 与 test_user 相同
            "password": "SecurePass123",
        })
        assert resp.status_code == 409
        assert "邮箱" in resp.json()["detail"]

    async def test_register_short_password(self, client):
        """密码太短(<8位): 返回422校验错误"""
        resp = await client.post("/api/auth/register", json={
            "username": "shortpw",
            "email": "short@example.com",
            "password": "123",                  # 不足8位
        })
        assert resp.status_code == 422

    async def test_register_invalid_email(self, client):
        """非法邮箱格式: 返回422"""
        resp = await client.post("/api/auth/register", json={
            "username": "bademail",
            "email": "not-an-email",
            "password": "SecurePass123",
        })
        assert resp.status_code == 422

    async def test_register_missing_fields(self, client):
        """缺少必填字段: 返回422"""
        resp = await client.post("/api/auth/register", json={
            "username": "incomplete",
            # 缺少 email 和 password
        })
        assert resp.status_code == 422


# ===========================================================================
# 登录测试
# ===========================================================================
class TestLogin:
    """用户登录接口"""

    async def test_login_success(self, client, test_user):
        """正常登录: 返回 access_token + refresh_token"""
        resp = await client.post("/api/auth/login", json={
            "username": "testuser",
            "password": "TestPass123",
        })
        assert resp.status_code == 200
        data = resp.json()
        assert "access_token" in data
        assert "refresh_token" in data
        assert data["token_type"] == "bearer"
        assert len(data["access_token"]) > 0

    async def test_login_with_email(self, client, test_user):
        """使用邮箱登录"""
        resp = await client.post("/api/auth/login", json={
            "username": "test@example.com",     # 邮箱登录
            "password": "TestPass123",
        })
        assert resp.status_code == 200
        assert "access_token" in resp.json()

    async def test_login_wrong_password(self, client, test_user):
        """密码错误: 返回401"""
        resp = await client.post("/api/auth/login", json={
            "username": "testuser",
            "password": "WrongPassword99",
        })
        assert resp.status_code == 401
        assert "用户名或密码错误" in resp.json()["detail"]

    async def test_login_nonexistent_user(self, client):
        """不存在的用户: 返回401(统一提示防枚举)"""
        resp = await client.post("/api/auth/login", json={
            "username": "ghost",
            "password": "Whatever123",
        })
        assert resp.status_code == 401
        assert "用户名或密码错误" in resp.json()["detail"]

    async def test_login_inactive_user(self, client, inactive_user):
        """被禁用的用户: 返回403"""
        resp = await client.post("/api/auth/login", json={
            "username": "banned",
            "password": "BannedPass1",
        })
        assert resp.status_code == 403
        assert "禁用" in resp.json()["detail"]


# ===========================================================================
# 获取当前用户测试
# ===========================================================================
class TestGetMe:
    """GET /api/auth/me 获取当前用户"""

    async def test_get_me_success(self, auth_client, test_user):
        """已登录: 返回当前用户信息"""
        resp = await auth_client.get("/api/auth/me")
        assert resp.status_code == 200
        data = resp.json()
        assert data["username"] == test_user.username
        assert data["email"] == test_user.email
        assert data["role"] == "user"

    async def test_get_me_unauthorized(self, client):
        """未登录: 返回401"""
        resp = await client.get("/api/auth/me")
        assert resp.status_code == 401

    async def test_get_me_invalid_token(self, client):
        """无效令牌: 返回401"""
        client.headers["Authorization"] = "Bearer invalid.token.here"
        resp = await client.get("/api/auth/me")
        assert resp.status_code == 401

    async def test_get_me_no_bearer_prefix(self, client, user_token):
        """缺少 Bearer 前缀: 返回401"""
        client.headers["Authorization"] = user_token  # 没有 "Bearer "
        resp = await client.get("/api/auth/me")
        assert resp.status_code == 401


# ===========================================================================
# 刷新令牌测试
# ===========================================================================
class TestRefreshToken:
    """POST /api/auth/refresh 刷新令牌"""

    async def test_refresh_success(self, client, test_user):
        """正常刷新: 返回新的 access_token + refresh_token"""
        # 先登录获取 refresh_token
        login_resp = await client.post("/api/auth/login", json={
            "username": "testuser",
            "password": "TestPass123",
        })
        refresh_token = login_resp.json()["refresh_token"]

        # 刷新令牌
        resp = await client.post("/api/auth/refresh", json={
            "refresh_token": refresh_token,
        })
        assert resp.status_code == 200
        data = resp.json()
        assert "access_token" in data
        assert "refresh_token" in data
        # 新令牌应与旧令牌不同
        assert data["refresh_token"] != refresh_token

    async def test_refresh_with_invalid_token(self, client):
        """无效 refresh_token: 返回401"""
        resp = await client.post("/api/auth/refresh", json={
            "refresh_token": "invalid.refresh.token",
        })
        assert resp.status_code == 401

    async def test_refresh_with_access_token_fails(self, client, test_user):
        """用 access_token 冒充 refresh_token: 返回401(类型校验)"""
        login_resp = await client.post("/api/auth/login", json={
            "username": "testuser",
            "password": "TestPass123",
        })
        access_token = login_resp.json()["access_token"]

        resp = await client.post("/api/auth/refresh", json={
            "refresh_token": access_token,       # 类型不对
        })
        assert resp.status_code == 401

    async def test_refresh_missing_field(self, client):
        """缺少 refresh_token 字段: 返回422"""
        resp = await client.post("/api/auth/refresh", json={})
        assert resp.status_code == 422


# ===========================================================================
# 登出测试
# ===========================================================================
class TestLogout:
    """POST /api/auth/logout 登出"""

    async def test_logout_success(self, auth_client):
        """正常登出: 返回成功消息"""
        resp = await auth_client.post("/api/auth/logout")
        assert resp.status_code == 200
        assert "退出" in resp.json()["message"]

    async def test_logout_unauthorized(self, client):
        """未登录登出: 返回401"""
        resp = await client.post("/api/auth/logout")
        assert resp.status_code == 401
