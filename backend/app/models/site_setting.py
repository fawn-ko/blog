"""
站点设置模型 — Anime Blog
KV 结构存储运行时可改的站点配置(站名/看板娘开关等),DB 为准 + Redis 缓存加速
"""
from datetime import datetime  # 日期时间类型

from sqlalchemy import String, Text, DateTime, ForeignKey, func  # SQLAlchemy 列类型及外键
from sqlalchemy.orm import Mapped, mapped_column  # ORM 映射(此模型无关联关系)

from app.database import Base  # 数据库基类


class SiteSetting(Base):
    """站点设置表(KV 结构)"""

    __tablename__ = "site_settings"  # 数据库表名

    # ---------- 主键 ----------
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)  # 主键,自增ID

    # ---------- 键值 ----------
    key: Mapped[str] = mapped_column(  # 设置键
        String(100), unique=True, index=True,  # 唯一,加索引
        comment="设置键: site_name/mascot_enabled/mascot_name 等",  # 键名说明
    )
    value: Mapped[str] = mapped_column(Text, comment="值(JSON 字符串)")  # 设置值,JSON字符串存储

    # ---------- 元信息 ----------
    description: Mapped[str] = mapped_column(  # 设置说明
        String(200), nullable=True, comment="说明"  # 可空的描述文本
    )
    updated_at: Mapped[datetime] = mapped_column(  # 更新时间
        DateTime, server_default=func.now(), onupdate=func.now(), comment="更新时间"  # 自动更新
    )
    updated_by: Mapped[int] = mapped_column(  # 更新人外键
        ForeignKey("users.id", ondelete="SET NULL"),  # 置空删除
        nullable=True,  # 可空
        comment="更新人ID",  # 说明
    )

    def __repr__(self):  # 调试友好的字符串表示
        return f"<SiteSetting {self.key}={self.value}>"