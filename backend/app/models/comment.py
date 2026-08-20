"""
评论模型 — Anime Blog
支持多级评论(自引用),已净化内容防 XSS
"""
from datetime import datetime  # 日期时间类型

from sqlalchemy import String, Text, DateTime, ForeignKey, func  # SQLAlchemy 列类型及外键
from sqlalchemy.orm import Mapped, mapped_column, relationship  # ORM 映射与关系定义

from app.database import Base  # 数据库基类


class Comment(Base):
    """评论表"""

    __tablename__ = "comments"  # 数据库表名

    # ---------- 主键 ----------
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)  # 主键,自增ID

    # ---------- 关联文章与用户 ----------
    post_id: Mapped[int] = mapped_column(  # 外键关联文章表
        ForeignKey("posts.id", ondelete="CASCADE"), index=True, comment="文章ID"  # 级联删除
    )
    user_id: Mapped[int] = mapped_column(  # 外键关联用户表
        ForeignKey("users.id", ondelete="CASCADE"), index=True, comment="评论者ID"  # 级联删除
    )

    # ---------- 父评论(支持多级回复) ----------
    parent_id: Mapped[int] = mapped_column(  # 自引用外键
        ForeignKey("comments.id", ondelete="CASCADE"),  # 级联删除
        nullable=True,  # 顶级评论为空
        index=True,  # 加索引
        comment="父评论ID(顶级评论为空)",  # 说明
    )

    # ---------- 评论内容 ----------
    content: Mapped[str] = mapped_column(Text, comment="评论内容(已净化)")  # 评论正文,已做XSS净化
    status: Mapped[str] = mapped_column(  # 评论状态
        String(20), default="approved", comment="状态: pending/approved/spam"  # 待审核/已通过/垃圾
    )

    # ---------- 时间戳 ----------
    created_at: Mapped[datetime] = mapped_column(  # 评论时间
        DateTime, server_default=func.now(), index=True, comment="评论时间"  # 加索引便于排序
    )

    # ---------- 关联关系 ----------
    post = relationship("Post", back_populates="comments")  # 所属文章
    user = relationship("User", back_populates="comments")  # 评论者
    # 自引用: 子评论
    replies = relationship(  # 子回复列表
        "Comment",
        back_populates="parent",
        lazy="selectin",
        cascade="all, delete-orphan",  # 级联删除孤立回复
    )
    parent = relationship(  # 父评论
        "Comment", back_populates="replies", remote_side=[id]  # 远程侧为自身ID
    )

    def __repr__(self):  # 调试友好的字符串表示
        return f"<Comment {self.id} on Post {self.post_id}>"