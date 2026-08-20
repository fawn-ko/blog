"""
分类模型 — Anime Blog
文章与分类为多对多关系
"""
from datetime import datetime  # 日期时间类型

from sqlalchemy import String, DateTime, ForeignKey, Table, Column, func  # SQLAlchemy 列类型及关联表
from sqlalchemy.orm import Mapped, mapped_column, relationship  # ORM 映射与关系定义

from app.database import Base  # 数据库基类


# ---------- 文章-分类 多对多关联表 ----------
post_categories = Table(  # 多对多中间表
    "post_categories",  # 表名
    Base.metadata,  # 元数据
    Column("post_id", ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True),  # 文章外键,级联删除
    Column("category_id", ForeignKey("categories.id", ondelete="CASCADE"), primary_key=True),  # 分类外键,级联删除
)


class Category(Base):
    """分类表"""

    __tablename__ = "categories"  # 数据库表名

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)  # 主键,自增ID
    name: Mapped[str] = mapped_column(String(50), unique=True, comment="分类名")  # 分类名称,唯一
    slug: Mapped[str] = mapped_column(String(50), unique=True, index=True, comment="URL标识")  # URL友好标识,唯一
    description: Mapped[str] = mapped_column(String(200), nullable=True, comment="分类描述")  # 分类描述,可空
    created_at: Mapped[datetime] = mapped_column(  # 创建时间
        DateTime, server_default=func.now(), comment="创建时间"  # 数据库服务器默认当前时间
    )

    # 关联文章
    posts = relationship(  # 分类下的文章列表
        "Post", secondary=post_categories, back_populates="categories", lazy="selectin"  # 通过中间表关联
    )

    def __repr__(self):  # 调试友好的字符串表示
        return f"<Category {self.name}>"