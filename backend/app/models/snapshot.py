"""
快照模型 — Anime Blog
记录系统快照，用于安全修复前的状态备份和回滚
"""
from datetime import datetime

from sqlalchemy import String, DateTime, Text, Integer, Boolean
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Snapshot(Base):
    """系统快照表 - 保存数据库和关键文件的备份"""

    __tablename__ = "snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, comment="快照名称")
    description: Mapped[str] = mapped_column(Text, nullable=True, comment="快照描述")
    snapshot_type: Mapped[str] = mapped_column(String(50), nullable=False, default="manual", comment="快照类型:manual/scan_fix/scheduled")
    file_path: Mapped[str] = mapped_column(String(500), nullable=False, comment="快照文件路径")
    file_size: Mapped[int] = mapped_column(Integer, default=0, comment="文件大小(字节)")
    checksum: Mapped[str] = mapped_column(String(64), nullable=True, comment="文件校验和(SHA256)")
    status: Mapped[str] = mapped_column(String(20), default="completed", comment="状态:completed/failed/corrupted")
    is_auto: Mapped[bool] = mapped_column(Boolean, default=False, comment="是否为自动快照")
    created_by: Mapped[str] = mapped_column(String(100), nullable=True, comment="创建人")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, comment="创建时间")
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=True, comment="过期时间,到期自动删除")
    restored_at: Mapped[datetime] = mapped_column(DateTime, nullable=True, comment="最近一次回滚时间")
    restored_by: Mapped[str] = mapped_column(String(100), nullable=True, comment="最近一次回滚操作人")
    metadata_json: Mapped[str] = mapped_column(Text, nullable=True, comment="额外元数据(JSON)")
