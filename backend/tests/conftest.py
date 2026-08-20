"""
测试夹具配置 — Anime Blog 后端
提供: 测试数据库(SQLite内存)、Redis模拟、HTTP客户端、测试用户
每个测试函数独立隔离,互不干扰
"""
import os
import sys
import tempfile

# ===========================================================================
# 环境变量预处理: 必须在导入 app 之前设置
# ===========================================================================
# 测试用 JWT 密钥(固定值,确保测试可重复)
os.environ["JWT_SECRET_KEY"] = "test_secret_key_for_unit_testing_only_32chars"
# 上传目录使用临时目录(避免权限问题)
os.environ["UPLOAD_DIR"] = tempfile.mkdtemp(prefix="blog_test_")
# 关闭调试模式(减少噪音)
os.environ["APP_DEBUG"] = "false"
# 禁用看板娘外的无关配置
os.environ["MYSQL_HOST"] = "localhost"
os.environ["REDIS_HOST"] = "localhost"

import pytest
import pytest_asyncio
import fakeredis.aioredis
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import (
    create_async_engine,
    async_sessionmaker,
    AsyncSession,
)
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db, get_master_db
from app.core.security import hash_password, create_access_token
from app.models.user import User
from app.models.post import Post
from app.models.category import Category
from app.models.tag import Tag
from app.models.comment import Comment


# ===========================================================================
# 全局测试数据库引擎
# 使用 SQLite 内存数据库 + StaticPool(共享同一连接,避免数据丢失)
# ===========================================================================
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"
test_engine = create_async_engine(
    TEST_DATABASE_URL,
    echo=False,
    poolclass=StaticPool,           # 内存库需要共享连接池
    connect_args={"check_same_thread": False},  # 允许多线程访问
)

# 启用 SQLite 外键约束(级联删除依赖此项,与生产环境 MySQL 行为一致)
from sqlalchemy import event


@event.listens_for(test_engine.sync_engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_conn, connection_record):
    """每次连接时启用外键约束(SQLite 默认关闭)"""
    cursor = dbapi_conn.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()

TestSessionLocal = async_sessionmaker(
    bind=test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


# ===========================================================================
# Fakeredis 实例(全局共享,模拟 Redis)
# ===========================================================================
_fake_redis = fakeredis.aioredis.FakeRedis(decode_responses=True)


# ===========================================================================
# 数据库夹具
# ===========================================================================
@pytest_asyncio.fixture(scope="function")
async def db_session():
    """
    每个测试函数独立的数据库会话
    流程: 创建表 → 提供会话 → 测试 → 清理表
    """
    # 创建所有表
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # 提供会话
    async with TestSessionLocal() as session:
        yield session

    # 清理所有表(确保下一个测试干净)
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest_asyncio.fixture(scope="function")
async def client(db_session, monkeypatch):
    """
    HTTP 测试客户端(httpx AsyncClient + ASGITransport)
    - 覆盖 get_db / get_master_db 依赖 → 使用测试数据库
    - Mock Redis → 使用 fakeredis
    """

    # ---------- 覆盖数据库依赖 ----------
    async def override_get_db():
        yield db_session

    async def override_get_master_db():
        yield db_session

    app = __import__("app.main", fromlist=["app"]).app
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_master_db] = override_get_master_db

    # ---------- Mock Redis ----------
    # 覆盖所有引用 get_redis 的模块
    async def mock_init_redis():
        """空操作: 不连接真实 Redis"""
        pass

    async def mock_close_redis():
        """空操作"""
        pass

    def mock_get_redis():
        """返回 fakeredis 实例"""
        return _fake_redis

    # patch redis_client 模块本身
    import app.redis_client as redis_mod
    monkeypatch.setattr(redis_mod, "init_redis", mock_init_redis)
    monkeypatch.setattr(redis_mod, "close_redis", mock_close_redis)
    monkeypatch.setattr(redis_mod, "get_redis", mock_get_redis)
    monkeypatch.setattr(redis_mod, "redis_client", _fake_redis)

    # patch main.py 中已导入的引用
    import app.main as main_mod
    monkeypatch.setattr(main_mod, "init_redis", mock_init_redis)
    monkeypatch.setattr(main_mod, "close_redis", mock_close_redis)

    # patch core 模块中已导入的 get_redis
    import app.core.cache as cache_mod
    monkeypatch.setattr(cache_mod, "get_redis", mock_get_redis)
    import app.core.rate_limit as rate_mod
    monkeypatch.setattr(rate_mod, "get_redis", mock_get_redis)

    # patch api 模块中已导入的 get_redis(auth/posts 直接调用)
    import app.api.auth as auth_mod
    monkeypatch.setattr(auth_mod, "get_redis", mock_get_redis)
    import app.api.posts as posts_mod
    monkeypatch.setattr(posts_mod, "get_redis", mock_get_redis)

    # patch views_sync 中已导入的引用
    import app.services.views_sync as views_mod
    monkeypatch.setattr(views_mod, "get_redis", mock_get_redis)

    # ---------- 创建测试客户端 ----------
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    # ---------- 清理 ----------
    app.dependency_overrides.clear()
    await _fake_redis.flushall()  # 清空 Redis 数据


# ===========================================================================
# 用户夹具
# ===========================================================================
@pytest_asyncio.fixture
async def test_user(db_session):
    """创建普通测试用户"""
    user = User(
        username="testuser",
        email="test@example.com",
        hashed_password=hash_password("TestPass123"),
        nickname="测试用户",
        role="user",
        is_active=True,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def admin_user(db_session):
    """创建管理员测试用户"""
    user = User(
        username="admin",
        email="admin@example.com",
        hashed_password=hash_password("AdminPass123"),
        nickname="管理员",
        role="admin",
        is_active=True,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def inactive_user(db_session):
    """创建被禁用的用户(测试权限)"""
    user = User(
        username="banned",
        email="banned@example.com",
        hashed_password=hash_password("BannedPass1"),
        role="user",
        is_active=False,  # 被禁用
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


# ===========================================================================
# 令牌夹具
# ===========================================================================
@pytest.fixture
def user_token(test_user):
    """普通用户的 access_token"""
    return create_access_token(
        subject=str(test_user.id), extra={"role": test_user.role}
    )


@pytest.fixture
def admin_token(admin_user):
    """管理员的 access_token"""
    return create_access_token(
        subject=str(admin_user.id), extra={"role": admin_user.role}
    )


# ===========================================================================
# 认证客户端夹具(已注入 Authorization 头)
# ===========================================================================
@pytest_asyncio.fixture
async def auth_client(client, user_token):
    """已登录的普通用户客户端"""
    client.headers["Authorization"] = f"Bearer {user_token}"
    return client


@pytest_asyncio.fixture
async def admin_client(client, admin_token):
    """已登录的管理员客户端"""
    client.headers["Authorization"] = f"Bearer {admin_token}"
    return client


# ===========================================================================
# 文章夹具
# ===========================================================================
@pytest_asyncio.fixture
async def sample_post(db_session, admin_user):
    """创建一篇测试文章(已发布)"""
    post = Post(
        title="测试文章标题",
        slug="test-post-slug",
        summary="这是测试文章的摘要",
        content="## 测试正文\n\n这是 Markdown 内容。",
        content_html="<h2>测试正文</h2><p>这是 Markdown 内容。</p>",
        status="published",
        author_id=admin_user.id,
        views=10,
        likes=2,
    )
    db_session.add(post)
    await db_session.commit()
    await db_session.refresh(post)
    return post


@pytest_asyncio.fixture
async def draft_post(db_session, admin_user):
    """创建一篇草稿文章"""
    post = Post(
        title="草稿文章",
        slug="draft-post-slug",
        content="草稿内容",
        status="draft",
        author_id=admin_user.id,
    )
    db_session.add(post)
    await db_session.commit()
    await db_session.refresh(post)
    return post


# ===========================================================================
# 分类与标签夹具
# ===========================================================================
@pytest_asyncio.fixture
async def test_category(db_session):
    """创建测试分类"""
    cat = Category(name="技术", slug="tech", description="技术相关文章")
    db_session.add(cat)
    await db_session.commit()
    await db_session.refresh(cat)
    return cat


@pytest_asyncio.fixture
async def test_tag(db_session):
    """创建测试标签"""
    tag = Tag(name="Python", slug="python")
    db_session.add(tag)
    await db_session.commit()
    await db_session.refresh(tag)
    return tag


# ===========================================================================
# 评论夹具
# ===========================================================================
@pytest_asyncio.fixture
async def test_comment(db_session, sample_post, test_user):
    """创建测试评论"""
    comment = Comment(
        post_id=sample_post.id,
        user_id=test_user.id,
        content="这是一条测试评论",
        status="approved",
    )
    db_session.add(comment)
    await db_session.commit()
    await db_session.refresh(comment)
    return comment
