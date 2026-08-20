// ===========================================================================
// 管理员 API — 仪表盘统计/用户管理/日志/站点设置/仪表盘布局
// 沿用 api/client 的 axios 实例(自动携带 JWT + 401 自动刷新)
// ===========================================================================
import api from './client'                                      // HTTP 客户端实例

// ---------- 仪表盘统计 ----------
export interface SummaryStats {
  posts: number                                                  // 文章总数
  views: number                                                  // 总浏览量
  comments: number                                               // 评论总数
  users: number                                                  // 用户总数
}

export interface TimeSeriesPoint {
  date: string                                                   // 日期(YYYY-MM-DD)
  count: number                                                  // 数量
}

export interface TopPostItem {
  id: number                                                     // 文章 ID
  title: string                                                  // 标题
  slug: string                                                   // URL 标识
  likes: number                                                  // 点赞数
  views: number                                                  // 浏览量
}

export interface TrendsData {
  comments: TimeSeriesPoint[]                                    // 评论趋势(30天)
  logins: TimeSeriesPoint[]                                      // 登录趋势(30天)
}

export interface AdminStats {
  summary: SummaryStats                                          // 汇总统计
  active_users_30d: TimeSeriesPoint[]                            // 近30天活跃用户
  posts_growth_30d: TimeSeriesPoint[]                            // 近30天文章增长
  top_liked_posts: TopPostItem[]                                 // 点赞榜
  trends_30d: TrendsData                                        // 评论与登录趋势
}

// ---------- 用户管理 ----------
export interface UserAdmin {
  id: number                                                     // 用户 ID
  username: string                                               // 用户名
  email: string                                                  // 邮箱
  nickname: string | null                                        // 昵称
  role: string                                                   // 角色
  is_active: boolean                                             // 是否启用
  created_at: string                                             // 创建时间
  last_login: string | null                                      // 最近登录时间
  last_login_ip: string | null                                   // 最近登录 IP
}

export interface UserAdminUpdate {
  role?: 'admin' | 'user'                                       // 角色
  is_active?: boolean                                           // 启用状态
}

export interface UserQuery {
  keyword?: string                                               // 搜索关键词
  role?: string                                                  // 角色筛选
  is_active?: boolean                                            // 启用状态筛选
  page?: number                                                  // 页码
  page_size?: number                                            // 每页数量
}

// ---------- 登录日志 ----------
export interface LoginLog {
  id: number                                                     // 日志 ID
  user_id: number | null                                         // 用户 ID
  username: string                                               // 用户名
  ip: string                                                     // 登录 IP
  user_agent: string | null                                      // 浏览器 UA
  login_time: string                                             // 登录时间
  success: boolean                                               // 是否成功
  failure_reason: string | null                                  // 失败原因
}

export interface LoginLogQuery {
  username?: string                                              // 用户名筛选
  ip?: string                                                    // IP 筛选
  success?: boolean                                              // 成功状态筛选
  start_date?: string                                            // 开始日期
  end_date?: string                                              // 结束日期
  page?: number                                                  // 页码
  page_size?: number                                            // 每页数量
}

// ---------- 审计日志 ----------
export interface AuditLog {
  id: number                                                     // 日志 ID
  operator_id: number | null                                     // 操作者 ID
  operator_username: string                                      // 操作者用户名
  action: string                                                 // 操作动作
  module: string                                                 // 模块
  target_type: string                                            // 目标类型
  target_id: string | null                                       // 目标 ID
  detail: string | null                                          // 操作详情
  ip: string                                                     // 操作 IP
  user_agent: string | null                                      // 浏览器 UA
  status_code: number                                            // 状态码
  created_at: string                                             // 创建时间
}

export interface AuditLogQuery {
  operator?: string                                              // 操作者筛选
  module?: string                                                // 模块筛选
  action?: string                                                // 动作筛选
  start_date?: string                                            // 开始日期
  end_date?: string                                              // 结束日期
  page?: number                                                  // 页码
  page_size?: number                                            // 每页数量
}

// ---------- 通用分页 ----------
export interface PaginatedResponse<T> {
  items: T[]                                                     // 数据列表
  total: number                                                  // 总数
  page: number                                                   // 当前页
  page_size: number                                              // 每页数量
  total_pages: number                                            // 总页数
}

// ---------- 仪表盘布局 ----------
export interface DashboardLayoutItem {
  i: string                                                      // 组件 ID
  x: number                                                      // X 坐标(12列网格)
  y: number                                                      // Y 坐标
  w: number                                                      // 宽度(列数)
  h: number                                                      // 高度(行数)
}

// ==================== API 方法 ====================

/** 仪表盘聚合统计(缓存60秒) — GET /api/admin/stats */
export async function getAdminStats(): Promise<AdminStats> {
  return api.get('/admin/stats')
}

/** 用户列表(支持搜索/筛选/分页) — GET /api/admin/users */
export async function listUsers(query: UserQuery = {}): Promise<PaginatedResponse<UserAdmin>> {
  return api.get('/admin/users', { params: query })
}

/** 修改用户角色或启用状态 — PATCH /api/admin/users/:id */
export async function updateUser(id: number, data: UserAdminUpdate): Promise<UserAdmin> {
  return api.patch(`/admin/users/${id}`, data)
}

/** 登录日志列表(支持多条件筛选) — GET /api/admin/login-logs */
export async function listLoginLogs(query: LoginLogQuery = {}): Promise<PaginatedResponse<LoginLog>> {
  return api.get('/admin/login-logs', { params: query })
}

/** 审计日志列表(支持多条件筛选) — GET /api/admin/audit-logs */
export async function listAuditLogs(query: AuditLogQuery = {}): Promise<PaginatedResponse<AuditLog>> {
  return api.get('/admin/audit-logs', { params: query })
}

/** 获取站点设置(全部键值) — GET /api/admin/settings */
export async function getSettings(): Promise<Record<string, string>> {
  return api.get('/admin/settings')
}

/** 批量更新站点设置(写DB + 失效Redis缓存) — PUT /api/admin/settings */
export async function updateSettings(settings: Record<string, string>): Promise<Record<string, string>> {
  return api.put('/admin/settings', { settings })
}

/** 获取当前管理员的仪表盘布局 — GET /api/admin/dashboard/layout */
export async function getDashboardLayout(): Promise<{ layout: DashboardLayoutItem[] }> {
  return api.get('/admin/dashboard/layout')
}

/** 保存当前管理员的仪表盘布局 — PUT /api/admin/dashboard/layout */
export async function saveDashboardLayout(layout: DashboardLayoutItem[]): Promise<{ message: string }> {
  return api.put('/admin/dashboard/layout', { layout })
}

// ---------- 用户扩展 ----------
export interface UserCreatePayload {
  username: string                                               // 用户名
  email: string                                                  // 邮箱
  password: string                                               // 密码
  role?: 'admin' | 'user'                                       // 角色
  is_active?: boolean                                           // 是否启用
}

/** 创建用户 — POST /api/admin/users */
export async function createUser(data: UserCreatePayload): Promise<UserAdmin> {
  return api.post('/admin/users', data)
}

/** 删除用户 — DELETE /api/admin/users/:id */
export async function deleteUser(id: number): Promise<{ message: string }> {
  return api.delete(`/admin/users/${id}`)
}

/** 重置用户密码 — POST /api/admin/users/:id/reset-password */
export async function resetUserPassword(
  id: number,
  newPassword: string,
  currentPassword?: string,
): Promise<{ message: string }> {
  const payload: { new_password: string; current_password?: string } = { new_password: newPassword }
  if (currentPassword !== undefined) {
    payload.current_password = currentPassword                   // 自己改密码需提供当前密码
  }
  return api.post(`/admin/users/${id}/reset-password`, payload)
}

// ---------- AI 大模型配置 ----------
export interface AIConfig {
  provider: string                                               // 提供商
  api_key: string                                                // API 密钥
  api_key_configured: boolean                                    // 是否已配置密钥
  api_base: string                                               // API 地址
  model: string                                                  // 模型名
  enabled: boolean                                               // 是否启用
  timeout: number                                                // 超时时间(秒)
  test_status: string                                            // 测试状态
  test_message: string                                           // 测试消息
}

export interface AIConfigUpdateBody {
  provider: string                                               // 提供商
  api_key: string                                                // API 密钥
  api_base: string                                               // API 地址
  model: string                                                  // 模型名
  enabled: boolean                                               // 是否启用
  timeout: number                                                // 超时时间(秒)
}

/** 获取 AI 大模型配置 — GET /api/admin/ai-config */
export async function getAIConfig(): Promise<AIConfig> {
  return api.get('/admin/ai-config')
}

/** 更新 AI 大模型配置 — PUT /api/admin/ai-config */
export async function updateAIConfig(body: AIConfigUpdateBody): Promise<AIConfig> {
  return api.put('/admin/ai-config', body)
}

/** 测试 AI 大模型连接 — POST /api/admin/ai-config/test */
export async function testAIConfig(): Promise<AIConfig> {
  return api.post('/admin/ai-config/test')
}

// ---------- 数据库管理 ----------
export interface DatabaseStatusInfo {
  primary_status: string                                         // 主库状态
  slave_status: string                                           // 从库状态
  primary_latency_ms: number                                     // 主库延迟(毫秒)
  slave_latency_ms: number                                       // 从库延迟(毫秒)
  replication_lag_seconds: number                                // 复制延迟(秒)
  mode: string                                                   // 模式
  tables?: number                                                // 表数量
  size_mb?: number                                               // 大小(MB)
}

/** 获取数据库主备状态 — GET /api/admin/database/status */
export async function getDatabaseStatus(): Promise<DatabaseStatusInfo> {
  return api.get('/admin/database/status')
}

/** 手动主备切换 — POST /api/admin/database/failover */
export async function failoverDatabase(confirm = true): Promise<DatabaseStatusInfo> {
  return api.post('/admin/database/failover', { confirm })
}

// ---------- Nginx 管理 ----------
export interface NginxStatusInfo {
  running: boolean                                               // 是否运行
  version: string                                                // 版本号
  connections_active: number                                     // 活跃连接数
  connections_idle: number                                       // 空闲连接数
  requests_per_second: number                                    // 每秒请求数
  bytes_in_per_second: number                                    // 每秒入流量
  bytes_out_per_second: number                                   // 每秒出流量
  config_path: string                                            // 配置文件路径
}

/** 获取 Nginx 状态 — GET /api/admin/nginx/status */
export async function getNginxStatus(): Promise<NginxStatusInfo> {
  return api.get('/admin/nginx/status')
}

/** 重载 Nginx — POST /api/admin/nginx/reload */
export async function reloadNginx(): Promise<{ message: string }> {
  return api.post('/admin/nginx/reload')
}

/** 重启 Nginx — POST /api/admin/nginx/restart */
export async function restartNginx(): Promise<{ message: string }> {
  return api.post('/admin/nginx/restart')
}

// ---------- Redis 管理 ----------
export interface RedisStatusInfo {
  running: boolean                                               // 是否运行
  version: string                                                // 版本号
  connected_clients: number                                      // 连接客户端数
  used_memory_human: string                                      // 已用内存(人类可读)
  used_memory_peak_human: string                                 // 内存峰值
  total_keys: number                                             // 键总数
  uptime_in_seconds: number                                      // 运行时长(秒)
}

export interface RedisKeyInfo {
  key: string                                                    // 键名
  type: string                                                   // 类型(string/hash/list等)
  ttl: number                                                    // 过期时间(秒,-1=永不过期)
  size?: number                                                  // 大小
}

/** 获取 Redis 状态 — GET /api/admin/redis/status */
export async function getRedisStatus(): Promise<RedisStatusInfo> {
  return api.get('/admin/redis/status')
}

/** 列出 Redis 键 — GET /api/admin/redis/keys */
export async function listRedisKeys(pattern = '*', count = 200): Promise<RedisKeyInfo[]> {
  return api.get('/admin/redis/keys', { params: { pattern, count } })
}

/** 删除 Redis 键 — DELETE /api/admin/redis/keys/:key */
export async function deleteRedisKey(key: string): Promise<{ message: string }> {
  return api.delete(`/admin/redis/keys/${encodeURIComponent(key)}`)
}

/** 清空 Redis — POST /api/admin/redis/flush */
export async function flushRedis(confirm = true): Promise<{ message: string }> {
  return api.post('/admin/redis/flush', null, { params: { confirm } })
}

// ---------- AI 审计分析 ----------
export interface AuditAIAnalysisRequest {
  start_date?: string                                            // 开始日期
  end_date?: string                                              // 结束日期
  focus?: 'security' | 'performance' | 'all'                    // 关注领域
  max_logs?: number                                              // 最大分析日志数
  use_local_only?: boolean                                       // 仅使用本地规则
}

export interface AuditLevelCount {
  critical: number                                               // 严重数
  medium: number                                                 // 中等数
  low: number                                                    // 低级数
}

export interface AuditModuleBreakdown {
  module: string                                                 // 模块名
  critical: number                                               // 严重数
  medium: number                                                 // 中等数
  low: number                                                    // 低级数
  total: number                                                  // 总数
}

export interface AuditTimelinePoint {
  date: string                                                   // 日期
  critical: number                                               // 严重数
  medium: number                                                 // 中等数
  low: number                                                    // 低级数
}

export interface AuditAIAnalysisResponse {
  summary: string                                                // 分析摘要
  risk_level: 'low' | 'medium' | 'high' | 'critical'            // 风险等级
  issues: { type: string; severity: string; message: string; log_id?: number; operator?: string; timestamp?: string }[] // 发现的问题
  recommendations: string[]                                      // 建议列表
  data_insights: string[]                                        // 数据洞察
  architecture_diagnostics: string[]                             // 架构诊断
  engine: 'ai' | 'rule'                                          // 分析引擎
  ai_model: string                                               // AI 模型名
  level_counts: AuditLevelCount                                 // 级别统计
  total_logs: number                                             // 分析日志总数
  module_breakdown: AuditModuleBreakdown[]                       // 模块分布
  timeline: AuditTimelinePoint[]                                 // 时间线
}

/** AI 分析审计日志 — POST /api/admin/audit-logs/analyze */
export async function analyzeAuditLogs(req: AuditAIAnalysisRequest = {}): Promise<AuditAIAnalysisResponse> {
  return api.post('/admin/audit-logs/analyze', req)
}

/** 获取审计日志风险等级映射 — GET /api/admin/audit-logs/risk-map */
export async function getAuditRiskMap(params: {
  start_date?: string
  end_date?: string
  limit?: number
} = {}): Promise<{
  items: { id: number; risk: 'critical' | 'medium' | 'low' }[]
  counts: AuditLevelCount
  total: number
}> {
  return api.get('/admin/audit-logs/risk-map', { params })
}

// ---------- 数据库管理(增强) ----------
export interface DatabaseConnectionConfigBody {
  host: string
  port: number
  username: string
  password: string
  database: string
  charset: string
  collation: string
  backend?: string
  db_type?: 'mysql' | 'postgresql' | 'sqlite'
}

export interface DatabaseConnectionTestResponse {
  success: boolean
  message: string
  latency_ms: number
}

export interface DatabaseCreateRequest {
  database_name: string
  charset: string
  collation: string
}

export interface DatabaseBackupRequest {
  database_name: string
  backup_path?: string
}

export interface DatabaseBackupResponse {
  success: boolean
  message: string
  backup_file?: string
  size_bytes?: number
}

export interface DatabaseInfo {
  name: string
  size_mb: number
  table_count: number
  charset: string
  collation: string
}

/** 获取数据库连接配置 — GET /api/admin/database/connections */
export async function getDatabaseConnections(): Promise<DatabaseConnectionConfigBody> {
  return api.get('/admin/database/connections')
}

/** 更新数据库连接配置 — PUT /api/admin/database/connections */
export async function updateDatabaseConnections(body: any): Promise<any> {
  return api.put('/admin/database/connections', body)
}

/** 测试数据库连接 — POST /api/admin/database/test-connection */
export async function testDatabaseConnection(body: any): Promise<DatabaseConnectionTestResponse> {
  return api.post('/admin/database/test-connection', body)
}

/** 创建数据库 — POST /api/admin/database/create */
export async function createDatabase(body: DatabaseCreateRequest): Promise<any> {
  return api.post('/admin/database/create', body)
}

/** 备份数据库 — POST /api/admin/database/backup */
export async function backupDatabase(body: DatabaseBackupRequest): Promise<DatabaseBackupResponse> {
  return api.post('/admin/database/backup', body)
}

/** 列出所有数据库 — GET /api/admin/database/list */
export async function listDatabases(): Promise<DatabaseInfo[]> {
  return api.get('/admin/database/list')
}

// ---------- Redis 管理(增强) ----------
export interface RedisConfigUpdateBody {
  host?: string
  port?: number
  password?: string
  database?: number
  maxmemory?: string
  maxmemory_policy?: string
  save_enabled?: boolean
  save_seconds?: number
  save_changes?: number
  appendonly_enabled?: boolean
  appendfsync?: string
}

export interface RedisSlowLogInfo {
  id: number
  timestamp: string
  command: string
  duration_us: number
  client_addr?: string
}

export interface RedisDatabaseInfo {
  db: number
  keys: number
  expires: number
}

/** 获取 Redis 配置 — GET /api/admin/redis/config */
export async function getRedisConfig(): Promise<any> {
  return api.get('/admin/redis/config')
}

/** 更新 Redis 配置 — PUT /api/admin/redis/config */
export async function updateRedisConfig(body: RedisConfigUpdateBody): Promise<any> {
  return api.put('/admin/redis/config', body)
}

/** 获取 Redis 慢查询日志 — GET /api/admin/redis/slowlog */
export async function getRedisSlowLog(limit = 20): Promise<RedisSlowLogInfo[]> {
  return api.get('/admin/redis/slowlog', { params: { limit } })
}

/** 获取 Redis 各数据库信息 — GET /api/admin/redis/databases */
export async function getRedisDatabases(): Promise<RedisDatabaseInfo[]> {
  return api.get('/admin/redis/databases')
}

// ---------- Nginx 管理(增强) ----------
export interface NginxSiteConfig {
  id?: number
  domain: string
  port: number
  ssl_enabled: boolean
  root_path: string
  proxy_pass: string
  is_default?: boolean
}

export interface NginxConfigPreview {
  main_config: string
  syntax_valid: boolean
  syntax_message: string
  sites: NginxSiteConfig[]
}

/** 获取 Nginx 配置预览 — GET /api/admin/nginx/config */
export async function getNginxConfig(): Promise<NginxConfigPreview> {
  return api.get('/admin/nginx/config')
}

/** 更新 Nginx 配置 — PUT /api/admin/nginx/config */
export async function updateNginxConfig(body: { main_config: string; apply_type: string }): Promise<any> {
  return api.put('/admin/nginx/config', body)
}

/** 测试 Nginx 配置语法 — POST /api/admin/nginx/config/test */
export async function testNginxConfig(body: { main_config: string }): Promise<any> {
  return api.post('/admin/nginx/config/test', body)
}

// ---------- 日志 AI 配置 ----------
export interface LogAIConfig {
  log_type: string
  provider: string
  api_key: string
  api_key_configured: boolean
  api_base: string
  model: string
  enabled: boolean
  timeout: number
  auto_analyze: boolean
  alert_threshold: number
  test_status: string
  test_message: string
}

export interface LogAIConfigUpdateBody {
  provider?: string
  api_key?: string
  api_base?: string
  model?: string
  enabled?: boolean
  timeout?: number
  auto_analyze?: boolean
  alert_threshold?: number
}

// ---------- 系统日志 AI 分析 ----------
export interface SystemLogAnalysisResult {
  summary: string
  risk_level: string
  engine: string
  ai_model: string
  total_logs: number
  level_counts: { critical: number; medium: number; low: number }
  issues: Array<{
    type: string
    severity: string
    message: string
    log_id: number | null
    operator: string | null
    timestamp: string | null
  }>
  recommendations: string[]
  stats: {
    by_level: Record<string, number>
    by_module: Record<string, number>
  }
}

/** 分析系统日志 — POST /api/admin/system-logs/analyze */
export async function analyzeSystemLogs(params: {
  start_date?: string
  end_date?: string
  max_logs?: number
  focus?: string
}): Promise<SystemLogAnalysisResult> {
  return api.post('/admin/system-logs/analyze', params)
}

/** 获取指定日志类型的 AI 配置 — GET /api/admin/logs/ai-config/:logType */
export async function getLogAIConfig(logType: string): Promise<LogAIConfig> {
  return api.get(`/admin/logs/ai-config/${logType}`)
}

/** 更新指定日志类型的 AI 配置 — PUT /api/admin/logs/ai-config/:logType */
export async function updateLogAIConfig(logType: string, body: LogAIConfigUpdateBody): Promise<LogAIConfig> {
  return api.put(`/admin/logs/ai-config/${logType}`, body)
}

/** 测试指定日志类型的 AI 连接 — POST /api/admin/logs/ai-config/:logType/test */
export async function testLogAIConfig(logType: string): Promise<LogAIConfig> {
  return api.post(`/admin/logs/ai-config/${logType}/test`)
}

// ---------- 系统日志 ----------
export interface SystemLogEntry {
  id: number
  level: 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL'
  module: string
  message: string
  traceback?: string
  ip?: string
  user_id?: number | null
  created_at: string
}

export interface SystemLogQuery {
  level?: string
  module?: string
  keyword?: string
  start_date?: string
  end_date?: string
  page?: number
  page_size?: number
}

/** 列出系统日志 — GET /api/admin/system-logs */
export async function listSystemLogs(query: SystemLogQuery = {}): Promise<PaginatedResponse<SystemLogEntry>> {
  return api.get('/admin/system-logs', { params: query })
}

// ---------- 服务管理 ----------
export interface ServiceStatusResponse {
  name: string
  display_name: string
  status: 'running' | 'stopped' | 'error' | 'unknown'
  pid?: number
  uptime_seconds?: number
  memory_usage_mb?: number
  description: string
}

/** 获取所有服务状态 — GET /api/admin/services/status */
export async function getServicesStatus(): Promise<ServiceStatusResponse[]> {
  return api.get('/admin/services/status')
}

/** 控制服务(启动/停止/重启) — POST /api/admin/services/:name/control */
export async function controlService(name: string, action: string): Promise<any> {
  return api.post(`/admin/services/${name}/control`, { action })
}

// ---------- 光标与看板娘(随鼠标)配置 ----------
/** 光标与看板娘完整配置项 */
export interface CursorMascotConfig {
  // 鼠标光标
  cursor_enabled: string           // 'true' | 'false' 是否启用自定义光标
  cursor_image_url: string         // 光标图片 URL
  cursor_size: string              // 显示尺寸(像素)
  cursor_offset_x: string          // 热点 X 偏移
  cursor_offset_y: string          // 热点 Y 偏移
  cursor_hide_native: string       // 是否隐藏系统光标
  // 伴随形象
  mascot_enabled: string           // 是否启用看板娘
  mascot_image_url: string         // 看板娘图片 URL(支持动态 GIF/WebP)
  mascot_size: string              // 显示尺寸(像素)
  mascot_offset_x: string          // 相对鼠标 X 偏移
  mascot_offset_y: string          // 相对鼠标 Y 偏移
  mascot_remove_white_bg: string   // 是否去除白底
  mascot_follow_lag: string        // 跟随延迟
  mascot_dialog_enabled: string    // 是否启用点击对话
  mascot_dialog_text: string       // 对话文本
  mascot_dialog_duration: string   // 气泡显示时长(毫秒)
}

/** 后台拉取光标与看板娘配置 — GET /api/admin/cursor-mascot/config */
export async function getCursorMascotAdminConfig(): Promise<CursorMascotConfig> {
  return api.get('/admin/cursor-mascot/config')
}

/** 后台更新光标与看板娘配置 — PUT /api/admin/cursor-mascot/config */
export async function updateCursorMascotAdminConfig(
  settings: Partial<CursorMascotConfig>,
): Promise<CursorMascotConfig> {
  return api.put('/admin/cursor-mascot/config', { settings })
}

/** 前台公开拉取光标与看板娘配置 — GET /api/admin/public/cursor-mascot */
export async function getPublicCursorMascotConfig(): Promise<CursorMascotConfig> {
  return api.get('/admin/public/cursor-mascot')
}