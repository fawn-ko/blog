import api from './client'

export interface SecurityScan {
  id: number
  name: string
  scan_type: string
  status: string
  target_url: string
  config?: string
  result?: string
  vulnerabilities_found: number
  risk_level: string
  ai_model?: string
  started_at?: string
  completed_at?: string
  created_at?: string
  created_by?: string
}

export interface SecurityLog {
  id: number
  log_type: string
  severity: string
  title: string
  description?: string
  attack_vector?: string
  payload?: string
  target_endpoint?: string
  response?: string
  mitigation?: string
  verification?: string
  scan_id?: number
  source_ip?: string
  user_agent?: string
  resolved: boolean
  resolved_at?: string
  resolved_by?: string
  created_at?: string
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface SecurityDashboard {
  total_scans: number
  total_vulnerabilities: number
  critical_count: number
  high_count: number
  medium_count: number
  low_count: number
  unresolved_count: number
  recent_logs: SecurityLog[]
  scan_history: SecurityScan[]
}

export interface ScanRequest {
  name: string
  scan_type: string
  target_url: string
  ai_model?: string
  config?: Record<string, unknown>
}

export interface FixRequest {
  log_ids: number[]
  confirm_fix?: boolean
}

export interface VerifyRequest {
  log_ids: number[]
}

export interface AiModelConfig {
  provider: string
  model: string
  api_base: string
  available_models: { value: string; label: string }[]
}

export interface FullScanResult {
  scan_id: number
  status: string
  risk_level: string
  vulnerabilities_found: number
  total_tests: number
  new_unresolved: number
  summary: Record<string, number>
  ai_model_used?: string
  ai_analysis?: {
    model_used?: string
    analysis?: string
    status?: string
    ai_used?: boolean
    total_severity?: string
  }
  ai_fix_suggestions?: {
    success: boolean
    message: string
    fixes: Array<{
      vuln_type: string
      root_cause: string
      fix_solution: string
      code_fix: string
      files_to_modify: string[]
      verify_method: string
    }>
    raw_response?: string
  }
  vulnerability_logs: SecurityLog[]
}

export interface VerifyResultItem {
  id: number
  verified: boolean
  message: string
}

export interface VerifyResult {
  verified: number
  results: VerifyResultItem[]
}

export interface Snapshot {
  id: number
  name: string
  description?: string
  snapshot_type: string
  file_path: string
  file_size: number
  checksum?: string
  status: string
  is_auto: boolean
  created_by?: string
  created_at?: string
  expires_at?: string
  restored_at?: string
  restored_by?: string
  metadata?: Record<string, unknown>
}

export interface SnapshotListResponse {
  items: Snapshot[]
  total: number
}

export interface SnapshotConfig {
  snapshot_dir: string
  max_snapshots: number
  current_count: number
  retention_days?: number
}

export interface SnapshotTestResult {
  passed: number
  failed: number
  details: { test: string; status: string; message: string }[]
}

export interface AiConfigUpdateResponse {
  success: boolean
  message: string
}

export interface AiFixResult {
  success: boolean
  message: string
  fixes: Array<{
    vuln_type: string
    root_cause: string
    fix_solution: string
    code_fix: string
    files_to_modify: string[]
    verify_method: string
  }>
  raw_response?: string
}

export interface AutoFixStepResult {
  step: string
  status: string
  message: string
  duration_ms: number
}

export interface AutoFixResult {
  scan_id: number
  scan_status: string
  risk_level: string
  vulnerabilities_found: number
  total_tests: number
  ai_model_used?: string
  ai_analysis?: {
    model_used?: string
    analysis?: string
    status?: string
  }
  ai_fix_suggestions?: {
    success: boolean
    message: string
    fixes: Array<{
      vuln_type: string
      root_cause: string
      fix_solution: string
      code_fix: string
      files_to_modify: string[]
      verify_method: string
    }>
    raw_response?: string
  }
  fix_applied: number
  fix_failed: number
  verify_passed: number
  verify_failed: number
  steps: AutoFixStepResult[]
  vulnerability_logs: SecurityLog[]
  snapshot_id?: number
  summary: {
    total: number
    fix_applied: number
    fix_failed: number
    verify_passed: number
    verify_failed: number
    fix_rate: string
    verify_rate: string
    workflow_duration_ms: number
  }
  workflow_completed: boolean
}

export const securityApi = {
  // 扫描管理
  createScan: (data: ScanRequest) => api.post<SecurityScan>('/security/scans', data),
  listScans: (page = 1, pageSize = 10) =>
    api.get<PaginatedResponse<SecurityScan>>(`/security/scans?page=${page}&page_size=${pageSize}`),
  getScan: (id: number) => api.get<SecurityScan>(`/security/scans/${id}`),
  deleteScan: (id: number) => api.delete<void>(`/security/scans/${id}`),

  // 日志管理
  listLogs: (params?: {
    page?: number
    page_size?: number
    severity?: string
    log_type?: string
    resolved?: boolean
  }) => {
    const query = new URLSearchParams()
    if (params?.page) query.set('page', String(params.page))
    if (params?.page_size) query.set('page_size', String(params.page_size))
    if (params?.severity) query.set('severity', params.severity)
    if (params?.log_type) query.set('log_type', params.log_type)
    if (params?.resolved !== undefined) query.set('resolved', String(params.resolved))
    return api.get<PaginatedResponse<SecurityLog>>(`/security/logs?${query.toString()}`)
  },

  getLog: (id: number) => api.get<SecurityLog>(`/security/logs/${id}`),

  // AI 配置
  getAiConfig: () => api.get<AiModelConfig>('/security/ai-config'),
  updateAiConfig: (data: { api_key?: string; api_base?: string; model?: string }) =>
    api.put<AiConfigUpdateResponse>('/security/ai-config', data),
  testAiConfig: () => api.post<{ success: boolean; message: string }>('/security/ai-config/test'),

  // AI 修复
  aiFix: (vulnerabilities: Array<Record<string, unknown>>, targetUrl = '') =>
    api.post<AiFixResult>('/security/ai-fix', { vulnerabilities, target_url: targetUrl }),

  // 修复操作
  fixLogs: (logIds: number[], confirmFix = false) =>
    api.post<SecurityLog[]>('/security/logs/fix', { log_ids: logIds, confirm_fix: confirmFix }),

  // 验证修复
  verifyFix: (logIds: number[]) =>
    api.post<VerifyResult>('/security/logs/verify', { log_ids: logIds }),

  // 仪表盘
  getDashboard: () => api.get<SecurityDashboard>('/security/dashboard'),

  // AI 一键安全扫描(返回漏洞列表供确认)
  runFullScan: (aiModel?: string) =>
    api.post<FullScanResult>('/security/scan-and-fix', aiModel ? { ai_model: aiModel } : {}),

  // AI 一键闭环修复(扫描→AI生成修复方案→自动应用→自动验证)
  runAutoFixScan: (aiModel?: string) =>
    api.post<AutoFixResult>('/security/scan-and-fix-auto', aiModel ? { ai_model: aiModel } : {}),

  // 快照管理
  listSnapshots: (page = 1, pageSize = 20, snapshotType?: string) => {
    const query = new URLSearchParams()
    query.set('page', String(page))
    query.set('page_size', String(pageSize))
    if (snapshotType) query.set('snapshot_type', snapshotType)
    return api.get<SnapshotListResponse>(`/security/snapshots?${query.toString()}`)
  },
  createSnapshot: (data: { name: string; description?: string; snapshot_type?: string }) =>
    api.post<Snapshot>('/security/snapshots', data),
  deleteSnapshot: (id: number) =>
    api.delete<{ success: boolean; message: string }>(`/security/snapshots/${id}`),
  restoreSnapshot: (id: number, confirm = false) =>
    api.post<{ success: boolean; message: string; restored: boolean }>(
      `/security/snapshots/${id}/restore`,
      { snapshot_id: id, confirm },
    ),
  getSnapshotConfig: () => api.get<SnapshotConfig>('/security/snapshots/config'),
  updateSnapshotConfig: (snapshotDir: string, maxSnapshots: number, retentionDays: number = 7) =>
    api.put<SnapshotConfig>(
      `/security/snapshots/config?snapshot_dir=${encodeURIComponent(snapshotDir)}&max_snapshots=${maxSnapshots}&retention_days=${retentionDays}`,
    ),
  cleanupSnapshots: () => api.post<SnapshotConfig>('/security/snapshots/cleanup'),
  testSnapshot: (id: number) =>
    api.post<SnapshotTestResult>(`/security/snapshots/${id}/test`),
}
