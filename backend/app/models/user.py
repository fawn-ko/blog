"""
用户模型 — Anime Blog
存储用户账号信息,支持 RBAC 角色(管理员/普通用户)

【文件功能描述】
对应数据库表 users,存储用户账号、密码哈希、个人资料、角色与状态、
登录时间/IP 等信息,是系统认证与授权的核心实体。

【依赖关系】
- 依赖:datetime 标准库;sqlalchemy 列类型/ORM 映射;app.database.Base 基类。
- 被引用:app/api/auth.py(登录/注册)、app/api/admin.py(用户管理)、
  app/api/deps.py(当前用户依赖注入)、app/services/init_admin.py(初始化管理员),
  并被 Post/Comment/LoginLog/AuditLog/SiteSetting/Plugin 通过外键反向关联。

【在整体架构中的作用】
数据持久层实体,供路由/服务层完成用户 CRUD、身份验证与权限校验,
同时作为文章、评论、日志等多张表的外键来源。
"""
from datetime import datetime  # 日期时间类型

from sqlalchemy import String, Text, DateTime, Boolean, func  # SQLAlchemy 列类型及数据库函数
from sqlalchemy.orm import Mapped, mapped_column, relationship  # ORM 映射与关系定义

from app.database import Base  # 数据库基类


class User(Base):
    """用户表(users):存储账号、密码哈希、资料、角色与登录信息,系统认证授权核心实体"""

    __tablename__ = "users"  # 数据库表名

    # ---------- 主键 ----------
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)  # 主键,自增ID

    # ---------- 账号信息 ----------
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True, comment="用户名")  # 用户名,唯一,加索引
    email: Mapped[str] = mapped_column(String(100), unique=True, index=True, comment="邮箱")  # 邮箱,唯一,加索引
    hashed_password: Mapped[str] = mapped_column(String(255), comment="密码哈希")  # 加密后的密码

    # ---------- 个人资料 ----------
    nickname: Mapped[str] = mapped_column(String(50), nullable=True, comment="昵称")  # 昵称,可空
    avatar: Mapped[str] = mapped_column(String(500), nullable=True, comment="头像URL")  # 头像URL地址,可空
    bio: Mapped[str] = mapped_column(Text, nullable=True, comment="个人简介")  # 个人简介文本,可空

    # ---------- 角色与状态 ----------
    role: Mapped[str] = mapped_column(  # 用户角色
        String(20), default="user", comment="角色: admin/user"  # 默认为普通用户
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, comment="是否激活")  # 账号是否启用

    # ---------- 时间戳 ----------
    created_at: Mapped[datetime] = mapped_column(  # 注册时间
        DateTime, server_default=func.now(), comment="注册时间"  # 数据库服务器默认当前时间
    )
    updated_at: Mapped[datetime] = mapped_column(  # 更新时间
        DateTime, server_default=func.now(), onupdate=func.now(), comment="更新时间"  # 自动更新
    )

    # ---------- 登录信息(由登录端点更新) ----------
    last_login: Mapped[datetime] = mapped_column(  # 最后登录时间
        DateTime, nullable=True, comment="最后登录时间"  # 可空,首次登录前为空
    )
    last_login_ip: Mapped[str] = mapped_column(  # 最后登录IP
        String(64), nullable=True, comment="最后登录IP"  # 支持IPv6的64位IP
    )

    # ---------- 关联关系 ----------
    posts = relationship("Post", back_populates="author", lazy="selectin")  # 用户发表的文章
    comments = relationship("Comment", back_populates="user", lazy="selectin")  # 用户发表的评论
    # noload: 默认不加载登录日志,避免拖累用户查询(需要时显式 selectinload)
    login_logs = relationship("LoginLog", back_populates="user", lazy="noload")  # 用户的登录日志

    def __repr__(self):  # 调试友好的字符串表示
        return f"<User {self.username}>"  # 返回用户名标识,便于调试日志输出