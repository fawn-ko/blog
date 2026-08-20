"""
安全模块 Schemas — Anime Blog
安全扫描、日志、测试配置的请求/响应模型
"""
from datetime import datetime
from typing import Optional, List

from pydantic import BaseModel, ConfigDict, Field


class SecurityScanCreate(BaseModel):
    """创建扫描请求"""
    name: str = Field(..., min_length=1, max_length=200, description="扫描任务名称")
    scan_type: str = Field(
        default="full",
        description="扫描类型: full/sqli/xss/security_headers/auth/rate_limiter/file_upload"
    )
    target_url: str = Field(..., min_length=1, max_length=500, description="扫描目标URL")
    ai_model: Optional[str] = Field(default=None, description="AI模型名称(空则使用规则引擎)")
    config: Optional[dict] = Field(default=None, description="扫描配置")


class SecurityScanResponse(BaseModel):
    """扫描响应"""
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    scan_type: str
    status: str
    target_url: str
    config: Optional[str] = None
    result: Optional[str] = None
    vulnerabilities_found: int = 0
    risk_level: str = "low"
    ai_model: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    created_by: Optional[str] = None


class SecurityLogResponse(BaseModel):
    """安全日志响应"""
    model_config = ConfigDict(from_attributes=True)

    id: int
    log_type: str
    severity: str
    title: str
    description: Optional[str] = None
    attack_vector: Optional[str] = None
    payload: Optional[str] = None
    target_endpoint: Optional[str] = None
    response: Optional[str] = None
    mitigation: Optional[str] = None
    verification: Optional[str] = None
    scan_id: Optional[int] = None
    source_ip: Optional[str] = None
    user_agent: Optional[str] = None
    resolved: bool = False
    resolved_at: Optional[datetime] = None
    resolved_by: Optional[str] = None
    created_at: Optional[datetime] = None


class SecurityLogListResponse(BaseModel):
    """安全日志列表响应"""
    items: List[SecurityLogResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class SecurityScanListResponse(BaseModel):
    """扫描列表响应"""
    items: List[SecurityScanResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class FixRequest(BaseModel):
    """请求修复安全日志"""
    log_ids: List[int] = Field(..., min_length=1, description="要修复的日志ID列表")
    confirm_fix: bool = Field(default=False, description="管理员是否确认应用修复")


class VerifyRequest(BaseModel):
    """请求验证修复效果"""
    log_ids: List[int] = Field(..., min_length=1, description="要验证的日志ID列表")


class VerifyResultItem(BaseModel):
    """单条验证结果"""
    id: int
    verified: bool
    message: str


class VerifyResponse(BaseModel):
    """验证响应"""
    verified: int
    results: List[VerifyResultItem]


class AiConfigResponse(BaseModel):
    """AI模型配置响应"""
    provider: str = "deepseek"
    model: str = ""
    api_base: str = ""
    available_models: List[dict] = []


class SecurityDashboardResponse(BaseModel):
    """安全仪表盘数据"""
    total_scans: int
    total_vulnerabilities: int
    critical_count: int
    high_count: int
    medium_count: int
    low_count: int
    unresolved_count: int
    recent_logs: List[SecurityLogResponse]
    scan_history: List[SecurityScanResponse]


class FullScanRequest(BaseModel):
    """全量扫描请求"""
    ai_model: Optional[str] = Field(default=None, description="AI模型名称")


class FullScanResponse(BaseModel):
    """全量扫描响应"""
    scan_id: int
    status: str
    risk_level: str
    vulnerabilities_found: int
    total_tests: int
    new_unresolved: int
    summary: dict
    ai_model_used: Optional[str] = None
    ai_analysis: Optional[dict] = None
    ai_fix_suggestions: Optional[dict] = None
    vulnerability_logs: List[SecurityLogResponse] = []


# ---------- AI 配置 Schema ----------

class AiConfigUpdateRequest(BaseModel):
    """更新 AI 配置请求"""
    api_key: Optional[str] = Field(default=None, description="API Key")
    api_base: Optional[str] = Field(default=None, description="API 地址")
    model: Optional[str] = Field(default=None, description="默认模型名称")


class AiConfigUpdateResponse(BaseModel):
    """更新 AI 配置响应"""
    success: bool
    message: str


# ---------- AI 一键闭环修复 Schema ----------

class AutoFixStepResult(BaseModel):
    """自动修复流程中每个步骤的结果"""
    step: str
    status: str
    message: str
    duration_ms: int = 0


class AutoFixResponse(BaseModel):
    """AI 一键闭环扫描-修复-验证响应"""
    # 扫描结果
    scan_id: int
    scan_status: str
    risk_level: str
    vulnerabilities_found: int
    total_tests: int
    # AI 分析
    ai_model_used: Optional[str] = None
    ai_analysis: Optional[dict] = None
    ai_fix_suggestions: Optional[dict] = None
    # 修复结果
    fix_applied: int = 0
    fix_failed: int = 0
    # 验证结果
    verify_passed: int = 0
    verify_failed: int = 0
    # 步骤详情
    steps: List[AutoFixStepResult] = []
    # 漏洞日志(含修复状态)
    vulnerability_logs: List[SecurityLogResponse] = []
    # 快照信息
    snapshot_id: Optional[int] = None
    # 总体评估
    summary: dict = {}
    workflow_completed: bool = False


# ---------- 快照 Schema ----------

class SnapshotResponse(BaseModel):
    """快照响应"""
    id: int
    name: str
    description: Optional[str] = None
    snapshot_type: str
    file_path: str
    file_size: int = 0
    checksum: Optional[str] = None
    status: str
    is_auto: bool = False
    created_by: Optional[str] = None
    created_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    restored_at: Optional[datetime] = None
    restored_by: Optional[str] = None
    metadata: Optional[dict] = None


class SnapshotCreateRequest(BaseModel):
    """创建快照请求"""
    name: str = Field(..., min_length=1, max_length=200, description="快照名称")
    description: Optional[str] = Field(default=None, description="快照描述")
    snapshot_type: str = Field(default="manual", description="快照类型:manual/scan_fix/scheduled")


class SnapshotListResponse(BaseModel):
    """快照列表响应"""
    items: List[SnapshotResponse]
    total: int


class SnapshotRestoreRequest(BaseModel):
    """回滚快照请求"""
    snapshot_id: int = Field(..., description="要回滚的快照 ID")
    confirm: bool = Field(default=False, description="管理员是否确认回滚")


class SnapshotRestoreResponse(BaseModel):
    """回滚快照响应"""
    success: bool
    message: str
    restored: bool


class SnapshotDeleteResponse(BaseModel):
    """删除快照响应"""
    success: bool
    message: str


class SnapshotConfigResponse(BaseModel):
    """快照配置响应"""
    snapshot_dir: str
    max_snapshots: int
    current_count: int
    retention_days: int = 7


class SnapshotTestResult(BaseModel):
    """测试结果"""
    passed: int
    failed: int
    details: List[dict] = []
