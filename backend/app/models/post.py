"""
文章模型 — Anime Blog
存储博客文章,支持 Markdown 内容、分类、标签、浏览量
"""
from datetime import datetime  # 日期时间类型

from sqlalchemy import String, Text, DateTime, Integer, Boolean, ForeignKey, func  # SQLAlchemy 列类型及外键
from sqlalchemy.orm import Mapped, mapped_column, relationship  # ORM 映射与关系定义

from app.database import Base  # 数据库基类


class Post(Base):
    """文章表"""

    __tablename__ = "posts"  # 数据库表名

    # ---------- 主键 ----------
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)  # 主键,自增ID

    # ---------- 作者 ----------
    author_id: Mapped[int] = mapped_column(  # 外键关联用户表
        ForeignKey("users.id", ondelete="CASCADE"), index=True, comment="作者ID"  # 级联删除
    )

    # ---------- 文章内容 ----------
    title: Mapped[str] = mapped_column(String(200), comment="标题")  # 文章标题,最多200字
    slug: Mapped[str] = mapped_column(  # URL友好的标识符
        String(200), unique=True, index=True, comment="URL友好的标识符"  # 唯一,加索引
    )
    summary: Mapped[str] = mapped_column(String(500), nullable=True, comment="摘要")  # 文章摘要,可空
    content: Mapped[str] = mapped_column(Text, comment="Markdown正文")  # Markdown 格式正文
    content_html: Mapped[str] = mapped_column(Text, nullable=True, comment="渲染后的HTML")  # 已渲染的HTML内容,可空

    # ---------- 封面与状态 ----------
    cover: Mapped[str] = mapped_column(String(500), nullable=True, comment="封面图URL")  # 封面图地址,可空
    status: Mapped[str] = mapped_column(  # 文章状态
        String(20), default="published", comment="状态: draft/published"  # 草稿或已发布
    )
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False, comment="是否置顶")  # 是否置顶显示

    # ---------- 统计 ----------
    views: Mapped[int] = mapped_column(Integer, default=0, comment="浏览量")  # 浏览次数
    likes: Mapped[int] = mapped_column(Integer, default=0, comment="点赞数")  # 点赞数量

    # ---------- 时间戳 ----------
    created_at: Mapped[datetime] = mapped_column(  # 创建时间
        DateTime, server_default=func.now(), index=True, comment="创建时间"  # 加索引便于排序
    )
    updated_at: Mapped[datetime] = mapped_column(  # 更新时间
        DateTime, server_default=func.now(), onupdate=func.now(), comment="更新时间"  # 自动更新
    )

    # ---------- 关联关系 ----------
    author = relationship("User", back_populates="posts", lazy="selectin")  # 文章作者
    comments = relationship(  # 文章的评论列表
        "Comment", back_populates="post", lazy="selectin", cascade="all, delete-orphan"  # 级联删除孤立评论
    )
    categories = relationship(  # 文章所属分类(多对多)
        "Category", secondary="post_categories", back_populates="posts", lazy="selectin"  # 通过中间表关联
    )
    tags = relationship(  # 文章标签(多对多)
        "Tag", secondary="post_tags", back_populates="posts", lazy="selectin"  # 通过中间表关联
    )

    def __repr__(self):  # 调试友好的字符串表示
        return f"<Post {self.slug}>"