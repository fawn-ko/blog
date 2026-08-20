"""
操作审计日志模型 — Anime Blog
记录管理员及登录用户的写操作(POST/PUT/PATCH/DELETE),含操作人、模块、目标、IP、状态码
由审计中间件(app/middleware/audit.py)自动写入
"""
from datetime import datetime  # 日期时间类型

from sqlalchemy import String, Text, DateTime, Integer, ForeignKey, func  # SQLAlchemy 列类型及外键
from sqlalchemy.orm import Mapped, mapped_column, relationship  # ORM 映射与关系定义

from app.database import Base  # 数据库基类


class AuditLog(Base):
    """操作审计日志表"""

    __tablename__ = "audit_logs"  # 数据库表名

    # ---------- 主键 ----------
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)  # 主键,自增ID

    # ---------- 操作人(未登录写操作为空,如未授权尝试) ----------
    operator_id: Mapped[int] = mapped_column(  # 操作人外键
        ForeignKey("users.id", ondelete="SET NULL"),  # 置空删除
        nullable=True,  # 可空(未登录操作)
        index=True,  # 加索引
        comment="操作人ID",  # 说明
    )
    operator_username: Mapped[str] = mapped_column(  # 操作人用户名快照
        String(50), index=True, comment="操作人用户名快照"  # 即使账号被删也能追溯
    )

    # ---------- 操作内容 ----------
    action: Mapped[str] = mapped_column(  # 操作动作
        String(20), index=True, comment="动作: CREATE/UPDATE/DELETE"  # 加索引便于筛选
    )
    module: Mapped[str] = mapped_column(  # 操作模块
        String(50), index=True,  # 加索引
        comment="模块: posts/comments/categories/tags/users/settings",  # 模块名称
    )
    target_type: Mapped[str] = mapped_column(  # 资源类型
        String(50), comment="资源类型: Post/Comment/User 等"  # 资源所属模型
    )
    target_id: Mapped[str] = mapped_column(  # 资源主键
        String(64), nullable=True, comment="资源主键(字符串以兼容UUID)"  # 字符串兼容各种ID
    )
    detail: Mapped[str] = mapped_column(  # 操作详情
        Text, nullable=True,
        comment="详情JSON: 路径参数+查询参数(不记录请求体,避免敏感信息泄露)",
    )

    # ---------- 客户端信息 ----------
    ip: Mapped[str] = mapped_column(String(64), comment="客户端IP")  # 操作来源IP,支持IPv6
    user_agent: Mapped[str] = mapped_column(  # 浏览器UA
        String(500), nullable=True, comment="User-Agent"  # 可空
    )

    # ---------- 响应结果 ----------
    status_code: Mapped[int] = mapped_column(  # 响应状态码
        Integer, comment="响应状态码(含403/422/500,便于审计失败操作)"  # 成功/失败/拒绝均记录
    )

    # ---------- 时间戳 ----------
    created_at: Mapped[datetime] = mapped_column(  # 操作时间
        DateTime, server_default=func.now(), index=True, comment="操作时间"  # 加索引便于查询
    )

    # ---------- 关联关系 ----------
    operator = relationship("User", lazy="noload")  # 操作人(默认不加载)

    def __repr__(self):  # 调试友好的字符串表示
        return f"<AuditLog {self.action} {self.module} by={self.operator_username} status={self.status_code}>"