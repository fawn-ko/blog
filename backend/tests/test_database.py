"""
数据库操作单元测试 — 直接测试 ORM 模型 CRUD 与关联关系
不经过 HTTP 层,直接操作数据库会话,验证模型行为
"""
import pytest
from sqlalchemy import select, func

from app.models.user import User
from app.models.post import Post
from app.models.comment import Comment
from app.models.category import Category
from app.models.tag import Tag
from app.core.security import hash_password


# ===========================================================================
# User 模型测试
# ===========================================================================
class TestUserModel:
    """用户模型数据库操作"""

    async def test_create_user(self, db_session):
        """创建用户并查询"""
        user = User(
            username="dbuser",
            email="db@example.com",
            hashed_password=hash_password("pass1234"),
            role="user",
        )
        db_session.add(user)
        await db_session.commit()

        # 查询验证
        result = await db_session.execute(select(User).where(User.username == "dbuser"))
        found = result.scalar_one()
        assert found.id is not None
        assert found.email == "db@example.com"
        assert found.is_active is True             # 默认值
        assert found.created_at is not None         # 自动生成时间

    async def test_user_unique_username(self, db_session, test_user):
        """用户名唯一约束"""
        from sqlalchemy.exc import IntegrityError
        dup = User(
            username="testuser",                    # 与 test_user 相同
            email="other@example.com",
            hashed_password="x",
        )
        db_session.add(dup)
        with pytest.raises(IntegrityError):
            await db_session.commit()

    async def test_user_unique_email(self, db_session, test_user):
        """邮箱唯一约束"""
        from sqlalchemy.exc import IntegrityError
        dup = User(
            username="other",
            email="test@example.com",               # 与 test_user 相同
            hashed_password="x",
        )
        db_session.add(dup)
        with pytest.raises(IntegrityError):
            await db_session.commit()

    async def test_user_default_role(self, db_session):
        """默认角色为 user"""
        user = User(
            username="rolecheck",
            email="role@example.com",
            hashed_password="x",
        )
        db_session.add(user)
        await db_session.commit()
        await db_session.refresh(user)
        assert user.role == "user"


# ===========================================================================
# Post 模型测试
# ===========================================================================
class TestPostModel:
    """文章模型数据库操作"""

    async def test_create_post(self, db_session, admin_user):
        """创建文章"""
        post = Post(
            title="DB测试文章",
            slug="db-test-post",
            content="正文",
            status="published",
            author_id=admin_user.id,
        )
        db_session.add(post)
        await db_session.commit()
        await db_session.refresh(post)

        assert post.id is not None
        assert post.views == 0                      # 默认浏览量
        assert post.likes == 0                      # 默认点赞数
        assert post.is_pinned is False              # 默认不置顶

    async def test_post_author_relationship(self, db_session, admin_user):
        """文章-作者关联关系"""
        post = Post(
            title="关联测试",
            slug="rel-test",
            content="x",
            status="published",
            author_id=admin_user.id,
        )
        db_session.add(post)
        await db_session.commit()
        await db_session.refresh(post)

        # 通过文章访问作者
        assert post.author is not None
        assert post.author.id == admin_user.id
        assert post.author.username == "admin"

    async def test_post_cascade_delete_comments(self, db_session, admin_user):
        """删除文章时级联删除评论"""
        post = Post(
            title="级联测试",
            slug="cascade-test",
            content="x",
            status="published",
            author_id=admin_user.id,
        )
        db_session.add(post)
        await db_session.commit()
        await db_session.refresh(post)

        comment = Comment(
            post_id=post.id,
            user_id=admin_user.id,
            content="评论",
        )
        db_session.add(comment)
        await db_session.commit()

        # 删除文章
        await db_session.delete(post)
        await db_session.commit()

        # 评论应被级联删除
        result = await db_session.execute(
            select(Comment).where(Comment.post_id == post.id)
        )
        assert result.scalar_one_or_none() is None

    async def test_count_published_posts(self, db_session, admin_user):
        """统计已发布文章数量"""
        for i in range(3):
            db_session.add(Post(
                title=f"已发布{i}", slug=f"pub-{i}",
                content="x", status="published", author_id=admin_user.id,
            ))
        db_session.add(Post(
            title="草稿", slug="draft-1",
            content="x", status="draft", author_id=admin_user.id,
        ))
        await db_session.commit()

        count = await db_session.scalar(
            select(func.count(Post.id)).where(Post.status == "published")
        )
        assert count == 3                            # 3篇已发布


# ===========================================================================
# Comment 模型测试
# ===========================================================================
class TestCommentModel:
    """评论模型数据库操作"""

    async def test_create_comment(self, db_session, sample_post, test_user):
        """创建评论"""
        comment = Comment(
            post_id=sample_post.id,
            user_id=test_user.id,
            content="数据库评论",
        )
        db_session.add(comment)
        await db_session.commit()
        await db_session.refresh(comment)

        assert comment.id is not None
        assert comment.status == "approved"         # 默认状态
        assert comment.parent_id is None            # 顶级评论

    async def test_comment_self_reference(self, db_session, sample_post, test_user):
        """评论自引用(多级回复)"""
        # 父评论
        parent = Comment(
            post_id=sample_post.id,
            user_id=test_user.id,
            content="父评论",
        )
        db_session.add(parent)
        await db_session.commit()
        await db_session.refresh(parent)

        # 子回复
        reply = Comment(
            post_id=sample_post.id,
            user_id=test_user.id,
            parent_id=parent.id,
            content="子回复",
        )
        db_session.add(reply)
        await db_session.commit()
        await db_session.refresh(parent)

        # 验证关联
        assert len(parent.replies) == 1
        assert parent.replies[0].content == "子回复"
        assert reply.parent.id == parent.id

    async def test_comment_user_relationship(self, db_session, sample_post, test_user):
        """评论-用户关联"""
        comment = Comment(
            post_id=sample_post.id,
            user_id=test_user.id,
            content="关联测试",
        )
        db_session.add(comment)
        await db_session.commit()
        await db_session.refresh(comment)

        assert comment.user is not None
        assert comment.user.id == test_user.id
        assert comment.post is not None
        assert comment.post.id == sample_post.id


# ===========================================================================
# Category / Tag 多对多关系测试
# ===========================================================================
class TestManyToMany:
    """分类和标签的多对多关系"""

    async def test_post_category_association(self, db_session, admin_user, test_category):
        """文章关联分类"""
        post = Post(
            title="分类关联",
            slug="cat-assoc",
            content="x",
            status="published",
            author_id=admin_user.id,
        )
        post.categories.append(test_category)
        db_session.add(post)
        await db_session.commit()
        await db_session.refresh(post)

        assert len(post.categories) == 1
        assert post.categories[0].name == "技术"

    async def test_post_tag_association(self, db_session, admin_user, test_tag):
        """文章关联标签"""
        post = Post(
            title="标签关联",
            slug="tag-assoc",
            content="x",
            status="published",
            author_id=admin_user.id,
        )
        post.tags.append(test_tag)
        db_session.add(post)
        await db_session.commit()
        await db_session.refresh(post)

        assert len(post.tags) == 1
        assert post.tags[0].name == "Python"

    async def test_post_multiple_categories(self, db_session, admin_user):
        """一篇文章关联多个分类"""
        cat1 = Category(name="前端", slug="frontend")
        cat2 = Category(name="后端", slug="backend")
        db_session.add_all([cat1, cat2])
        await db_session.commit()

        post = Post(
            title="多分类",
            slug="multi-cat",
            content="x",
            status="published",
            author_id=admin_user.id,
        )
        post.categories.extend([cat1, cat2])
        db_session.add(post)
        await db_session.commit()
        await db_session.refresh(post)

        assert len(post.categories) == 2

    async def test_category_post_back_populates(self, db_session, admin_user, test_category):
        """分类反向关联文章"""
        post = Post(
            title="反向关联",
            slug="back-pop",
            content="x",
            status="published",
            author_id=admin_user.id,
        )
        post.categories.append(test_category)
        db_session.add(post)
        await db_session.commit()
        await db_session.refresh(test_category)

        assert len(test_category.posts) == 1
        assert test_category.posts[0].title == "反向关联"

    async def test_remove_category_does_not_delete_post(self, db_session, admin_user, test_category):
        """删除分类不影响文章(只解除关联)"""
        post = Post(
            title="解关联",
            slug="disassoc",
            content="x",
            status="published",
            author_id=admin_user.id,
        )
        post.categories.append(test_category)
        db_session.add(post)
        await db_session.commit()

        # 删除分类
        await db_session.delete(test_category)
        await db_session.commit()
        await db_session.refresh(post)

        # 文章仍存在,分类关联已解除
        assert post.id is not None
        assert len(post.categories) == 0
