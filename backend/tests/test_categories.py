"""
分类与标签 API 测试
测试端点: GET/POST/DELETE /api/categories, GET/POST/DELETE /api/tags
覆盖: 列表查询、管理员权限、唯一性校验
"""
import pytest


# ===========================================================================
# 分类测试
# ===========================================================================
class TestCategories:
    """分类 CRUD"""

    async def test_list_empty(self, client):
        """无分类时返回空列表"""
        resp = await client.get("/api/categories")
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_list_returns_all(self, client, test_category):
        """返回所有分类"""
        resp = await client.get("/api/categories")
        data = resp.json()
        assert len(data) == 1
        assert data[0]["name"] == "技术"
        assert data[0]["slug"] == "tech"

    async def test_create_category_success(self, admin_client):
        """管理员创建分类"""
        resp = await admin_client.post("/api/categories", params={
            "name": "生活",
            "description": "生活随笔",
        })
        assert resp.status_code == 201
        data = resp.json()
        assert data["name"] == "生活"
        assert data["slug"] == "sheng-huo"     # slugify 生成

    async def test_create_category_unauthorized(self, client):
        """未登录创建: 返回401"""
        resp = await client.post("/api/categories", params={"name": "无权限"})
        assert resp.status_code == 401

    async def test_create_category_forbidden(self, auth_client):
        """普通用户创建: 返回403"""
        resp = await auth_client.post("/api/categories", params={"name": "普通"})
        assert resp.status_code == 403

    async def test_create_category_duplicate_slug(self, admin_client, test_category):
        """重复 slug: 返回409"""
        resp = await admin_client.post("/api/categories", params={
            "name": "技术",                      # slugify("技术") == "tech"
        })
        assert resp.status_code == 409

    async def test_delete_category_success(self, admin_client, test_category):
        """管理员删除分类"""
        resp = await admin_client.delete(f"/api/categories/{test_category.id}")
        assert resp.status_code == 204

    async def test_delete_category_unauthorized(self, client, test_category):
        """未登录删除: 返回401"""
        resp = await client.delete(f"/api/categories/{test_category.id}")
        assert resp.status_code == 401

    async def test_delete_category_not_found(self, admin_client):
        """删除不存在的分类: 返回404"""
        resp = await admin_client.delete("/api/categories/99999")
        assert resp.status_code == 404


# ===========================================================================
# 标签测试
# ===========================================================================
class TestTags:
    """标签 CRUD"""

    async def test_list_empty(self, client):
        """无标签时返回空列表"""
        resp = await client.get("/api/tags")
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_list_returns_all(self, client, test_tag):
        """返回所有标签"""
        resp = await client.get("/api/tags")
        data = resp.json()
        assert len(data) == 1
        assert data[0]["name"] == "Python"

    async def test_create_tag_success(self, admin_client):
        """管理员创建标签"""
        resp = await admin_client.post("/api/tags", params={"name": "FastAPI"})
        assert resp.status_code == 201
        data = resp.json()
        assert data["name"] == "FastAPI"
        assert data["slug"] == "fastapi"

    async def test_create_tag_unauthorized(self, client):
        """未登录创建: 返回401"""
        resp = await client.post("/api/tags", params={"name": "无权限"})
        assert resp.status_code == 401

    async def test_create_tag_forbidden(self, auth_client):
        """普通用户创建: 返回403"""
        resp = await auth_client.post("/api/tags", params={"name": "普通"})
        assert resp.status_code == 403

    async def test_create_tag_duplicate(self, admin_client, test_tag):
        """重复标签: 返回409"""
        resp = await admin_client.post("/api/tags", params={"name": "Python"})
        assert resp.status_code == 409

    async def test_delete_tag_success(self, admin_client, test_tag):
        """管理员删除标签"""
        resp = await admin_client.delete(f"/api/tags/{test_tag.id}")
        assert resp.status_code == 204

    async def test_delete_tag_not_found(self, admin_client):
        """删除不存在的标签: 返回404"""
        resp = await admin_client.delete("/api/tags/99999")
        assert resp.status_code == 404
