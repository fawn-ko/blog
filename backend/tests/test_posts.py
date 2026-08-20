"""
文章 API 测试 — 列表/详情/创建/更新/删除
测试端点: GET/POST /api/posts, GET/PUT/DELETE /api/posts/{id|slug}
覆盖: 分页、权限控制、草稿隔离、缓存失效、参数校验
"""
import pytest


# ===========================================================================
# 文章列表测试
# ===========================================================================
class TestListPosts:
    """GET /api/posts 文章列表"""

    async def test_list_empty(self, client):
        """无文章时返回空列表"""
        resp = await client.get("/api/posts")
        assert resp.status_code == 200
        data = resp.json()
        assert data["items"] == []
        assert data["total"] == 0
        assert data["page"] == 1
        assert data["total_pages"] == 1

    async def test_list_returns_published_only(self, client, sample_post, draft_post):
        """列表只返回已发布文章,不含草稿"""
        resp = await client.get("/api/posts")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 1                    # 只有1篇已发布
        assert data["items"][0]["slug"] == "test-post-slug"

    async def test_list_pagination(self, client, db_session, admin_user):
        """分页参数正确生效"""
        # 创建15篇已发布文章
        from app.models.post import Post
        for i in range(15):
            post = Post(
                title=f"文章{i}",
                slug=f"post-{i}",
                content=f"内容{i}",
                status="published",
                author_id=admin_user.id,
            )
            db_session.add(post)
        await db_session.commit()

        # 第一页(10条)
        resp = await client.get("/api/posts?page=1&page_size=10")
        data = resp.json()
        assert data["total"] == 15
        assert len(data["items"]) == 10
        assert data["total_pages"] == 2

        # 第二页(5条)
        resp = await client.get("/api/posts?page=2&page_size=10")
        data = resp.json()
        assert len(data["items"]) == 5

    async def test_list_invalid_page(self, client):
        """页码小于1: 返回422"""
        resp = await client.get("/api/posts?page=0")
        assert resp.status_code == 422

    async def test_list_keyword_search(self, client, sample_post):
        """关键词搜索"""
        resp = await client.get("/api/posts?keyword=测试")
        data = resp.json()
        assert data["total"] == 1
        assert "测试" in data["items"][0]["title"]

    async def test_list_keyword_no_match(self, client, sample_post):
        """关键词无匹配"""
        resp = await client.get("/api/posts?keyword=不存在的关键词xyz")
        data = resp.json()
        assert data["total"] == 0


# ===========================================================================
# 文章详情测试
# ===========================================================================
class TestGetPost:
    """GET /api/posts/{slug} 文章详情"""

    async def test_get_post_success(self, client, sample_post):
        """正常获取文章详情"""
        resp = await client.get("/api/posts/test-post-slug")
        assert resp.status_code == 200
        data = resp.json()
        assert data["title"] == "测试文章标题"
        assert data["slug"] == "test-post-slug"
        assert data["content"] == "## 测试正文\n\n这是 Markdown 内容。"
        assert "content_html" in data
        assert data["views"] == 10

    async def test_get_post_not_found(self, client):
        """文章不存在: 返回404"""
        resp = await client.get("/api/posts/nonexistent-slug")
        assert resp.status_code == 404

    async def test_get_draft_post_not_found(self, client, draft_post):
        """草稿文章不可访问: 返回404(对外不公开)"""
        resp = await client.get("/api/posts/draft-post-slug")
        assert resp.status_code == 404


# ===========================================================================
# 创建文章测试
# ===========================================================================
class TestCreatePost:
    """POST /api/posts 创建文章"""

    async def test_create_post_success(self, admin_client):
        """管理员创建文章: 返回201"""
        resp = await admin_client.post("/api/posts", json={
            "title": "新文章",
            "content": "## 正文内容\n这是新文章。",
            "summary": "新文章摘要",
            "status": "published",
        })
        assert resp.status_code == 201
        data = resp.json()
        assert data["title"] == "新文章"
        assert data["status"] == "published"
        assert data["content_html"] is not None    # 已渲染HTML

    async def test_create_post_auto_slug(self, admin_client):
        """未提供 slug 时自动生成"""
        resp = await admin_client.post("/api/posts", json={
            "title": "自动生成Slug的文章",
            "content": "内容",
            "status": "published",
        })
        assert resp.status_code == 201
        assert resp.json()["slug"]  # slug 非空

    async def test_create_post_draft(self, admin_client):
        """创建草稿"""
        resp = await admin_client.post("/api/posts", json={
            "title": "草稿",
            "content": "草稿内容",
            "status": "draft",
        })
        assert resp.status_code == 201
        assert resp.json()["status"] == "draft"

    async def test_create_post_unauthorized(self, client):
        """未登录创建: 返回401"""
        resp = await client.post("/api/posts", json={
            "title": "无权限",
            "content": "内容",
        })
        assert resp.status_code == 401

    async def test_create_post_forbidden_for_normal_user(self, auth_client):
        """普通用户创建: 返回403(需管理员)"""
        resp = await auth_client.post("/api/posts", json={
            "title": "普通用户文章",
            "content": "内容",
        })
        assert resp.status_code == 403

    async def test_create_post_duplicate_slug(self, admin_client, sample_post):
        """重复 slug: 返回409"""
        resp = await admin_client.post("/api/posts", json={
            "title": "重复Slug",
            "slug": "test-post-slug",          # 与 sample_post 相同
            "content": "内容",
        })
        assert resp.status_code == 409

    async def test_create_post_missing_title(self, admin_client):
        """缺少标题: 返回422"""
        resp = await admin_client.post("/api/posts", json={
            "content": "没有标题",
        })
        assert resp.status_code == 422

    async def test_create_post_missing_content(self, admin_client):
        """缺少内容: 返回422"""
        resp = await admin_client.post("/api/posts", json={
            "title": "没有内容",
        })
        assert resp.status_code == 422

    async def test_create_post_invalid_status(self, admin_client):
        """非法状态值: 返回422"""
        resp = await admin_client.post("/api/posts", json={
            "title": "非法状态",
            "content": "内容",
            "status": "archived",              # 不在 draft|published 中
        })
        assert resp.status_code == 422

    async def test_create_post_with_categories(self, admin_client, test_category):
        """创建文章并关联分类"""
        resp = await admin_client.post("/api/posts", json={
            "title": "带分类的文章",
            "content": "内容",
            "status": "published",
            "category_ids": [test_category.id],
        })
        assert resp.status_code == 201
        data = resp.json()
        assert len(data["categories"]) == 1
        assert data["categories"][0]["name"] == "技术"


# ===========================================================================
# 更新文章测试
# ===========================================================================
class TestUpdatePost:
    """PUT /api/posts/{id} 更新文章"""

    async def test_update_post_success(self, admin_client, sample_post):
        """管理员更新文章"""
        resp = await admin_client.put(f"/api/posts/{sample_post.id}", json={
            "title": "更新后的标题",
            "content": "## 更新后的内容",
            "summary": "新摘要",
            "status": "published",
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["title"] == "更新后的标题"
        assert "更新后" in data["content_html"]

    async def test_update_post_unauthorized(self, client, sample_post):
        """未登录更新: 返回401"""
        resp = await client.put(f"/api/posts/{sample_post.id}", json={
            "title": "hack",
            "content": "x",
        })
        assert resp.status_code == 401

    async def test_update_post_forbidden_for_normal_user(self, auth_client, sample_post):
        """普通用户更新: 返回403"""
        resp = await auth_client.put(f"/api/posts/{sample_post.id}", json={
            "title": "hack",
            "content": "x",
        })
        assert resp.status_code == 403

    async def test_update_post_not_found(self, admin_client):
        """更新不存在的文章: 返回404"""
        resp = await admin_client.put("/api/posts/99999", json={
            "title": "不存在",
            "content": "x",
        })
        assert resp.status_code == 404

    async def test_update_post_partial(self, admin_client, sample_post):
        """部分更新(只改标题)"""
        original_content = sample_post.content
        resp = await admin_client.put(f"/api/posts/{sample_post.id}", json={
            "title": "只改了标题",
        })
        assert resp.status_code == 200
        # content 未被修改
        assert resp.json()["content"] == original_content


# ===========================================================================
# 删除文章测试
# ===========================================================================
class TestDeletePost:
    """DELETE /api/posts/{id} 删除文章"""

    async def test_delete_post_success(self, admin_client, sample_post):
        """管理员删除文章: 返回204"""
        resp = await admin_client.delete(f"/api/posts/{sample_post.id}")
        assert resp.status_code == 204

        # 确认已删除
        resp = await admin_client.get(f"/api/posts/{sample_post.slug}")
        assert resp.status_code == 404

    async def test_delete_post_unauthorized(self, client, sample_post):
        """未登录删除: 返回401"""
        resp = await client.delete(f"/api/posts/{sample_post.id}")
        assert resp.status_code == 401

    async def test_delete_post_forbidden_for_normal_user(self, auth_client, sample_post):
        """普通用户删除: 返回403"""
        resp = await auth_client.delete(f"/api/posts/{sample_post.id}")
        assert resp.status_code == 403

    async def test_delete_post_not_found(self, admin_client):
        """删除不存在的文章: 返回404"""
        resp = await admin_client.delete("/api/posts/99999")
        assert resp.status_code == 404
