import { useEffect, useState, useCallback } from 'react'
import {
  Shield, AlertTriangle, AlertCircle, CheckCircle, XCircle,
  Activity, FileText, Zap, Play, RefreshCw, Trash2,
  ChevronDown, ChevronRight, Filter,
  Search, Wrench, Clock, Sparkles, Cpu,
  Eye, EyeOff, Check, X, Settings, HardDrive, Database,
  RotateCcw, FileCheck, Download,
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  securityApi, type SecurityDashboard, type SecurityLog,
  type SecurityScan, type AiModelConfig, type FullScanResult,
  type AutoFixResult, type AutoFixStepResult,
  type Snapshot as SnapshotType, type SnapshotConfig,
} from '@/api/security'

type Severity = 'critical' | 'high' | 'medium' | 'low'

const SEVERITY_CONFIG: Record<Severity, { bg: string; text: string; border: string; label: string; icon: typeof Shield }> = {
  critical: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-300', label: '严重', icon: XCircle },
  high: { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-300', label: '高危', icon: AlertTriangle },
  medium: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-300', label: '中危', icon: AlertCircle },
  low: { bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-300', label: '低危', icon: CheckCircle },
}

const SCAN_TYPES = [
  { value: 'full', label: '全量扫描', desc: '执行所有类型的安全测试' },
  { value: 'sql_injection', label: 'SQL 注入', desc: '检测 SQL 注入漏洞' },
  { value: 'xss', label: 'XSS 攻击', desc: '检测跨站脚本攻击' },
  { value: 'authentication', label: '认证授权', desc: '检测认证绕过和权限漏洞' },
  { value: 'security_headers', label: '安全响应头', desc: '检查 HTTP 安全响应头' },
  { value: 'rate_limiter', label: '限流机制', desc: '检测限流绕过可能性' },
  { value: 'information_disclosure', label: '信息泄露', desc: '检测敏感信息泄露' },
]

const LOG_TYPE_LABELS: Record<string, string> = {
  sql_injection: 'SQL 注入',
  xss: 'XSS 攻击',
  authentication: '认证漏洞',
  security_headers: '安全头',
  rate_limiter: '限流',
  information_disclosure: '信息泄露',
}

export default function SecurityManager() {
  const [dashboard, setDashboard] = useState<SecurityDashboard | null>(null)
  const [scans, setScans] = useState<SecurityScan[]>([])
  const [logs, setLogs] = useState<SecurityLog[]>([])
  const [loading, setLoading] = useState(false)
  const [running, setRunning] = useState(false)
  const [activeTab, setActiveTab] = useState<'dashboard' | 'logs' | 'scans' | 'ai-config'>('dashboard')

  const [logFilterSeverity, setLogFilterSeverity] = useState<Severity | ''>('')
  const [logFilterType, setLogFilterType] = useState<string>('')
  const [logFilterResolved, setLogFilterResolved] = useState<boolean | null>(null)
  const [expandedLogId, setExpandedLogId] = useState<number | null>(null)

  // AI 配置
  const [aiConfig, setAiConfig] = useState<AiModelConfig | null>(null)
  const [aiScanModel, setAiScanModel] = useState('')
  const [showAiConfigModal, setShowAiConfigModal] = useState(false)
  const [aiConfigForm, setAiConfigForm] = useState({ api_key: '', api_base: 'https://api.deepseek.com', model: 'deepseek-chat' })
  const [testingAi, setTestingAi] = useState(false)
  const [showApiKey, setShowApiKey] = useState(false)

  // 扫描结果 + 修复工作流
  const [scanResult, setScanResult] = useState<FullScanResult | null>(null)
  const [scanResultSelectedIds, setScanResultSelectedIds] = useState<number[]>([])
  const [showScanResult, setShowScanResult] = useState(false)
  const [fixStep, setFixStep] = useState<'none' | 'snapshot' | 'fix' | 'verify' | 'done'>('none')
  const [createdSnapshot, setCreatedSnapshot] = useState<SnapshotType | null>(null)
  const [showVerificationResult, setShowVerificationResult] = useState<{
    verified: number
    failed: number
    results: { id: number; verified: boolean; message: string }[]
  } | null>(null)
  const [fixProgress, setFixProgress] = useState('')

  // AI 一键闭环修复
  const [autoFixResult, setAutoFixResult] = useState<AutoFixResult | null>(null)
  const [autoFixRunning, setAutoFixRunning] = useState(false)
  const [autoFixStep, setAutoFixStep] = useState<string>('')
  const [showAiAnalysis, setShowAiAnalysis] = useState(true)
  const [showAiFixSuggestions, setShowAiFixSuggestions] = useState(true)

  // 快照配置
  const [snapshotConfig, setSnapshotConfig] = useState<SnapshotConfig | null>(null)

  const loadDashboard = useCallback(async () => {
    try {
      const data = await securityApi.getDashboard()
      setDashboard(data)
    } catch { /* ignore */ }
  }, [])

  const loadLogs = useCallback(async () => {
    try {
      const params: Record<string, string | number | undefined> = { page: 1, page_size: 50 }
      if (logFilterSeverity) params.severity = logFilterSeverity
      if (logFilterType) params.log_type = logFilterType
      if (logFilterResolved !== null) params.resolved = String(logFilterResolved)
      const data = await securityApi.listLogs(params)
      setLogs(data.items)
    } catch { /* ignore */ }
  }, [logFilterSeverity, logFilterType, logFilterResolved])

  const loadScans = useCallback(async () => {
    try {
      const data = await securityApi.listScans(1, 20)
      setScans(data.items)
    } catch { /* ignore */ }
  }, [])

  const loadAiConfig = useCallback(async () => {
    try {
      const data = await securityApi.getAiConfig()
      setAiConfig(data)
      if (data.model) setAiScanModel(data.model)
    } catch { /* ignore */ }
  }, [])

  const loadSnapshotConfig = useCallback(async () => {
    try {
      const data = await securityApi.getSnapshotConfig()
      setSnapshotConfig(data)
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    loadDashboard()
    loadLogs()
    loadScans()
    loadAiConfig()
    loadSnapshotConfig()
  }, [loadDashboard, loadLogs, loadScans, loadAiConfig, loadSnapshotConfig])

  // ---------- AI 一键安全扫描 ----------

  const handleRunFullScan = async () => {
    setRunning(true)
    try {
      const result = await securityApi.runFullScan(aiScanModel || undefined)
      setScanResult(result)
      setScanResultSelectedIds([])
      setShowScanResult(true)
      setFixStep('none')
      setCreatedSnapshot(null)
      toast.success(
        `扫描完成!风险等级:${result.risk_level},发现 ${result.vulnerabilities_found} 个漏洞`
      )
      loadLogs()
      loadScans()
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '扫描执行失败')
    } finally {
      setRunning(false)
    }
  }

  // ---------- 选择/全选漏洞 ----------

  const toggleSelectLog = (id: number) => {
    setScanResultSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const toggleSelectAll = () => {
    if (!scanResult) return
    const allIds = scanResult.vulnerability_logs.map((l) => l.id)
    if (scanResultSelectedIds.length === allIds.length) {
      setScanResultSelectedIds([])
    } else {
      setScanResultSelectedIds(allIds)
    }
  }

  // ---------- 完整修复工作流: 快照 -> 修复 -> 验证 ----------

  const handleStartFixWorkflow = async () => {
    if (!scanResult || scanResultSelectedIds.length === 0) {
      toast.error('请先选择要修复的漏洞')
      return
    }

    // 步骤1: 创建快照
    setFixStep('snapshot')
    setFixProgress('正在创建系统快照...')
    try {
      const snap = await securityApi.createSnapshot({
        name: `安全修复前快照 - ${new Date().toLocaleString('zh-CN')}`,
        description: `修复 ${scanResultSelectedIds.length} 个漏洞前的系统状态备份`,
        snapshot_type: 'scan_fix',
      })
      setCreatedSnapshot(snap)
      toast.success('快照创建成功!')

      // 步骤2: 应用修复
      setFixStep('fix')
      setFixProgress('正在应用修复方案...')
      await securityApi.fixLogs(scanResultSelectedIds, true)
      toast.success('修复已应用!')

      // 步骤3: 验证修复效果
      setFixStep('verify')
      setFixProgress('正在验证修复效果...')
      const verifyResult = await securityApi.verifyFix(scanResultSelectedIds)

      setShowVerificationResult({
        verified: verifyResult.verified,
        failed: verifyResult.results.length - verifyResult.verified,
        results: verifyResult.results,
      })

      setFixStep('done')
      setFixProgress('')

      if (verifyResult.verified === verifyResult.results.length) {
        toast.success(`所有 ${verifyResult.verified} 个漏洞修复验证通过!`)
      } else {
        toast.error(`${verifyResult.verified} 个通过,${verifyResult.results.length - verifyResult.verified} 个仍需修复`)
      }

      loadLogs()
      loadDashboard()
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '修复工作流执行失败')
      setFixStep('none')
      setFixProgress('')
    }
  }

  const handleResetFixWorkflow = () => {
    setFixStep('none')
    setFixProgress('')
    setCreatedSnapshot(null)
    setShowVerificationResult(null)
    setScanResult(null)
    setShowScanResult(false)
  }

  // ---------- AI 一键闭环修复(扫描→AI生成方案→自动修复→验证) ----------

  const handleAutoFixScan = async () => {
    setAutoFixRunning(true)
    setAutoFixResult(null)
    setAutoFixStep('scan')
    setFixProgress('🚀 启动 AI 一键闭环修复工作流...')

    try {
      // 模拟步骤进度反馈
      setTimeout(() => setAutoFixStep('ai_fix'), 100)
      setTimeout(() => setAutoFixStep('apply_fix'), 200)
      setTimeout(() => setAutoFixStep('verify'), 300)

      const result = await securityApi.runAutoFixScan(aiScanModel || undefined)
      setAutoFixResult(result)
      setAutoFixStep('done')

      if (result.workflow_completed) {
        toast.success(
          `✅ 闭环修复完成!扫描 ${result.vulnerabilities_found} 个漏洞,` +
          `AI修复 ${result.fix_applied} 个,` +
          `验证通过 ${result.verify_passed} 个`
        )
      } else {
        toast.error('修复工作流未正常完成')
      }

      loadLogs()
      loadDashboard()
      loadScans()
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || 'AI 一键修复执行失败')
      setAutoFixStep('')
    } finally {
      setAutoFixRunning(false)
      setFixProgress('')
    }
  }

  const handleResetAutoFix = () => {
    setAutoFixResult(null)
    setAutoFixStep('')
  }

  // ---------- AI 配置保存和测试 ----------

  const handleSaveAiConfig = async () => {
    try {
      setLoading(true)
      const result = await securityApi.updateAiConfig({
        api_key: aiConfigForm.api_key || undefined,
        api_base: aiConfigForm.api_base || undefined,
        model: aiConfigForm.model || undefined,
      })
      toast.success(result.message)
      setShowAiConfigModal(false)
      loadAiConfig()
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '配置保存失败')
    } finally {
      setLoading(false)
    }
  }

  const handleTestAiConfig = async () => {
    try {
      setTestingAi(true)
      const result = await securityApi.testAiConfig()
      if (result.success) {
        toast.success(result.message)
      } else {
        toast.error(result.message)
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '连接测试失败')
    } finally {
      setTestingAi(false)
    }
  }

  const openAiConfigModal = () => {
    setActiveTab('ai-config')
  }

  const loadExistingAiConfig = () => {
    // 加载已保存的 AI 配置用于编辑
    setAiConfigForm({
      api_key: '',
      api_base: aiConfig?.api_base || 'https://api.deepseek.com',
      model: aiConfig?.model || 'deepseek-chat',
    })
  }

  return (
    <div className="space-y-6">
      {/* 页面头部 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-sakura-100 rounded-lg">
            <Shield className="w-6 h-6 text-sakura-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">安全检测</h1>
            <p className="text-sm text-gray-500">漏洞扫描、修复和验证闭环管理</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={openAiConfigModal}
            className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium text-gray-700"
          >
            <Settings className="w-4 h-4" />
            AI 配置
          </button>
          <button
            onClick={handleRunFullScan}
            disabled={running || autoFixRunning}
            className="inline-flex items-center gap-2 px-4 py-2 bg-sakura-500 text-white rounded-lg hover:bg-sakura-600 text-sm font-medium disabled:opacity-50"
          >
            {running ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
            {running ? '扫描中...' : 'AI 一键安全扫描'}
          </button>
          <button
            onClick={handleAutoFixScan}
            disabled={running || autoFixRunning}
            className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-indigo-500 to-purple-500 text-white rounded-lg hover:from-indigo-600 hover:to-purple-600 text-sm font-medium disabled:opacity-50 shadow-lg shadow-indigo-500/20"
          >
            {autoFixRunning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {autoFixRunning ? '闭环修复中...' : 'AI 一键扫描修复'}
          </button>
        </div>
      </div>

      {/* AI 模型选择 + 当前状态 */}
      <div className="bg-white rounded-lg border border-gray-200 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-gray-500" />
              <span className="text-sm font-medium text-gray-700">扫描 AI 模型:</span>
            </div>
            <select
              value={aiScanModel}
              onChange={(e) => setAiScanModel(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
            >
              {aiConfig?.available_models.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
            {aiScanModel && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-700">
                <Sparkles className="w-3 h-3" />
                AI 增强分析
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {aiConfig?.model ? (
              <span className="inline-flex items-center gap-1 text-xs text-green-600">
                <Check className="w-3 h-3" />
                AI 已配置
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                <FileText className="w-3 h-3" />
                使用规则引擎
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Tab 切换 */}
      <div className="flex border-b border-gray-200">
        {[
          { key: 'dashboard', label: '仪表盘' },
          { key: 'logs', label: '漏洞日志' },
          { key: 'scans', label: '扫描历史' },
          { key: 'ai-config', label: 'AI 配置' },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition ${
              activeTab === tab.key
                ? 'border-sakura-500 text-sakura-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ============ 仪表盘 Tab ============ */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {dashboard && (
            <>
              {/* 统计卡片 */}
              <div className="grid grid-cols-5 gap-4">
                <StatCard
                  icon={<AlertTriangle className="w-6 h-6" />}
                  label="严重漏洞"
                  value={dashboard.critical_count}
                  color="red"
                />
                <StatCard
                  icon={<AlertCircle className="w-6 h-6" />}
                  label="高危漏洞"
                  value={dashboard.high_count}
                  color="orange"
                />
                <StatCard
                  icon={<Search className="w-6 h-6" />}
                  label="中危漏洞"
                  value={dashboard.medium_count}
                  color="yellow"
                />
                <StatCard
                  icon={<CheckCircle className="w-6 h-6" />}
                  label="低危漏洞"
                  value={dashboard.low_count}
                  color="green"
                />
                <StatCard
                  icon={<Activity className="w-6 h-6" />}
                  label="未解决"
                  value={dashboard.unresolved_count}
                  color="gray"
                />
              </div>

              {/* 最近漏洞 */}
              <div className="bg-white rounded-lg border border-gray-200 p-4">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">最近漏洞日志</h3>
                {dashboard.recent_logs.length > 0 ? (
                  <div className="space-y-2">
                    {dashboard.recent_logs.slice(0, 5).map((log) => {
                      const cfg = SEVERITY_CONFIG[log.severity as Severity]
                      return (
                        <div key={log.id} className={`p-3 rounded ${cfg.bg} border ${cfg.border}`}>
                          <div className="flex items-center gap-2">
                            <cfg.icon className={`w-4 h-4 ${cfg.text}`} />
                            <span className={`text-sm font-medium ${cfg.text}`}>{cfg.label}</span>
                            <span className="text-sm text-gray-700">{log.title}</span>
                            {log.resolved && (
                              <span className="ml-auto text-xs text-green-600">已修复</span>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">暂无漏洞日志</p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ============ 漏洞日志 Tab ============ */}
      {activeTab === 'logs' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <select
              value={logFilterSeverity}
              onChange={(e) => setLogFilterSeverity(e.target.value as Severity | '')}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
            >
              <option value="">所有严重性</option>
              <option value="critical">严重</option>
              <option value="high">高危</option>
              <option value="medium">中危</option>
              <option value="low">低危</option>
            </select>
            <select
              value={logFilterType}
              onChange={(e) => setLogFilterType(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
            >
              <option value="">所有类型</option>
              {Object.entries(LOG_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button
              onClick={() => {
                setLogFilterSeverity('')
                setLogFilterType('')
                setLogFilterResolved(null)
              }}
              className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
            >
              重置筛选
            </button>
          </div>

          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">严重性</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">类型</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">标题</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">端点</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">状态</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">时间</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const cfg = SEVERITY_CONFIG[log.severity as Severity]
                  const expanded = expandedLogId === log.id
                  return (
                    <>
                      <tr
                        key={log.id}
                        onClick={() => setExpandedLogId(expanded ? null : log.id)}
                        className={`border-b border-gray-100 cursor-pointer hover:bg-gray-50 ${expanded ? 'bg-gray-50' : ''}`}
                      >
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${cfg.bg} ${cfg.text}`}>
                            <cfg.icon className="w-3 h-3" />
                            {cfg.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">{LOG_TYPE_LABELS[log.log_type] || log.log_type}</td>
                        <td className="px-4 py-3 text-sm text-gray-900">{log.title}</td>
                        <td className="px-4 py-3 text-sm text-gray-500 font-mono">{log.target_endpoint}</td>
                        <td className="px-4 py-3">
                          {log.resolved ? (
                            <span className="text-xs text-green-600">已修复</span>
                          ) : (
                            <span className="text-xs text-red-600">未修复</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500">{log.created_at ? new Date(log.created_at).toLocaleString('zh-CN') : '-'}</td>
                      </tr>
                      {expanded && (
                        <tr key={`detail-${log.id}`} className="bg-gray-50">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="text-sm text-gray-700 space-y-1">
                              {log.description && <p><strong>描述:</strong> {log.description}</p>}
                              {log.attack_vector && <p><strong>攻击向量:</strong> {log.attack_vector}</p>}
                              {log.payload && <p><strong>Payload:</strong> <code className="bg-gray-200 px-2 py-0.5 rounded text-xs">{log.payload}</code></p>}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  )
                })}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-gray-500">暂无日志</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============ 扫描历史 Tab ============ */}
      {activeTab === 'scans' && (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">扫描名称</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">类型</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">风险等级</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">漏洞数</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">AI 模型</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">时间</th>
              </tr>
            </thead>
            <tbody>
              {scans.map((scan) => (
                <tr key={scan.id} className="border-b border-gray-100">
                  <td className="px-4 py-3 text-sm text-gray-900">{scan.name}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">{scan.scan_type}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                      scan.risk_level === 'high' || scan.risk_level === 'critical' ? 'bg-red-100 text-red-700' :
                      scan.risk_level === 'medium' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
                    }`}>
                      {scan.risk_level}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-900">{scan.vulnerabilities_found}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">
                    {scan.ai_model ? <span className="text-blue-600">{scan.ai_model}</span> : <span className="text-gray-400">规则引擎</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">{scan.started_at ? new Date(scan.started_at).toLocaleString('zh-CN') : '-'}</td>
                </tr>
              ))}
              {scans.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">暂无扫描记录</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ============ AI 配置 Tab ============ */}
      {activeTab === 'ai-config' && (
        <div className="space-y-4">
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">AI 模型配置</h3>
            <div className="space-y-4 max-w-md">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">API Key</label>
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={aiConfigForm.api_key}
                    onChange={(e) => setAiConfigForm({ ...aiConfigForm, api_key: e.target.value })}
                    placeholder="sk-..."
                    className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg text-sm"
                  />
                  <button
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-gray-500 mt-1">Key 存储在服务器内存中，重启后需要重新设置</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">API 地址</label>
                <input
                  type="text"
                  value={aiConfigForm.api_base}
                  onChange={(e) => setAiConfigForm({ ...aiConfigForm, api_base: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">默认模型</label>
                <select
                  value={aiConfigForm.model}
                  onChange={(e) => setAiConfigForm({ ...aiConfigForm, model: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                >
                  <option value="deepseek-chat">deepseek-chat</option>
                  <option value="deepseek-reasoner">deepseek-reasoner</option>
                  <option value="deepseek-chat-thinking">deepseek-chat-thinking</option>
                </select>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={handleSaveAiConfig}
                  disabled={loading}
                  className="px-4 py-2 bg-sakura-500 text-white rounded-lg text-sm font-medium hover:bg-sakura-600 disabled:opacity-50"
                >
                  {loading ? '保存中...' : '保存配置'}
                </button>
                <button
                  onClick={handleTestAiConfig}
                  disabled={testingAi}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
                >
                  {testingAi ? '测试中...' : '测试连接'}
                </button>
              </div>
            </div>
          </div>

          {/* 快照配置 */}
          {snapshotConfig && (
            <div className="bg-white rounded-lg border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">快照配置</h3>
                <a
                  href="/admin/snapshots"
                  className="text-sm text-sakura-500 hover:text-sakura-600"
                >
                  前往快照管理 →
                </a>
              </div>
              <div className="grid grid-cols-4 gap-4 max-w-lg">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">存储路径</label>
                  <p className="text-sm font-medium text-gray-900">{snapshotConfig.snapshot_dir}</p>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">最大数量</label>
                  <p className="text-sm font-medium text-gray-900">{snapshotConfig.max_snapshots}</p>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">保留天数</label>
                  <p className="text-sm font-medium text-gray-900">{snapshotConfig.retention_days || 7}</p>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">当前快照</label>
                  <p className="text-sm font-medium text-gray-900">{snapshotConfig.current_count}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============ 扫描结果弹窗(完整修复工作流) ============ */}
      {showScanResult && scanResult && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => fixStep === 'none' && setShowScanResult(false)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            {/* 头部 */}
            <div className="p-6 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-full ${
                    scanResult.risk_level === 'critical' ? 'bg-red-200' :
                    scanResult.risk_level === 'high' ? 'bg-red-100' :
                    scanResult.risk_level === 'medium' ? 'bg-yellow-100' :
                    scanResult.risk_level === 'passed' ? 'bg-green-100' :
                    scanResult.risk_level === 'unknown' ? 'bg-gray-100' : 'bg-green-100'
                  }`}>
                    <Shield className={`w-6 h-6 ${
                      scanResult.risk_level === 'critical' ? 'text-red-700' :
                      scanResult.risk_level === 'high' ? 'text-red-600' :
                      scanResult.risk_level === 'medium' ? 'text-yellow-600' :
                      scanResult.risk_level === 'passed' ? 'text-green-600' :
                      scanResult.risk_level === 'unknown' ? 'text-gray-500' : 'text-green-600'
                    }`} />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">安全扫描完成</h2>
                    <p className="text-sm text-gray-500">
                      风险等级: <span className={`font-semibold ${
                        scanResult.risk_level === 'critical' ? 'text-red-700' :
                        scanResult.risk_level === 'high' ? 'text-red-600' :
                        scanResult.risk_level === 'medium' ? 'text-yellow-600' :
                        scanResult.risk_level === 'passed' ? 'text-green-600' :
                        scanResult.risk_level === 'unknown' ? 'text-gray-500' : 'text-green-600'
                      }`}>{scanResult.risk_level === 'unknown' ? '未知' : scanResult.risk_level === 'passed' ? '已通过' : scanResult.risk_level}</span>
                      {' · '}
                      漏洞: <span className="font-semibold text-red-600">{scanResult.vulnerabilities_found}</span>
                      {' · '}
                      测试: <span className="font-semibold text-gray-700">{scanResult.total_tests}</span>
                      {scanResult.ai_model_used && (
                        <span className="ml-1 text-blue-600">· AI: {scanResult.ai_model_used}</span>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => fixStep === 'none' && setShowScanResult(false)}
                  disabled={fixStep !== 'none'}
                  className="text-gray-400 hover:text-gray-600 disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 修复进度指示 */}
              {fixStep !== 'none' && (
                <div className="mt-4 bg-gray-50 rounded-lg p-4">
                  <div className="flex items-center justify-between">
                    {[
                      { key: 'snapshot', label: '创建快照' },
                      { key: 'fix', label: '应用修复' },
                      { key: 'verify', label: '验证效果' },
                      { key: 'done', label: '完成' },
                    ].map((step, idx) => {
                      const order = ['snapshot', 'fix', 'verify', 'done']
                      const currentIdx = order.indexOf(fixStep)
                      const isActive = order.indexOf(step.key) === currentIdx
                      const isDone = order.indexOf(step.key) < currentIdx
                      return (
                        <div key={step.key} className="flex items-center gap-2">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                            isDone ? 'bg-green-500 text-white' :
                            isActive ? 'bg-sakura-500 text-white animate-pulse' : 'bg-gray-200 text-gray-500'
                          }`}>
                            {isDone ? <Check className="w-4 h-4" /> : idx + 1}
                          </div>
                          <span className={`text-xs ${isActive ? 'font-semibold text-gray-900' : isDone ? 'text-green-600' : 'text-gray-500'}`}>
                            {step.label}
                          </span>
                          {idx < 3 && <div className={`w-8 h-0.5 ${isDone ? 'bg-green-500' : 'bg-gray-200'}`} />}
                        </div>
                      )
                    })}
                  </div>
                  {fixProgress && (
                    <p className="mt-2 text-sm text-gray-600 text-center">{fixProgress}</p>
                  )}
                </div>
              )}

              {/* 漏洞类型统计 */}
              <div className="mt-4 grid grid-cols-6 gap-2">
                {Object.entries(scanResult.summary).map(([key, count]) => (
                  <div key={key} className={`text-center p-2 rounded ${count > 0 ? 'bg-red-50 border border-red-200' : 'bg-gray-50 border border-gray-200'}`}>
                    <div className={`text-sm font-bold ${count > 0 ? 'text-red-600' : 'text-gray-400'}`}>{count}</div>
                    <div className="text-xs text-gray-500">{LOG_TYPE_LABELS[key] || key}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* 漏洞列表 + AI 分析(可滚动) */}
            <div className="flex-1 overflow-y-auto">
              {/* AI 分析结果(可折叠) */}
              {scanResult.ai_analysis?.analysis && (
                <div className="mx-6 mt-4 border border-blue-200 rounded-lg overflow-hidden">
                  <button
                    onClick={() => setShowAiAnalysis(!showAiAnalysis)}
                    className="w-full flex items-center gap-2 p-3 bg-gradient-to-r from-blue-50 to-purple-50 hover:from-blue-100 hover:to-purple-100 transition"
                  >
                    <Sparkles className="w-4 h-4 text-blue-500" />
                    <span className="text-sm font-semibold text-blue-700">AI 智能分析报告</span>
                    {scanResult.ai_analysis.model_used && (
                      <span className="text-xs text-blue-500">(模型: {scanResult.ai_analysis.model_used})</span>
                    )}
                    <ChevronDown className={`w-4 h-4 ml-auto text-blue-400 transition-transform ${showAiAnalysis ? 'rotate-180' : ''}`} />
                  </button>
                  {showAiAnalysis && (
                    <div className="p-4 bg-white">
                      <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">
                        {scanResult.ai_analysis.analysis}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* AI 修复方案建议(可折叠) */}
              {scanResult.ai_fix_suggestions && (
                <div className="mx-6 mt-4 border border-green-200 rounded-lg overflow-hidden">
                  <button
                    onClick={() => setShowAiFixSuggestions(!showAiFixSuggestions)}
                    className="w-full flex items-center gap-2 p-3 bg-gradient-to-r from-green-50 to-teal-50 hover:from-green-100 hover:to-teal-100 transition"
                  >
                    <Wrench className="w-4 h-4 text-green-600" />
                    <span className="text-sm font-semibold text-green-700">AI 修复方案建议</span>
                    {scanResult.ai_fix_suggestions.fixes && scanResult.ai_fix_suggestions.fixes.length > 0 && (
                      <span className="text-xs text-green-500">({scanResult.ai_fix_suggestions.fixes.length} 个方案)</span>
                    )}
                    {scanResult.ai_fix_suggestions.message && (
                      <span className="text-xs text-green-600 ml-auto">{scanResult.ai_fix_suggestions.message}</span>
                    )}
                    <ChevronDown className={`w-4 h-4 text-green-400 transition-transform ${showAiFixSuggestions ? 'rotate-180' : ''}`} />
                  </button>
                  {showAiFixSuggestions && (
                    <div className="p-4 bg-white">
                      {scanResult.ai_fix_suggestions.fixes && scanResult.ai_fix_suggestions.fixes.length > 0 ? (
                        <div className="space-y-3">
                          {scanResult.ai_fix_suggestions.fixes.map((fix, idx) => (
                            <details key={idx} className="group p-3 bg-green-50/50 rounded border border-green-100 cursor-pointer">
                              <summary className="flex items-center gap-2 list-none">
                                <span className="text-xs px-2 py-0.5 bg-green-100 text-green-700 rounded font-medium">
                                  {LOG_TYPE_LABELS[fix.vuln_type] || fix.vuln_type}
                                </span>
                                <ChevronRight className="w-3 h-3 text-green-500 transition-transform group-open:rotate-90" />
                                <span className="text-xs text-gray-500">{fix.fix_solution?.slice(0, 60)}...</span>
                              </summary>
                              <div className="mt-2 space-y-2">
                                {fix.root_cause && (
                                  <p className="text-xs text-gray-600">
                                    <span className="font-medium text-gray-700">根因:</span> {fix.root_cause}
                                  </p>
                                )}
                                {fix.fix_solution && (
                                  <p className="text-xs text-gray-700">
                                    <span className="font-medium text-gray-800">方案:</span> {fix.fix_solution}
                                  </p>
                                )}
                                {fix.code_fix && (
                                  <pre className="mt-2 p-2 bg-gray-900 text-green-300 text-xs rounded overflow-x-auto font-mono max-h-40">
                                    {fix.code_fix}
                                  </pre>
                                )}
                                {fix.files_to_modify && fix.files_to_modify.length > 0 && (
                                  <p className="text-xs text-gray-500">
                                    <span className="font-medium">需修改:</span> {fix.files_to_modify.join(', ')}
                                  </p>
                                )}
                              </div>
                            </details>
                          ))}
                        </div>
                      ) : scanResult.ai_fix_suggestions.raw_response ? (
                        <p className="text-xs text-gray-700 whitespace-pre-wrap leading-relaxed">
                          {scanResult.ai_fix_suggestions.raw_response}
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>
              )}

              {/* 漏洞列表 */}
              <div className="p-6">
              {fixStep === 'none' && scanResult.vulnerability_logs.length > 0 && (
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-sm text-gray-600">
                    选择要修复的漏洞 ({scanResultSelectedIds.length}/{scanResult.vulnerability_logs.length})
                  </span>
                  <button
                    onClick={toggleSelectAll}
                    className="text-xs text-sakura-500 hover:text-sakura-600"
                  >
                    {scanResultSelectedIds.length === scanResult.vulnerability_logs.length ? '取消全选' : '全选'}
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {scanResult.vulnerability_logs.map((log) => {
                  const cfg = SEVERITY_CONFIG[log.severity as Severity]
                  const isSelected = scanResultSelectedIds.includes(log.id)
                  return (
                    <div
                      key={log.id}
                      onClick={() => fixStep === 'none' && toggleSelectLog(log.id)}
                      className={`p-3 rounded border cursor-pointer transition ${
                        isSelected ? `${cfg.bg} ${cfg.border} ring-2 ring-sakura-300` : 'bg-white border-gray-200 hover:border-gray-300'
                      } ${fixStep !== 'none' ? 'cursor-default' : ''}`}
                    >
                      <div className="flex items-start gap-3">
                        {fixStep === 'none' && (
                          <div className={`mt-1 w-4 h-4 rounded border-2 flex items-center justify-center ${
                            isSelected ? 'bg-sakura-500 border-sakura-500' : 'border-gray-300'
                          }`}>
                            {isSelected && <Check className="w-3 h-3 text-white" />}
                          </div>
                        )}
                        <div className={`p-1 rounded ${cfg.bg}`}>
                          <cfg.icon className={`w-4 h-4 ${cfg.text}`} />
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-gray-900">{log.title}</span>
                            <span className={`text-xs px-1.5 py-0.5 rounded ${cfg.bg} ${cfg.text}`}>{cfg.label}</span>
                            <span className="text-xs text-gray-500">{LOG_TYPE_LABELS[log.log_type]}</span>
                          </div>
                          {log.target_endpoint && (
                            <p className="text-xs text-gray-500 mt-0.5 font-mono">{log.target_endpoint}</p>
                          )}
                          {log.payload && (
                            <p className="text-xs text-gray-400 mt-0.5 truncate">Payload: {log.payload}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
                {scanResult.vulnerability_logs.length === 0 && (
                  <div className="text-center py-12 text-gray-400">
                    <CheckCircle className="w-12 h-12 mx-auto mb-2 text-green-500" />
                    <p>扫描完成,未发现漏洞</p>
                  </div>
                )}
              </div>
            </div>

            {/* 创建的快照信息 */}
            {createdSnapshot && fixStep !== 'none' && (
              <div className="mx-6 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-blue-600" />
                  <span className="text-sm text-blue-800">
                    已创建快照: <strong>{createdSnapshot.name}</strong>
                  </span>
                </div>
              </div>
            )}

            {/* 修复结果展示 */}
            {showVerificationResult && fixStep === 'done' && (
              <div className="mx-6 p-4 bg-gray-50 border border-gray-200 rounded-lg">
                <h3 className="text-sm font-semibold text-gray-900 mb-3">修复验证结果</h3>
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div className="p-3 bg-green-50 border border-green-200 rounded text-center">
                    <div className="text-2xl font-bold text-green-600">{showVerificationResult.verified}</div>
                    <div className="text-xs text-green-700">验证通过</div>
                  </div>
                  <div className={`p-3 ${showVerificationResult.failed === 0 ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'} rounded text-center`}>
                    <div className={`text-2xl font-bold ${showVerificationResult.failed === 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {showVerificationResult.failed}
                    </div>
                    <div className={`text-xs ${showVerificationResult.failed === 0 ? 'text-green-700' : 'text-red-700'}`}>
                      验证失败
                    </div>
                  </div>
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {showVerificationResult.results.map((r) => (
                    <div key={r.id} className={`flex items-center gap-2 text-xs ${r.verified ? 'text-green-700' : 'text-red-700'}`}>
                      {r.verified ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {r.message}
                    </div>
                  ))}
                </div>
              </div>
            )}

            </div>

            {/* 底部操作 */}
            <div className="p-6 border-t border-gray-200">
              {fixStep === 'none' ? (
                <div className="flex gap-3">
                  <button
                    onClick={() => setShowScanResult(false)}
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    暂不修复
                  </button>
                  <button
                    onClick={handleStartFixWorkflow}
                    disabled={scanResultSelectedIds.length === 0}
                    className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                  >
                    开始修复工作流 ({scanResultSelectedIds.length})
                  </button>
                </div>
              ) : fixStep === 'done' ? (
                <div className="flex gap-3">
                  <button
                    onClick={handleResetFixWorkflow}
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    完成
                  </button>
                  {createdSnapshot && showVerificationResult && showVerificationResult.failed > 0 && (
                    <button
                      onClick={() => {
                        setShowScanResult(false)
                        window.location.href = '/admin/snapshots'
                      }}
                      className="flex-1 px-4 py-2 bg-orange-600 text-white rounded-lg text-sm font-medium hover:bg-orange-700"
                    >
                      前往快照管理回滚
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-center">
                  <RefreshCw className="w-5 h-5 animate-spin text-sakura-500 mx-auto" />
                  <p className="mt-2 text-sm text-gray-600">{fixProgress}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI 一键闭环修复结果 */}
      {autoFixRunning && (
        <div className="bg-white rounded-xl border border-indigo-200 p-6 shadow-lg">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-indigo-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-800">AI 一键闭环修复工作流执行中</h3>
          </div>
          <div className="flex items-center gap-4">
            {[
              { key: 'scan', label: '安全扫描' },
              { key: 'ai_fix', label: 'AI 生成方案' },
              { key: 'apply_fix', label: '自动应用修复' },
              { key: 'verify', label: '验证修复效果' },
            ].map((step, i) => {
              const isActive = autoFixStep === step.key
              const isDone = ['scan', 'ai_fix', 'apply_fix'].indexOf(autoFixStep) > ['scan', 'ai_fix', 'apply_fix'].indexOf(step.key) || autoFixStep === 'done'
              return (
                <div key={step.key} className="flex items-center gap-2">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium
                    ${isDone ? 'bg-green-500 text-white' : isActive ? 'bg-indigo-500 text-white animate-pulse' : 'bg-gray-100 text-gray-400'}`}>
                    {isDone ? <Check className="w-4 h-4" /> : i + 1}
                  </div>
                  <span className={`text-sm ${isActive ? 'text-indigo-600 font-medium' : isDone ? 'text-green-600' : 'text-gray-400'}`}>{step.label}</span>
                  {i < 3 && <div className="w-8 h-0.5 bg-gray-200" />}
                </div>
              )
            })}
          </div>
          {fixProgress && <p className="mt-4 text-sm text-gray-600">{fixProgress}</p>}
        </div>
      )}

      {autoFixResult && !autoFixRunning && (
        <div className="bg-white rounded-xl border border-indigo-200 p-6 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-green-600" />
              </div>
              <h3 className="text-lg font-semibold text-gray-800">AI 一键闭环修复结果</h3>
              <span className={`px-2 py-0.5 rounded text-xs font-medium ${autoFixResult.workflow_completed ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {autoFixResult.workflow_completed ? '工作流完成' : '工作流异常'}
              </span>
            </div>
            <button
              onClick={handleResetAutoFix}
              className="text-sm text-gray-500 hover:text-gray-700"
            >
              关闭
            </button>
          </div>

          {/* 总体指标 */}
          <div className="grid grid-cols-6 gap-3 mb-4">
            <div className="bg-red-50 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-red-600">{autoFixResult.vulnerabilities_found}</p>
              <p className="text-xs text-red-500">发现漏洞</p>
            </div>
            <div className="bg-blue-50 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-blue-600">{autoFixResult.fix_applied}</p>
              <p className="text-xs text-blue-500">AI 修复数</p>
            </div>
            <div className="bg-green-50 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-green-600">{autoFixResult.verify_passed}</p>
              <p className="text-xs text-green-500">验证通过</p>
            </div>
            <div className={`rounded-lg p-3 text-center ${autoFixResult.verify_failed > 0 ? 'bg-orange-50' : 'bg-gray-50'}`}>
              <p className={`text-2xl font-bold ${autoFixResult.verify_failed > 0 ? 'text-orange-600' : 'text-gray-400'}`}>{autoFixResult.verify_failed}</p>
              <p className={`text-xs ${autoFixResult.verify_failed > 0 ? 'text-orange-500' : 'text-gray-400'}`}>验证未通过</p>
            </div>
            <div className="bg-purple-50 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-purple-600">{autoFixResult.summary.fix_rate}</p>
              <p className="text-xs text-purple-500">修复率</p>
            </div>
            <div className="bg-teal-50 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-teal-600">{autoFixResult.summary.verify_rate}</p>
              <p className="text-xs text-teal-500">验证通过率</p>
            </div>
          </div>

          {/* 执行步骤详情 */}
          <div className="mb-4">
            <h4 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
              <Activity className="w-4 h-4" /> 执行步骤详情
            </h4>
            <div className="space-y-2">
              {autoFixResult.steps.map((step: AutoFixStepResult, idx: number) => (
                <div key={idx} className={`flex items-center gap-3 p-2 rounded border ${
                  step.status === 'success' ? 'border-green-200 bg-green-50' :
                  step.status === 'warning' ? 'border-yellow-200 bg-yellow-50' :
                  step.status === 'failed' ? 'border-red-200 bg-red-50' :
                  'border-gray-200 bg-gray-50'
                }`}>
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium ${
                    step.status === 'success' ? 'bg-green-500 text-white' :
                    step.status === 'warning' ? 'bg-yellow-500 text-white' :
                    step.status === 'failed' ? 'bg-red-500 text-white' :
                    'bg-gray-300 text-white'
                  }`}>
                    {step.status === 'success' ? <Check className="w-3 h-3" /> : step.status === 'failed' ? <X className="w-3 h-3" /> : idx + 1}
                  </span>
                  <span className="text-sm font-medium text-gray-800 min-w-[80px]">
                    {step.step === 'scan' ? '安全扫描' :
                     step.step === 'ai_fix' ? 'AI 生成修复方案' :
                     step.step === 'apply_fix' ? '自动应用修复' :
                     step.step === 'verify' ? '验证修复效果' : step.step}
                  </span>
                  <span className="text-sm text-gray-600 flex-1">{step.message}</span>
                  <span className="text-xs text-gray-400">{step.duration_ms}ms</span>
                </div>
              ))}
            </div>
          </div>

          {/* AI 修复方案详情 */}
          {autoFixResult.ai_fix_suggestions?.fixes && autoFixResult.ai_fix_suggestions.fixes.length > 0 && (
            <div className="mb-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                <Wrench className="w-4 h-4" /> AI 生成的修复方案
              </h4>
              <div className="grid grid-cols-2 gap-3">
                {autoFixResult.ai_fix_suggestions.fixes.map((fix, idx) => (
                  <div key={idx} className="p-3 bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-200 rounded-lg">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded text-xs font-medium">
                        {fix.vuln_type}
                      </span>
                    </div>
                    {fix.root_cause && <p className="text-xs text-gray-600 mb-1"><span className="font-medium">根因:</span> {fix.root_cause}</p>}
                    {fix.fix_solution && <p className="text-xs text-gray-600 mb-1"><span className="font-medium">方案:</span> {fix.fix_solution}</p>}
                    {fix.code_fix && (
                      <div className="mt-2 p-2 bg-white rounded border border-indigo-100">
                        <p className="text-xs font-medium text-gray-700 mb-1">代码修复示例:</p>
                        <pre className="text-xs text-gray-600 whitespace-pre-wrap font-mono">{fix.code_fix}</pre>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 漏洞修复状态列表 */}
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
              <FileCheck className="w-4 h-4" /> 漏洞修复与验证详情
            </h4>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {autoFixResult.vulnerability_logs.slice(0, 20).map((log) => (
                <div key={log.id} className="flex items-start gap-2 p-2 bg-gray-50 rounded border border-gray-100">
                  <div className={`w-2 h-2 rounded-full mt-1.5 ${
                    log.resolved ? 'bg-green-500' : 'bg-red-500'
                  }`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-800">
                        {LOG_TYPE_LABELS[log.log_type] || log.log_type}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-xs ${
                        log.resolved ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                      }`}>
                        {log.resolved ? '已修复' : '未修复'}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-xs ${
                        log.severity === 'critical' ? 'bg-red-100 text-red-700' :
                        log.severity === 'high' ? 'bg-orange-100 text-orange-700' :
                        log.severity === 'medium' ? 'bg-yellow-100 text-yellow-700' :
                        'bg-green-100 text-green-700'
                      }`}>
                        {SEVERITY_CONFIG[log.severity as Severity]?.label || log.severity}
                      </span>
                    </div>
                    {log.verification && (
                      <p className="text-xs text-gray-500 mt-0.5 truncate">{log.verification}</p>
                    )}
                  </div>
                </div>
              ))}
              {autoFixResult.vulnerability_logs.length > 20 && (
                <p className="text-xs text-gray-400 text-center pt-1">
                  仅显示前 20 条,共 {autoFixResult.vulnerability_logs.length} 条
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------- 辅助组件 ----------

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode
  label: string
  value: number
  color: 'red' | 'orange' | 'yellow' | 'green' | 'gray'
}) {
  const colors = {
    red: 'bg-red-100 text-red-600',
    orange: 'bg-orange-100 text-orange-600',
    yellow: 'bg-yellow-100 text-yellow-600',
    green: 'bg-green-100 text-green-600',
    gray: 'bg-gray-100 text-gray-600',
  }
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-full ${colors[color]}`}>{icon}</div>
        <div>
          <div className="text-2xl font-bold text-gray-900">{value}</div>
          <div className="text-sm text-gray-500">{label}</div>
        </div>
      </div>
    </div>
  )
}
