"""
登录日志模型 — Anime Blog
记录所有用户的登录尝试(成功/失败),含 IP、UA、时间,便于安全审计与活跃用户统计
"""
from datetime import datetime  # 日期时间类型

from sqlalchemy import String, Text, DateTime, Boolean, ForeignKey, func  # SQLAlchemy 列类型及外键
from sqlalchemy.orm import Mapped, mapped_column, relationship  # ORM 映射与关系定义

from app.database import Base  # 数据库基类


class LoginLog(Base):
    """登录日志表"""

    __tablename__ = "login_logs"  # 数据库表名

    # ---------- 主键 ----------
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)  # 主键,自增ID

    # ---------- 关联用户(用户不存在时为空,如用错用户名尝试登录) ----------
    user_id: Mapped[int] = mapped_column(  # 用户外键
        ForeignKey("users.id", ondelete="SET NULL"),  # 置空删除
        nullable=True,  # 可空(用户不存在时)
        index=True,  # 加索引
        comment="用户ID(用户不存在时为空)",  # 说明
    )

    # ---------- 登录凭据快照 ----------
    username: Mapped[str] = mapped_column(  # 尝试登录的用户名
        String(50), index=True, comment="尝试登录的用户名(便于查无此号场景)"  # 加索引便于排查
    )

    # ---------- 客户端信息 ----------
    ip: Mapped[str] = mapped_column(String(64), index=True, comment="客户端IP")  # 登录来源IP,支持IPv6
    user_agent: Mapped[str] = mapped_column(  # 浏览器UA
        String(500), nullable=True, comment="User-Agent"  # 可空
    )

    # ---------- 登录结果 ----------
    login_time: Mapped[datetime] = mapped_column(  # 登录时间
        DateTime, server_default=func.now(), index=True, comment="登录时间"  # 加索引便于统计
    )
    success: Mapped[bool] = mapped_column(  # 是否成功
        Boolean, default=False, index=True, comment="是否成功"  # 加索引便于筛选
    )
    failure_reason: Mapped[str] = mapped_column(  # 失败原因
        String(100), nullable=True,
        comment="失败原因: user_not_found/wrong_password/disabled/rate_limited",  # 具体失败类型
    )

    # ---------- 关联关系 ----------
    user = relationship("User", back_populates="login_logs", lazy="noload")  # 登录用户(默认不加载)

    def __repr__(self):  # 调试友好的字符串表示
        return f"<LoginLog {self.username} success={self.success} ip={self.ip}>"