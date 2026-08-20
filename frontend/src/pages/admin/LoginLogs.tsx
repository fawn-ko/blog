// ===========================================================================
// 登录日志 — 多条件筛选 + AI 分析弹窗 + AI 配置入口
// ===========================================================================
import { useState, useEffect } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import {
  Search, Sparkles, Settings2, X, ChevronDown, ChevronUp,
  ExternalLink, Play, Save,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import {
  listLoginLogs, listAuditLogs, analyzeAuditLogs, updateLogAIConfig,
  getLogAIConfig, testLogAIConfig,
  type LoginLogQuery, type LogAIConfigUpdateBody,
} from '@/api/admin'

// ---------- 失败原因中文映射 ----------
const FAILURE_REASON_MAP: Record<string, string> = {
  user_not_found: '用户不存在',
  wrong_password: '密码错误',
  disabled: '账号已禁用',
  rate_limited: '触发限流',
}

export default function LoginLogs() {
  // ---------- 筛选状态 ----------
  const [query, setQuery] = useState<LoginLogQuery>({ page: 1, page_size: 20 })
  const [username, setUsername] = useState('')
  const [ip, setIp] = useState('')

  // ---------- AI 弹窗状态 ----------
  const [showAIModal, setShowAIModal] = useState(false)
  const [showAIConfig, setShowAIConfig] = useState(false)
  const [aiDateRange, setAiDateRange] = useState({ start: '', end: '' })
  const [aiFocus, setAiFocus] = useState<'security' | 'performance' | 'all'>('security')
  const [aiResult, setAiResult] = useState<string>('')
  const [aiAnalyzing, setAiAnalyzing] = useState(false)

  // ---------- AI 配置状态 ----------
  const [aiConfig, setAiConfig] = useState<LogAIConfigUpdateBody>({
    provider: 'deepseek',
    api_key: '',
    api_base: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    enabled: true,
    timeout: 30,
  })

  // ---------- 查询登录日志 ----------
  const { data, isLoading } = useQuery({
    queryKey: ['admin-login-logs', query],
    queryFn: () => listLoginLogs(query),
  })

  // ---------- 搜索 ----------
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setQuery((q) => ({
      ...q,
      username: username || undefined,
      ip: ip || undefined,
      page: 1,
    }))
  }

  // ---------- AI 分析 ----------
  const analyzeMutation = useMutation({
    mutationFn: () => analyzeAuditLogs({
      start_date: aiDateRange.start || undefined,
      end_date: aiDateRange.end || undefined,
      focus: aiFocus,
      max_logs: 100,
    }),
    onSuccess: (res) => {
      setAiResult(res.summary || JSON.stringify(res, null, 2))
      setAiAnalyzing(false)
      toast.success('AI 分析完成')
    },
    onError: (err: any) => {
      setAiAnalyzing(false)
      toast.error(err?.response?.data?.detail || 'AI 分析失败')
    },
  })

  const handleAnalyze = () => {
    setAiAnalyzing(true)
    setAiResult('')
    analyzeMutation.mutate()
  }

  // ---------- 加载 AI 配置 ----------
  const { data: loginAiConfig } = useQuery({
    queryKey: ['log-ai-config', 'login'],
    queryFn: () => getLogAIConfig('login'),
    enabled: showAIConfig,
  })

  // AI 配置加载成功后同步到表单
  useEffect(() => {
    if (loginAiConfig) {
      setAiConfig({
        provider: loginAiConfig.provider,
        api_key: '',
        api_base: loginAiConfig.api_base,
        model: loginAiConfig.model,
        enabled: loginAiConfig.enabled,
        timeout: loginAiConfig.timeout,
      })
    }
  }, [loginAiConfig])

  // ---------- 保存 AI 配置 ----------
  const saveAIConfigMutation = useMutation({
    mutationFn: () => updateLogAIConfig('login', aiConfig),
    onSuccess: () => toast.success('AI 配置已保存'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  // ---------- 测试 AI 配置 ----------
  const testAIConfigMutation = useMutation({
    mutationFn: () => testLogAIConfig('login'),
    onSuccess: (res: any) => toast.success(res.test_message || '连接测试成功'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '连接测试失败'),
  })

  const logs = data?.items ?? []

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">🔑 登录日志</h1>
          <p className="text-sm text-gray-400 mt-1">记录所有登录尝试(含成功/失败) · AI 智能分析异常行为</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAIConfig(true)}
            className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-1 hover:border-sakura-200"
          >
            <Settings2 className="w-4 h-4" /> AI 配置
          </button>
          <button
            onClick={() => setShowAIModal(true)}
            className="px-3 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 flex items-center gap-1"
          >
            <Sparkles className="w-4 h-4" /> AI 分析
          </button>
        </div>
      </div>

      {/* ---------- 筛选栏 ---------- */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="用户名"
            className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm w-40 outline-none focus:ring-2 focus:ring-sakura-200"
          />
          <input
            value={ip}
            onChange={(e) => setIp(e.target.value)}
            placeholder="IP地址"
            className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm w-40 outline-none focus:ring-2 focus:ring-sakura-200"
          />
          <button type="submit" className="btn-primary !py-2 text-sm flex items-center gap-1">
            <Search className="w-4 h-4" /> 搜索
          </button>
        </form>

        {/* 成功/失败筛选 */}
        <select
          value={query.success === undefined ? '' : String(query.success)}
          onChange={(e) => setQuery((q) => ({
            ...q,
            success: e.target.value === '' ? undefined : e.target.value === 'true',
            page: 1,
          }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        >
          <option value="">全部结果</option>
          <option value="true">仅成功</option>
          <option value="false">仅失败</option>
        </select>
      </div>

      {/* ---------- 日志表格 ---------- */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-400">加载中...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-gray-400">暂无登录记录</div>
        ) : (
          <table className="w-full">
            <thead className="bg-sakura-50/50 text-gray-600 text-sm">
              <tr>
                <th className="text-left p-4">用户名</th>
                <th className="text-left p-4">IP地址</th>
                <th className="text-center p-4">结果</th>
                <th className="text-left p-4 hidden md:table-cell">失败原因</th>
                <th className="text-left p-4">登录时间</th>
                <th className="text-left p-4 hidden lg:table-cell">User-Agent</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr
                  key={log.id}
                  className={`border-t border-sakura-50 hover:bg-sakura-50/30 transition ${
                    !log.success ? 'bg-red-50/30' : ''
                  }`}
                >
                  <td className="p-4 font-medium text-gray-800">{log.username}</td>
                  <td className="p-4 text-gray-600 text-sm font-mono">{log.ip}</td>
                  <td className="p-4 text-center">
                    <span className={`px-2 py-1 rounded-full text-xs ${
                      log.success
                        ? 'bg-green-100 text-green-600'
                        : 'bg-red-100 text-red-500'
                    }`}>
                      {log.success ? '成功' : '失败'}
                    </span>
                  </td>
                  <td className="p-4 text-sm hidden md:table-cell">
                    {log.failure_reason
                      ? (FAILURE_REASON_MAP[log.failure_reason] ?? log.failure_reason)
                      : '-'}
                  </td>
                  <td className="p-4 text-gray-500 text-sm">
                    {new Date(log.login_time).toLocaleString('zh-CN')}
                  </td>
                  <td className="p-4 text-gray-400 text-xs hidden lg:table-cell max-w-xs truncate">
                    {log.user_agent ?? '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ---------- 分页 ---------- */}
      {data && data.total_pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={() => setQuery((q) => ({ ...q, page: (q.page ?? 1) - 1 }))}
            disabled={(query.page ?? 1) <= 1}
            className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-sm disabled:opacity-40"
          >
            上一页
          </button>
          <span className="text-sm text-gray-500">
            第 {query.page} / {data.total_pages} 页 (共 {data.total} 条)
          </span>
          <button
            onClick={() => setQuery((q) => ({ ...q, page: (q.page ?? 1) + 1 }))}
            disabled={(query.page ?? 1) >= data.total_pages}
            className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-sm disabled:opacity-40"
          >
            下一页
          </button>
        </div>
      )}

      {/* ---------- AI 分析弹窗 ---------- */}
      {showAIModal && (
        <AIAnalysisModal
          dateRange={aiDateRange}
          setDateRange={setAiDateRange}
          focus={aiFocus}
          setFocus={setAiFocus}
          onAnalyze={handleAnalyze}
          analyzing={aiAnalyzing}
          result={aiResult}
          onClose={() => setShowAIModal(false)}
        />
      )}

      {/* ---------- AI 配置弹窗 ---------- */}
      {showAIConfig && (
        <AIConfigModal
          config={aiConfig}
          setConfig={setAiConfig}
          onSave={() => saveAIConfigMutation.mutate()}
          savePending={saveAIConfigMutation.isPending}
          onTest={() => testAIConfigMutation.mutate()}
          testPending={testAIConfigMutation.isPending}
          onClose={() => setShowAIConfig(false)}
        />
      )}
    </div>
  )
}

// ============================================================================
// AI 分析弹窗
// ============================================================================
function AIAnalysisModal({
  dateRange, setDateRange, focus, setFocus, onAnalyze, analyzing, result, onClose,
}: {
  dateRange: { start: string; end: string }
  setDateRange: (v: { start: string; end: string }) => void
  focus: 'security' | 'performance' | 'all'
  setFocus: (v: 'security' | 'performance' | 'all') => void
  onAnalyze: () => void
  analyzing: boolean
  result: string
  onClose: () => void
}) {
  const [showResult, setShowResult] = useState(true)

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
        {/* 头部 */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">登录日志 AI 分析</h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 内容 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 分析参数 */}
          <div className="space-y-4">
            <div>
              <label className="text-xs text-gray-500 block mb-1">日期范围</label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={dateRange.start}
                  onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
                  className="flex-1 px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
                />
                <span className="text-gray-400">至</span>
                <input
                  type="date"
                  value={dateRange.end}
                  onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
                  className="flex-1 px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
                />
              </div>
              <p className="text-xs text-gray-400 mt-1">留空则分析最近 7 天数据</p>
            </div>

            <div>
              <label className="text-xs text-gray-500 block mb-2">分析焦点</label>
              <div className="flex gap-2">
                {([
                  { value: 'security', label: '🔒 安全威胁' },
                  { value: 'performance', label: '⚡ 异常模式' },
                  { value: 'all', label: '📊 全面分析' },
                ] as const).map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setFocus(opt.value)}
                    className={cn(
                      'px-3 py-2 rounded-lg text-sm border transition',
                      focus === opt.value
                        ? 'bg-sakura-500 text-white border-sakura-500'
                        : 'bg-white text-gray-600 border-gray-200 hover:border-sakura-200'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 分析结果 */}
          {result && (
            <div className="border-t border-gray-100 pt-4">
              <button
                onClick={() => setShowResult(!showResult)}
                className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-2"
              >
                <span>分析结果</span>
                {showResult ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showResult && (
                <div className="bg-sakura-50/30 rounded-lg p-4 max-h-60 overflow-y-auto">
                  <pre className="text-sm text-gray-700 whitespace-pre-wrap font-sans">
                    {result}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 底部操作 */}
        <div className="flex items-center justify-between p-4 border-t border-gray-100">
          <p className="text-xs text-gray-400">AI 分析需要配置有效的 API Key</p>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm">
              关闭
            </button>
            <button
              onClick={onAnalyze}
              disabled={analyzing}
              className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2"
            >
              <Play className="w-4 h-4" />
              {analyzing ? '分析中...' : '开始分析'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// AI 配置弹窗
// ============================================================================
function AIConfigModal({
  config, setConfig, onSave, savePending, onTest, testPending, onClose,
}: {
  config: LogAIConfigUpdateBody
  setConfig: (v: LogAIConfigUpdateBody) => void
  onSave: () => void
  savePending: boolean
  onTest: () => void
  testPending: boolean
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
        {/* 头部 */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">登录日志 AI 配置</h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 配置表单 */}
        <div className="p-4 space-y-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">AI 服务商</label>
            <select
              value={config.provider}
              onChange={(e) => setConfig({ ...config, provider: e.target.value })}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
            >
              <option value="deepseek">DeepSeek</option>
              <option value="openai">OpenAI</option>
              <option value="qwen">阿里云千问</option>
              <option value="local">本地模型</option>
            </select>
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-1">API 地址</label>
            <input
              value={config.api_base}
              onChange={(e) => setConfig({ ...config, api_base: e.target.value })}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
            />
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-1">API Key</label>
            <input
              type="password"
              value={config.api_key}
              onChange={(e) => setConfig({ ...config, api_key: e.target.value })}
              placeholder="sk-..."
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
            />
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-1">模型</label>
            <input
              value={config.model}
              onChange={(e) => setConfig({ ...config, model: e.target.value })}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500 block mb-1">超时(秒)</label>
              <input
                type="number"
                value={config.timeout}
                onChange={(e) => setConfig({ ...config, timeout: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                  className="w-4 h-4 rounded"
                />
                <span className="text-sm text-gray-600">启用 AI 分析</span>
              </label>
            </div>
          </div>

          {/* 文档链接 */}
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <ExternalLink className="w-3 h-3" />
            <a href="https://docs.example.com/ai-config" target="_blank" rel="noreferrer" className="hover:text-sakura-500">
              查看配置文档
            </a>
          </div>
        </div>

        {/* 操作按钮 */}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-gray-100">
          <button
            onClick={onTest}
            disabled={testPending}
            className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm hover:border-sakura-200 disabled:opacity-40 flex items-center gap-2"
          >
            <Play className="w-4 h-4" />
            {testPending ? '测试中...' : '测试连接'}
          </button>
          <button
            onClick={onSave}
            disabled={savePending}
            className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            {savePending ? '保存中...' : '保存配置'}
          </button>
        </div>
      </div>
    </div>
  )
}