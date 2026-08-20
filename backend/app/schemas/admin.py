"""
管理员相关数据模型 — 请求与响应结构
供 /api/admin/* 路由使用
"""
from datetime import datetime  # 日期时间类型
from typing import Optional, Generic, TypeVar  # 可选类型、泛型、类型变量

from pydantic import BaseModel, ConfigDict, Field, EmailStr  # Pydantic 基础模型、配置、字段、邮箱类型


T = TypeVar("T")  # 泛型类型变量,用于通用分页


# ---------- 仪表盘统计 ----------
class SummaryStats(BaseModel):
    """顶部汇总卡片数据"""
    posts: int = 0  # 文章总数,默认0
    views: int = 0  # 总浏览量,默认0
    comments: int = 0  # 评论总数,默认0
    users: int = 0  # 用户总数,默认0


class TimeSeriesPoint(BaseModel):
    """时间序列数据点(日期 + 数值)"""
    date: str  # 日期字符串(如 "2024-01-01")
    count: int  # 对应日期的数值


class TopPostItem(BaseModel):
    """热门文章榜单项"""
    id: int  # 文章ID
    title: str  # 文章标题
    slug: str  # URL标识
    likes: int  # 点赞数
    views: int  # 浏览量


class TrendsData(BaseModel):
    """评论与登录趋势"""
    comments: list[TimeSeriesPoint] = []  # 评论趋势时间序列,默认空
    logins: list[TimeSeriesPoint] = []  # 登录趋势时间序列,默认空


class AdminStats(BaseModel):
    """仪表盘聚合统计数据"""
    summary: SummaryStats  # 汇总统计
    active_users_30d: list[TimeSeriesPoint] = []  # 30天活跃用户趋势,默认空
    posts_growth_30d: list[TimeSeriesPoint] = []  # 30天文章增长趋势,默认空
    top_liked_posts: list[TopPostItem] = []  # 热门文章TOP榜,默认空
    trends_30d: TrendsData  # 30天评论与登录趋势


# ---------- 用户管理 ----------
class UserAdminResponse(BaseModel):
    """管理员视角的用户信息(含登录信息)"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造

    id: int  # 用户ID
    username: str  # 用户名
    email: str  # 邮箱
    nickname: Optional[str] = None  # 昵称,可空
    role: str  # 角色: admin/user
    is_active: bool  # 是否激活
    created_at: datetime  # 注册时间
    last_login: Optional[datetime] = None  # 最后登录时间,可空
    last_login_ip: Optional[str] = None  # 最后登录IP,可空


class UserAdminUpdate(BaseModel):
    """更新用户(角色/状态)"""
    role: Optional[str] = Field(None, pattern="^(admin|user)$", description="角色: admin/user")  # 角色,正则限制为admin/user
    is_active: Optional[bool] = None  # 是否激活,可选


# ---------- 日志响应 ----------
class LoginLogResponse(BaseModel):
    """登录日志响应"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造

    id: int  # 日志ID
    user_id: Optional[int] = None  # 用户ID,可空(用户不存在时)
    username: str  # 尝试登录的用户名
    ip: str  # 登录来源IP
    user_agent: Optional[str] = None  # 浏览器UA,可空
    login_time: datetime  # 登录时间
    success: bool  # 是否成功
    failure_reason: Optional[str] = None  # 失败原因,可空


class AuditLogResponse(BaseModel):
    """审计日志响应"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造

    id: int  # 日志ID
    operator_id: Optional[int] = None  # 操作人ID,可空
    operator_username: str  # 操作人用户名快照
    action: str  # 操作动作
    module: str  # 操作模块
    target_type: str  # 资源类型
    target_id: Optional[str] = None  # 资源主键,可空
    detail: Optional[str] = None  # 操作详情JSON,可空
    ip: str  # 客户端IP
    user_agent: Optional[str] = None  # 浏览器UA,可空
    status_code: int  # 响应状态码
    created_at: datetime  # 操作时间


# ---------- 通用分页 ----------
class PaginatedResponse(BaseModel, Generic[T]):
    """通用分页响应(泛型)"""
    items: list[T]  # 数据列表
    total: int  # 总记录数
    page: int  # 当前页码
    page_size: int  # 每页数量
    total_pages: int  # 总页数


# ---------- 站点设置 ----------
class SiteSettingsUpdate(BaseModel):
    """站点设置批量更新请求"""
    settings: dict[str, str] = Field(..., description="键值对: {site_name: '...', mascot_enabled: 'true'}")  # 设置键值对,必填


class DashboardLayoutItem(BaseModel):
    """仪表盘布局项(react-grid-layout 格式)"""
    i: str  # 布局项ID
    x: int  # X坐标
    y: int  # Y坐标
    w: int  # 宽度(网格单位)
    h: int  # 高度(网格单位)


class DashboardLayout(BaseModel):
    """仪表盘布局"""
    layout: list[DashboardLayoutItem]  # 布局项列表


# ---------- 管理员创建用户 ----------
class UserAdminCreate(BaseModel):
    """管理员创建用户(可指定角色/启用状态)"""
    username: str = Field(..., min_length=3, max_length=50)  # 用户名,3-50位,必填
    email: EmailStr  # 邮箱,必填
    password: str = Field(..., min_length=8, max_length=128)  # 密码,8-128位,必填
    role: str = Field(default="user", pattern="^(admin|user)$")  # 角色,正则限制,默认user
    is_active: bool = True  # 是否激活,默认True


# ---------- 管理员重置用户密码 ----------
class UserPasswordReset(BaseModel):
    """管理员重置用户密码"""
    new_password: str = Field(..., min_length=8, max_length=128)  # 新密码,8-128位,必填
    # 当管理员重置"自己"的密码时,必须提供当前密码进行二次验证
    current_password: str | None = Field(default=None, description="当前密码(改自己密码时必填)")  # 当前密码,改自己时必填


# ---------- 数据库主备管理 ----------
class DatabaseStatus(BaseModel):
    """数据库状态"""
    primary_status: str  # 主库状态: online / offline
    slave_status: str  # 从库状态
    primary_latency_ms: float = 0.0  # 主库延迟(毫秒)
    slave_latency_ms: float = 0.0  # 从库延迟(毫秒)
    replication_lag_seconds: float = 0.0  # 主从复制延迟(秒)
    mode: str = "read-write"  # 运行模式: read-write / read-only / failed-over
    tables: int = 0  # 表数量
    size_mb: float = 0.0  # 数据库大小(MB)


class DatabaseFailoverRequest(BaseModel):
    """手动主备切换请求"""
    confirm: bool = False  # 确认切换,默认False


# ---------- 运维服务状态 ----------
class ServiceStatus(BaseModel):
    """服务状态通用结构"""
    name: str  # 服务名称
    status: str  # 服务状态: online / offline / degraded
    uptime_seconds: float = 0.0  # 运行时长(秒)
    version: str = ""  # 服务版本
    details: dict = Field(default_factory=dict)  # 详细信息,默认空字典


# ---------- Nginx 管理 ----------
class NginxStatus(BaseModel):
    """Nginx 状态"""
    running: bool = False  # 是否运行中
    version: str = ""  # Nginx版本
    connections_active: int = 0  # 活跃连接数
    connections_idle: int = 0  # 空闲连接数
    requests_per_second: int = 0  # 每秒请求数
    bytes_in_per_second: int = 0  # 每秒入站流量(字节)
    bytes_out_per_second: int = 0  # 每秒出站流量(字节)
    config_path: str = ""  # 配置文件路径


# ---------- Redis 管理 ----------
class RedisStatus(BaseModel):
    """Redis 状态"""
    running: bool = False  # 是否运行中
    version: str = ""  # Redis版本
    connected_clients: int = 0  # 连接的客户端数
    used_memory_human: str = ""  # 已用内存(人类可读格式)
    used_memory_peak_human: str = ""  # 峰值内存(人类可读格式)
    total_keys: int = 0  # 键总数
    uptime_in_seconds: float = 0.0  # 运行时长(秒)


class RedisKeyInfo(BaseModel):
    """Redis 键信息"""
    key: str  # 键名
    type: str  # 键类型
    ttl: int  # 剩余生存时间:-1永久,-2已过期
    size: int = 0  # 内存占用大小


# ---------- AI 审计分析 ----------
class AuditAIAnalysisRequest(BaseModel):
    """AI 分析审计日志请求"""
    start_date: str | None = None  # 起始日期,可选
    end_date: str | None = None  # 结束日期,可选
    focus: str = "security"  # 关注方向: security / performance / all
    max_logs: int = Field(default=50, ge=1, le=200)  # 最大分析日志数,1-200
    # 是否强制使用本地规则引擎(不调用 AI)
    use_local_only: bool = False  # 是否仅使用本地规则引擎


class AuditRiskIssue(BaseModel):
    """审计风险项"""
    type: str  # 风险类型
    severity: str  # 严重程度: critical / medium / low
    message: str  # 风险描述
    log_id: int | None = None  # 关联日志ID,可选
    operator: str | None = None  # 操作人,可选
    timestamp: str | None = None  # 时间戳,可选


class AuditLevelCount(BaseModel):
    """风险等级统计"""
    critical: int = 0  # 严重风险数,默认0
    medium: int = 0  # 中等风险数,默认0
    low: int = 0  # 低风险数,默认0


class AuditAIAnalysisResponse(BaseModel):
    """AI 分析审计日志响应"""
    summary: str  # 分析摘要
    risk_level: str  # 整体风险等级: low / medium / high / critical
    issues: list[dict] = Field(default_factory=list)  # 风险问题列表,默认空
    recommendations: list[str] = Field(default_factory=list)  # 建议列表,默认空
    data_insights: list[str] = Field(default_factory=list)  # 数据洞察列表,默认空
    architecture_diagnostics: list[str] = Field(default_factory=list)  # 架构诊断列表,默认空
    # ---------- 可视化统计字段 ----------
    engine: str = "rule"  # 使用的引擎: ai / rule
    ai_model: str = ""  # AI模型名称(空表示规则引擎)
    level_counts: AuditLevelCount = Field(default_factory=AuditLevelCount)  # 风险等级统计
    total_logs: int = 0  # 分析的日志总数
    # 按模块统计的等级分布(用于图表)
    module_breakdown: list[dict] = Field(default_factory=list)  # 模块等级分布,默认空
    # 时间序列(每日风险事件数,用于趋势图)
    timeline: list[dict] = Field(default_factory=list)  # 风险趋势时间序列,默认空


# ==================== AI 大模型配置 ====================

class AIConfigResponse(BaseModel):
    """AI 大模型配置(响应时 API Key 脱敏)"""
    provider: str = "deepseek"           # 服务商: deepseek/openai/自定义
    api_key: str = ""                     # 脱敏后的 API Key(如 sk-****1234)
    api_key_configured: bool = False      # 是否已配置(不暴露真实值)
    api_base: str = "https://api.deepseek.com"  # API基础URL
    model: str = "deepseek-chat"          # 模型名称
    enabled: bool = True                  # 是否启用 AI 审计
    timeout: int = 30                     # 调用超时(秒)
    # 连接测试结果(仅 test 接口返回)
    test_status: str = ""                 # 测试状态: success / failed / untested
    test_message: str = ""                # 测试消息


class AIConfigUpdate(BaseModel):
    """更新 AI 大模型配置"""
    provider: str = Field(default="deepseek")  # 服务商,默认deepseek
    api_key: str = Field(default="", description="API Key(留空表示不修改)")  # API Key,留空不修改
    api_base: str = Field(default="https://api.deepseek.com")  # API基础URL
    model: str = Field(default="deepseek-chat")  # 模型名称
    enabled: bool = Field(default=True)  # 是否启用,默认True
    timeout: int = Field(default=30, ge=5, le=120)  # 超时时间,5-120秒


# ==================== 数据库管理(可视化配置) ====================

class DatabaseConnectionConfig(BaseModel):
    """数据库连接配置"""
    host: str = "localhost"                 # 主机地址
    port: int = 3306                        # 端口
    username: str = "root"                  # 用户名
    password: str = ""                      # 密码(响应时脱敏)
    database: str = "anime_blog"             # 数据库名
    charset: str = "utf8mb4"                # 字符集
    collation: str = "utf8mb4_unicode_ci"   # 排序规则
    backend: str = "sqlite"                 # 数据库后端类型

class DatabaseConnectionConfigUpdate(BaseModel):
    """数据库连接配置更新(所有字段可选)"""
    host: Optional[str] = None
    port: Optional[int] = None
    username: Optional[str] = None
    password: Optional[str] = None
    database: Optional[str] = None
    charset: Optional[str] = None
    collation: Optional[str] = None
    backend: Optional[str] = None


class DatabaseConnectionTestResponse(BaseModel):
    """数据库连接测试结果"""
    success: bool = False                   # 是否成功
    message: str = ""                       # 结果消息
    latency_ms: float = 0.0                 # 连接延迟(毫秒)
    server_version: str = ""                # 服务器版本


class DatabaseCreateRequest(BaseModel):
    """创建数据库请求"""
    database_name: str = Field(..., min_length=1, max_length=64, description="数据库名")
    charset: str = "utf8mb4"                # 字符集
    collation: str = "utf8mb4_unicode_ci"   # 排序规则


class DatabaseBackupRequest(BaseModel):
    """数据库备份请求"""
    backup_path: str = ""                   # 备份输出路径(空则自动生成)
    include_data: bool = True               # 是否包含数据(False=仅结构)
    compress: bool = True                   # 是否压缩


class DatabaseBackupResponse(BaseModel):
    """数据库备份结果"""
    success: bool = False
    backup_path: str = ""                   # 备份文件路径
    size_mb: float = 0.0                    # 备份文件大小
    duration_seconds: float = 0.0           # 备份耗时


class DatabaseInfo(BaseModel):
    """数据库详细信息"""
    name: str = ""
    charset: str = ""
    collation: str = ""
    tables: int = 0
    size_mb: float = 0.0
    created_at: str = ""


# ==================== Redis 管理(可视化配置) ====================

class RedisConnectionConfig(BaseModel):
    """Redis 连接配置"""
    host: str = "localhost"
    port: int = 6379
    password: str = ""                      # 响应时脱敏
    db: int = 0                             # 数据库编号
    database: int = 0                       # 数据库编号(前端兼容字段)
    maxmemory: str = "256mb"                # 最大内存
    maxmemory_policy: str = "allkeys-lru"  # 淘汰策略
    timeout: int = 5                        # 连接超时(秒)


class RedisConfigUpdate(BaseModel):
    """更新 Redis 配置"""
    host: Optional[str] = None
    port: Optional[int] = None
    password: Optional[str] = None
    database: Optional[int] = None
    maxmemory: Optional[str] = None
    maxmemory_policy: Optional[str] = None
    save_enabled: Optional[bool] = None
    save_seconds: Optional[int] = None
    save_changes: Optional[int] = None
    appendonly_enabled: Optional[bool] = None
    appendfsync: Optional[str] = None


class RedisSlowLogInfo(BaseModel):
    """Redis 慢查询日志条目"""
    id: int
    timestamp: str
    duration_us: int                        # 执行时间(微秒)
    command: str                            # 命令
    client_addr: str = ""                   # 客户端地址


class RedisDatabaseInfo(BaseModel):
    """Redis 数据库列表信息"""
    db: int                                 # 数据库编号(前端使用 db)
    db_number: int = 0                      # 数据库编号(兼容字段)
    keys: int                               # 键数量
    expires: int                            # 过期键数量


# ==================== 光标与看板娘(随鼠标)配置 ====================

class CursorMascotConfigUpdate(BaseModel):
    """光标与看板娘批量更新请求(键值对,白名单由后端再次校验)"""
    # 接受任意 key,仅 cursor_* / mascot_* 命名空间的键会落库
    settings: dict[str, str] = Field(
        default_factory=dict,
        description="要更新的配置项,如 {cursor_enabled:'true', mascot_image_url:'/uploads/xxx.gif'}",
    )


class CursorMascotConfigResponse(BaseModel):
    """光标与看板娘运行配置(前台直接使用)"""
    cursor_enabled: str = "true"                      # 是否启用自定义光标
    cursor_image_url: str = "/miku-cursor.jpg"        # 光标图片 URL(默认初音未来立绘)
    cursor_size: str = "32"                           # 显示尺寸(像素)
    cursor_offset_x: str = "0"                        # 热点 X 偏移
    cursor_offset_y: str = "0"                        # 热点 Y 偏移
    cursor_hide_native: str = "true"                  # 是否隐藏系统光标

    mascot_enabled: str = "true"                      # 是否启用看板娘
    mascot_image_url: str = "/uploads/miku-cursor.jpg"        # 看板娘图片 URL(默认初音未来立绘)
    mascot_size: str = "96"                           # 显示尺寸(像素)
    mascot_offset_x: str = "12"                       # 相对鼠标 X 偏移
    mascot_offset_y: str = "10"                       # 相对鼠标 Y 偏移
    mascot_remove_white_bg: str = "true"              # 是否去除白底
    mascot_follow_lag: str = "0"                      # 跟随延迟
    mascot_dialog_enabled: str = "true"               # 是否启用点击对话
    mascot_dialog_text: str = "(´▽`ʃ♡ƪ) 主人要点什么呢?"  # 对话文本
    mascot_dialog_duration: str = "2200"              # 气泡显示时长(毫秒)


# ==================== Nginx 管理(可视化配置) ====================

class NginxSiteConfig(BaseModel):
    """Nginx 站点配置"""
    server_name: str = ""                   # 域名
    listen_port: int = 80                   # 监听端口
    ssl_enabled: bool = False               # 是否启用 SSL
    ssl_certificate: str = ""               # SSL 证书路径
    ssl_certificate_key: str = ""           # SSL 私钥路径
    root_path: str = "/var/www"             # 根目录
    proxy_pass: str = ""                    # 反向代理目标
    custom_config: str = ""                 # 自定义配置片段


class NginxConfigPreview(BaseModel):
    """Nginx 配置预览"""
    main_config: str = ""                   # 主配置内容
    sites: list[NginxSiteConfig] = Field(default_factory=list)
    included_files: list[str] = Field(default_factory=list)  # 包含的文件列表
    syntax_valid: bool = True               # 语法是否有效
    syntax_errors: list[str] = Field(default_factory=list)  # 语法错误列表


class NginxConfigUpdate(BaseModel):
    """更新 Nginx 配置"""
    main_config: str = ""                   # 主配置(完整 nginx.conf 内容)
    apply_type: str = "reload"              # 应用方式: reload / restart


# ==================== 日志 AI 配置(可各日志独立配置) ====================

class LogAIConfig(BaseModel):
    """日志 AI 分析配置(用于登录日志/系统日志等的 AI 分析)"""
    provider: str = "deepseek"
    api_key: str = ""
    api_key_configured: bool = False
    api_base: str = "https://api.deepseek.com"
    model: str = "deepseek-chat"
    enabled: bool = False
    timeout: int = 30
    # 分析参数
    auto_analyze: bool = False              # 是否自动分析
    alert_threshold: int = 10               # 异常阈值(条/小时)
    # 连接测试
    test_status: str = ""
    test_message: str = ""


class LogAIConfigUpdate(BaseModel):
    """更新日志 AI 配置"""
    provider: Optional[str] = None
    api_key: Optional[str] = None
    api_base: Optional[str] = None
    model: Optional[str] = None
    enabled: Optional[bool] = None
    timeout: Optional[int] = None
    auto_analyze: Optional[bool] = None
    alert_threshold: Optional[int] = None


# ==================== 系统日志管理 ====================

class SystemLogEntry(BaseModel):
    """系统日志条目"""
    id: int
    created_at: str                         # 创建时间(ISO格式)
    level: str = "INFO"                     # DEBUG / INFO / WARNING / ERROR / CRITICAL
    module: str = ""                        # 来源模块(auth/database/api/cache/scheduler)
    message: str = ""                       # 日志消息
    traceback: Optional[str] = None         # 堆栈信息(可选)
    ip: Optional[str] = None                # 来源IP(可选)
    user_id: Optional[int] = None           # 关联用户ID(可选)


class SystemLogQuery(BaseModel):
    """系统日志查询参数"""
    level: Optional[str] = None
    module: Optional[str] = None
    keyword: Optional[str] = None           # 关键词搜索
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    page: int = 1
    page_size: int = 50


# ==================== 站点设置增强(WordPress 风格分组) ====================

class SiteSettingsGroup(BaseModel):
    """站点设置分组(用于前端 Tab 展示)"""
    group: str                              # 分组标识
    title: str                              # 分组标题
    icon: str = "Settings"                  # 图标名
    settings: dict[str, str] = Field(default_factory=dict)  # 该分组的设置项
    description: str = ""                   # 分组说明


class SiteSettingsBatchUpdate(BaseModel):
    """分组批量更新站点设置"""
    group: str = ""                         # 分组标识
    settings: dict[str, str] = Field(default_factory=dict)


# ==================== 服务管理 ====================

class ServiceStatusResponse(BaseModel):
    """通用服务状态响应"""
    name: str
    running: bool
    status: str = "unknown"                 # running / stopped / error / restarting
    uptime_seconds: float = 0
    version: str = ""
    details: dict = Field(default_factory=dict)
    last_check: str = ""
    config_preview: str = ""                # 当前配置预览


class ServiceControlRequest(BaseModel):
    """服务控制请求"""
    action: str = "restart"                 # start / stop / restart / reload
    confirm: bool = False