"""
安全扫描模型 — Anime Blog
记录 AI 安全扫描任务的配置、状态和结果
"""
from datetime import datetime

from sqlalchemy import String, Text, DateTime, Integer, Boolean, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SecurityScan(Base):
    """安全扫描任务表"""

    __tablename__ = "security_scans"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), comment="扫描任务名称")
    scan_type: Mapped[str] = mapped_column(
        String(50), index=True, comment="扫描类型: full/sqli/xss/security_headers/auth"
    )
    status: Mapped[str] = mapped_column(
        String(20), default="pending", index=True,
        comment="状态: pending/running/completed/failed"
    )
    target_url: Mapped[str] = mapped_column(String(500), comment="扫描目标URL")
    config: Mapped[str] = mapped_column(Text, nullable=True, comment="扫描配置JSON")
    result: Mapped[str] = mapped_column(Text, nullable=True, comment="扫描结果JSON")
    vulnerabilities_found: Mapped[int] = mapped_column(
        Integer, default=0, comment="发现的漏洞数量"
    )
    risk_level: Mapped[str] = mapped_column(
        String(20), default="low", index=True,
        comment="风险等级: low/medium/high/critical"
    )
    ai_model: Mapped[str] = mapped_column(
        String(100), nullable=True,
        comment="使用的AI模型(空则使用规则引擎)"
    )
    started_at: Mapped[datetime] = mapped_column(DateTime, nullable=True, comment="开始时间")
    completed_at: Mapped[datetime] = mapped_column(DateTime, nullable=True, comment="完成时间")
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), index=True, comment="创建时间"
    )
    created_by: Mapped[str] = mapped_column(String(50), nullable=True, comment="创建人")

    def __repr__(self):
        return f"<SecurityScan {self.name} status={self.status} risk={self.risk_level}>"
