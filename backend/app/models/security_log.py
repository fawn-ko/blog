"""
安全日志模型 — Anime Blog
记录所有安全相关事件:攻击尝试、漏洞修复、扫描结果等
"""
from datetime import datetime

from sqlalchemy import String, Text, DateTime, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SecurityLog(Base):
    """安全日志表 - 存储安全事件和攻击日志"""

    __tablename__ = "security_logs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    log_type: Mapped[str] = mapped_column(
        String(50), index=True,
        comment="日志类型: attack_detected/vulnerability_found/fix_applied/scan_completed"
    )
    severity: Mapped[str] = mapped_column(
        String(20), index=True,
        comment="严重程度: low/medium/high/critical"
    )
    title: Mapped[str] = mapped_column(String(300), comment="日志标题")
    description: Mapped[str] = mapped_column(Text, nullable=True, comment="详细描述")
    attack_vector: Mapped[str] = mapped_column(Text, nullable=True, comment="攻击方式/技术")
    payload: Mapped[str] = mapped_column(Text, nullable=True, comment="攻击载荷")
    target_endpoint: Mapped[str] = mapped_column(String(200), nullable=True, comment="目标端点")
    response: Mapped[str] = mapped_column(Text, nullable=True, comment="服务器响应")
    mitigation: Mapped[str] = mapped_column(Text, nullable=True, comment="修复措施")
    verification: Mapped[str] = mapped_column(Text, nullable=True, comment="验证结果")
    scan_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True, comment="关联扫描ID")
    source_ip: Mapped[str] = mapped_column(String(64), nullable=True, comment="来源IP")
    user_agent: Mapped[str] = mapped_column(String(500), nullable=True, comment="User-Agent")
    resolved: Mapped[bool] = mapped_column(default=False, index=True, comment="是否已修复")
    resolved_at: Mapped[datetime] = mapped_column(DateTime, nullable=True, comment="修复时间")
    resolved_by: Mapped[str] = mapped_column(String(50), nullable=True, comment="修复人")
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), index=True, comment="创建时间戳"
    )

    def __repr__(self):
        return f"<SecurityLog {self.log_type} severity={self.severity} resolved={self.resolved}>"
