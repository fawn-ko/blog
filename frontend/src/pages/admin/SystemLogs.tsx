// ===========================================================================
// 系统日志 — 多条件筛选 + AI 配置 + AI 分析
// ===========================================================================
import { useState, Fragment, useEffect } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import {
  Search, RefreshCw, FileText, ChevronDown, ChevronUp,
  ExternalLink, AlertTriangle, XCircle, Info, Sparkles,
  Settings2, Eye, EyeOff, Zap, ShieldCheck, AlertCircle,
  TrendingUp, Cpu, Play, X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import {
  listSystemLogs, type SystemLogQuery, type SystemLogEntry,
  getLogAIConfig, updateLogAIConfig, testLogAIConfig, analyzeSystemLogs,
  type LogAIConfig, type LogAIConfigUpdateBody, type SystemLogAnalysisResult,
} from '@/api/admin'

// ---------- 日志级别样式 ----------
const LEVEL_STYLES: Record<string, { bg: string; text: string; icon: React.ReactNode }> = {
  DEBUG: { bg: 'bg-gray-100', text: 'text-gray-600', icon: <Info className="w-3 h-3" /> },
  INFO: { bg: 'bg-sky-100', text: 'text-sky-600', icon: <Info className="w-3 h-3" /> },
  WARNING: { bg: 'bg-amber-100', text: 'text-amber-600', icon: <AlertTriangle className="w-3 h-3" /> },
  ERROR: { bg: 'bg-red-100', text: 'text-red-600', icon: <XCircle className="w-3 h-3" /> },
  CRITICAL: { bg: 'bg-red-200', text: 'text-red-700', icon: <XCircle className="w-3 h-3" /> },
}

// 风险等级样式
const RISK_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  critical: { bg: 'bg-red-100', text: 'text-red-700', label: '严重风险' },
  medium: { bg: 'bg-amber-100', text: 'text-amber-700', label: '中等风险' },
  low: { bg: 'bg-green-100', text: 'text-green-700', label: '低风险' },
}

export default function SystemLogs() {
  // ---------- 筛选状态 ----------
  const [query, setQuery] = useState<SystemLogQuery>({ page: 1, page_size: 20 })
  const [keyword, setKeyword] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  // ---------- AI 配置面板状态 ----------
  const [showAIConfig, setShowAIConfig] = useState(false)
  const [showAnalysis, setShowAnalysis] = useState(false)
  const [showApiKey, setShowApiKey] = useState(false)
  const [aiConfig, setAiConfig] = useState<LogAIConfigUpdateBody>({})
  const [analysisResult, setAnalysisResult] = useState<SystemLogAnalysisResult | null>(null)

  // ---------- 查询系统日志 ----------
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-system-logs', query],
    queryFn: () => listSystemLogs(query),
  })

  // ---------- 获取 AI 配置 ----------
  const { data: aiConfigData, isLoading: aiConfigLoading } = useQuery<LogAIConfig>({
    queryKey: ['admin-system-log-ai-config'],
    queryFn: () => getLogAIConfig('system'),
  })

  // AI 配置加载成功后同步到表单
  useEffect(() => {
    if (aiConfigData) {
      setAiConfig({
        provider: aiConfigData.provider,
        api_key: aiConfigData.api_key,
        api_base: aiConfigData.api_base,
        model: aiConfigData.model,
        enabled: aiConfigData.enabled,
        timeout: aiConfigData.timeout,
        auto_analyze: aiConfigData.auto_analyze,
        alert_threshold: aiConfigData.alert_threshold,
      })
    }
  }, [aiConfigData])

  // ---------- 更新 AI 配置 ----------
  const updateMutation = useMutation({
    mutationFn: (body: LogAIConfigUpdateBody) => updateLogAIConfig('system', body),
    onSuccess: () => {
      toast.success('AI 配置已保存')
    },
    onError: () => {
      toast.error('保存失败')
    },
  })

  // ---------- 测试 AI 连接 ----------
  const testMutation = useMutation({
    mutationFn: () => testLogAIConfig('system'),
    onSuccess: (data) => {
      if (data.test_status === 'success') {
        toast.success('AI 连接测试成功')
      } else {
        toast.error(data.test_message || 'AI 连接测试失败')
      }
    },
    onError: () => {
      toast.error('测试连接失败')
    },
  })

  // ---------- AI 分析 ----------
  const analyzeMutation = useMutation({
    mutationFn: () => analyzeSystemLogs({
      start_date: query.start_date,
      end_date: query.end_date,
      max_logs: 100,
      focus: 'all',
    }),
    onSuccess: (result) => {
      setAnalysisResult(result)
      setShowAnalysis(true)
      toast.success('AI 分析完成')
    },
    onError: () => {
      toast.error('AI 分析失败')
    },
  })

  // ---------- 搜索 ----------
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setQuery((q) => ({
      ...q,
      keyword: keyword || undefined,
      page: 1,
    }))
  }

  // 保存 AI 配置
  const handleSaveAIConfig = () => {
    updateMutation.mutate(aiConfig)
  }

  const logs = data?.items ?? []

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">📋 系统日志</h1>
          <p className="text-sm text-gray-400 mt-1">应用运行日志 · 支持 AI 智能分析与监控</p>
        </div>
        <div className="flex items-center gap-2">
          {/* AI 配置按钮 */}
          <button
            onClick={() => setShowAIConfig(!showAIConfig)}
            className={cn(
              'px-3 py-2 rounded-lg border border-gray-200 text-sm flex items-center gap-1 transition',
              showAIConfig ? 'bg-purple-50 border-purple-300 text-purple-600' : 'bg-white hover:bg-gray-50'
            )}
          >
            <Settings2 className="w-4 h-4" /> AI 配置
            {aiConfigData?.enabled && (
              <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
            )}
          </button>
          {/* AI 分析按钮 */}
          <button
            onClick={() => analyzeMutation.mutate()}
            disabled={analyzeMutation.isPending}
            className="px-3 py-2 rounded-lg bg-gradient-to-r from-purple-500 to-pink-500 text-white text-sm flex items-center gap-1 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {analyzeMutation.isPending ? '分析中...' : 'AI 分析'}
          </button>
          <button onClick={() => refetch()} className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-1">
            <RefreshCw className="w-4 h-4" /> 刷新
          </button>
        </div>
      </div>

      {/* ---------- AI 配置面板 ---------- */}
      {showAIConfig && (
        <div className="card p-6 border-2 border-purple-200 bg-gradient-to-br from-purple-50/50 to-pink-50/50">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-purple-500" />
              <h3 className="font-semibold text-gray-800">AI 大模型配置</h3>
              {aiConfigData?.enabled ? (
                <span className="px-2 py-0.5 bg-green-100 text-green-600 text-xs rounded-full">已启用</span>
              ) : (
                <span className="px-2 py-0.5 bg-gray-100 text-gray-500 text-xs rounded-full">未启用</span>
              )}
            </div>
            <button
              onClick={() => setShowAIConfig(false)}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {aiConfigLoading ? (
            <div className="text-center text-gray-400 py-8">加载配置中...</div>
          ) : (
            <div className="space-y-4">
              {/* 启用开关 */}
              <div className="flex items-center justify-between p-3 bg-white rounded-lg">
                <div>
                  <div className="font-medium text-gray-700">启用 AI 分析</div>
                  <div className="text-xs text-gray-400">开启后可使用 AI 大模型分析系统日志</div>
                </div>
                <button
                  onClick={() => setAiConfig({ ...aiConfig, enabled: !aiConfig.enabled })}
                  className={cn(
                    'w-12 h-6 rounded-full transition relative',
                    aiConfig.enabled ? 'bg-purple-500' : 'bg-gray-300'
                  )}
                >
                  <div className={cn(
                    'w-5 h-5 bg-white rounded-full absolute top-0.5 transition',
                    aiConfig.enabled ? 'left-6' : 'left-0.5'
                  )} />
                </button>
              </div>

              {/* AI 提供商 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-gray-500 block mb-1">AI 提供商</label>
                  <select
                    value={aiConfig.provider || 'deepseek'}
                    onChange={(e) => setAiConfig({ ...aiConfig, provider: e.target.value })}
                    className="w-full px-3 py-2 bg-white rounded-lg text-sm outline-none border border-gray-200"
                  >
                    <option value="deepseek">DeepSeek</option>
                    <option value="openrouter">OpenRouter</option>
                    <option value="custom">自定义</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">API 地址</label>
                  <input
                    value={aiConfig.api_base || 'https://api.deepseek.com'}
                    onChange={(e) => setAiConfig({ ...aiConfig, api_base: e.target.value })}
                    className="w-full px-3 py-2 bg-white rounded-lg text-sm outline-none border border-gray-200"
                  />
                </div>
              </div>

              {/* API Key */}
              <div>
                <label className="text-xs text-gray-500 block mb-1">API Key</label>
                <div className="flex items-center gap-2">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={aiConfig.api_key || ''}
                    onChange={(e) => setAiConfig({ ...aiConfig, api_key: e.target.value })}
                    placeholder={aiConfigData?.api_key_configured ? '• 已配置 •' : '请输入 API Key'}
                    className="flex-1 px-3 py-2 bg-white rounded-lg text-sm outline-none border border-gray-200"
                  />
                  <button
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="p-2 text-gray-400 hover:text-gray-600"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {aiConfigData?.api_key_configured && (
                  <div className="text-xs text-green-500 mt-1 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> API Key 已配置
                  </div>
                )}
              </div>

              {/* 模型和超时 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs text-gray-500 block mb-1">模型</label>
                  <input
                    value={aiConfig.model || 'deepseek-chat'}
                    onChange={(e) => setAiConfig({ ...aiConfig, model: e.target.value })}
                    className="w-full px-3 py-2 bg-white rounded-lg text-sm outline-none border border-gray-200"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">超时 (秒)</label>
                  <input
                    type="number"
                    value={aiConfig.timeout || 30}
                    onChange={(e) => setAiConfig({ ...aiConfig, timeout: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 bg-white rounded-lg text-sm outline-none border border-gray-200"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">异常阈值 (条/小时)</label>
                  <input
                    type="number"
                    value={aiConfig.alert_threshold || 10}
                    onChange={(e) => setAiConfig({ ...aiConfig, alert_threshold: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 bg-white rounded-lg text-sm outline-none border border-gray-200"
                  />
                </div>
              </div>

              {/* 自动分析开关 */}
              <div className="flex items-center justify-between p-3 bg-white rounded-lg">
                <div>
                  <div className="font-medium text-gray-700 flex items-center gap-1">
                    <Zap className="w-4 h-4 text-amber-500" /> 自动分析
                  </div>
                  <div className="text-xs text-gray-400">达到异常阈值时自动触发 AI 分析</div>
                </div>
                <button
                  onClick={() => setAiConfig({ ...aiConfig, auto_analyze: !aiConfig.auto_analyze })}
                  className={cn(
                    'w-12 h-6 rounded-full transition relative',
                    aiConfig.auto_analyze ? 'bg-purple-500' : 'bg-gray-300'
                  )}
                >
                  <div className={cn(
                    'w-5 h-5 bg-white rounded-full absolute top-0.5 transition',
                    aiConfig.auto_analyze ? 'left-6' : 'left-0.5'
                  )} />
                </button>
              </div>

              {/* 操作按钮 */}
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveAIConfig}
                  disabled={updateMutation.isPending}
                  className="px-4 py-2 bg-purple-500 text-white rounded-lg text-sm disabled:opacity-50"
                >
                  {updateMutation.isPending ? '保存中...' : '保存配置'}
                </button>
                <button
                  onClick={() => testMutation.mutate()}
                  disabled={testMutation.isPending || !aiConfig.api_key}
                  className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm disabled:opacity-50 flex items-center gap-1"
                >
                  <Play className="w-3 h-3" />
                  {testMutation.isPending ? '测试中...' : '测试连接'}
                </button>
                <a
                  href="https://platform.deepseek.com/docs"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 text-gray-400 text-sm hover:text-purple-500 flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" /> 官方文档
                </a>
              </div>

              {/* 配置示例 */}
              <div className="p-3 bg-purple-50/50 rounded-lg text-xs text-gray-600">
                <div className="font-medium mb-1">💡 配置示例</div>
                <code className="block whitespace-pre-wrap">
{`{
  "provider": "deepseek",
  "api_key": "sk-xxx",
  "model": "deepseek-chat",
  "timeout": 30
}`}
                </code>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- AI 分析结果 ---------- */}
      {showAnalysis && analysisResult && (
        <div className="card p-6 border-2 border-pink-200 bg-gradient-to-br from-pink-50/50 to-purple-50/50">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-pink-500" />
              <h3 className="font-semibold text-gray-800">AI 智能分析结果</h3>
              <span className={cn(
                'px-2 py-0.5 text-xs rounded-full',
                RISK_STYLES[analysisResult.risk_level]?.bg,
                RISK_STYLES[analysisResult.risk_level]?.text
              )}>
                {RISK_STYLES[analysisResult.risk_level]?.label || analysisResult.risk_level}
              </span>
              <span className="text-xs text-gray-400">
                使用引擎: {analysisResult.engine} {analysisResult.ai_model && `(${analysisResult.ai_model})`}
              </span>
            </div>
            <button
              onClick={() => setShowAnalysis(false)}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 摘要 */}
          <div className="mb-4 p-4 bg-white rounded-lg">
            <div className="text-xs text-gray-500 mb-1">📊 分析摘要</div>
            <div className="text-sm text-gray-700 leading-relaxed">{analysisResult.summary}</div>
          </div>

          {/* 统计卡片 */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div className="bg-white rounded-lg p-3">
              <div className="text-xs text-gray-500">分析日志</div>
              <div className="text-2xl font-bold text-gray-800">{analysisResult.total_logs}</div>
            </div>
            <div className="bg-red-50 rounded-lg p-3">
              <div className="text-xs text-red-500">严重问题</div>
              <div className="text-2xl font-bold text-red-600">{analysisResult.level_counts.critical}</div>
            </div>
            <div className="bg-amber-50 rounded-lg p-3">
              <div className="text-xs text-amber-500">中等问题</div>
              <div className="text-2xl font-bold text-amber-600">{analysisResult.level_counts.medium}</div>
            </div>
            <div className="bg-green-50 rounded-lg p-3">
              <div className="text-xs text-green-500">低风险</div>
              <div className="text-2xl font-bold text-green-600">{analysisResult.level_counts.low}</div>
            </div>
          </div>

          {/* 风险问题列表 */}
          {analysisResult.issues.length > 0 && (
            <div className="mb-4">
              <div className="text-xs text-gray-500 mb-2 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" /> 发现问题 ({analysisResult.issues.length})
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {analysisResult.issues.map((issue, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      'p-3 rounded-lg flex items-start gap-2',
                      RISK_STYLES[issue.severity]?.bg
                    )}
                  >
                    {issue.severity === 'critical' ? (
                      <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                    ) : issue.severity === 'medium' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 text-sm">
                      <div className={cn('font-medium', RISK_STYLES[issue.severity]?.text)}>
                        {issue.message}
                      </div>
                      {issue.timestamp && (
                        <div className="text-xs text-gray-400 mt-0.5">{issue.timestamp}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 修复建议 */}
          {analysisResult.recommendations.length > 0 && (
            <div>
              <div className="text-xs text-gray-500 mb-2 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> 修复建议
              </div>
              <div className="space-y-1">
                {analysisResult.recommendations.map((rec, idx) => (
                  <div key={idx} className="p-3 bg-white rounded-lg text-sm text-gray-700">
                    💡 {rec}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- 筛选栏 ---------- */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="关键词搜索"
            className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm w-48 outline-none focus:ring-2 focus:ring-sakura-200"
          />
          <button type="submit" className="btn-primary !py-2 text-sm flex items-center gap-1">
            <Search className="w-4 h-4" /> 搜索
          </button>
        </form>

        {/* 级别筛选 */}
        <select
          value={query.level ?? ''}
          onChange={(e) => setQuery((q) => ({ ...q, level: e.target.value || undefined, page: 1 }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        >
          <option value="">全部级别</option>
          <option value="DEBUG">DEBUG</option>
          <option value="INFO">INFO</option>
          <option value="WARNING">WARNING</option>
          <option value="ERROR">ERROR</option>
          <option value="CRITICAL">CRITICAL</option>
        </select>

        {/* 模块筛选 */}
        <select
          value={query.module ?? ''}
          onChange={(e) => setQuery((q) => ({ ...q, module: e.target.value || undefined, page: 1 }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        >
          <option value="">全部模块</option>
          <option value="auth">认证</option>
          <option value="database">数据库</option>
          <option value="api">API</option>
          <option value="cache">缓存</option>
          <option value="scheduler">调度器</option>
        </select>

        {/* 日期范围 */}
        <input
          type="date"
          value={query.start_date ?? ''}
          onChange={(e) => setQuery((q) => ({ ...q, start_date: e.target.value || undefined, page: 1 }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        />
        <span className="text-gray-400">至</span>
        <input
          type="date"
          value={query.end_date ?? ''}
          onChange={(e) => setQuery((q) => ({ ...q, end_date: e.target.value || undefined, page: 1 }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        />
      </div>

      {/* ---------- 日志表格 ---------- */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-400">加载中...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-gray-400">
            <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
            <div>暂无系统日志</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-sakura-50/50 text-gray-600">
                <tr>
                  <th className="text-left p-3">级别</th>
                  <th className="text-left p-3">时间</th>
                  <th className="text-left p-3">模块</th>
                  <th className="text-left p-3">消息</th>
                  <th className="text-left p-3 hidden lg:table-cell">IP</th>
                  <th className="text-left p-3 hidden md:table-cell">操作</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <Fragment key={log.id}>
                    <tr
                      className="border-t border-sakura-50 hover:bg-sakura-50/30 cursor-pointer"
                      onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                    >
                      <td className="p-3">
                        <span className={cn(
                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium',
                          LEVEL_STYLES[log.level]?.bg || 'bg-gray-100',
                          LEVEL_STYLES[log.level]?.text || 'text-gray-600',
                        )}>
                          {LEVEL_STYLES[log.level]?.icon}
                          {log.level}
                        </span>
                      </td>
                      <td className="p-3 text-gray-500 text-xs font-mono">
                        {new Date(log.created_at).toLocaleString('zh-CN')}
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-xs bg-sakura-50 text-sakura-600">
                          {log.module}
                        </span>
                      </td>
                      <td className="p-3 text-gray-800 max-w-xl truncate">{log.message}</td>
                      <td className="p-3 text-gray-400 text-xs font-mono hidden lg:table-cell">
                        {log.ip ?? '-'}
                      </td>
                      <td className="p-3 hidden md:table-cell">
                        {log.traceback ? (
                          expandedId === log.id
                            ? <ChevronUp className="w-4 h-4 text-sakura-500" />
                            : <ChevronDown className="w-4 h-4 text-sakura-500" />
                        ) : (
                          <span className="text-gray-300">-</span>
                        )}
                      </td>
                    </tr>
                    {/* 堆栈详情展开 */}
                    {expandedId === log.id && log.traceback && (
                      <tr key={`trace-${log.id}`} className="bg-gray-900">
                        <td colSpan={6} className="p-3">
                          <pre className="text-xs text-red-400 font-mono whitespace-pre-wrap max-h-60 overflow-y-auto">
                            {log.traceback}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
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

      {/* ---------- 文档链接 ---------- */}
      <div className="text-center">
        <a
          href="https://docs.python.org/3/library/logging.html"
          target="_blank"
          rel="noreferrer"
          className="text-xs text-gray-400 hover:text-sakura-500 inline-flex items-center gap-1"
        >
          <ExternalLink className="w-3 h-3" /> Python logging 文档
        </a>
      </div>
    </div>
  )
}
