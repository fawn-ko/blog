// ===========================================================================
// 审计日志 — 列表 + 风险等级定性 + 可视化图表 + AI 智能分析 + AI配置内嵌
// ===========================================================================
import { useState, Fragment, useMemo } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import {
  Search, ChevronDown, ChevronRight, Sparkles, Calendar,
  AlertTriangle, CheckCircle2, X, ShieldAlert, Activity, Cpu,
  Settings, ExternalLink, FileText, Zap, Bot, Play,
} from 'lucide-react'
import {
  PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis,
  Tooltip, Legend, CartesianGrid,
} from 'recharts'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import {
  listAuditLogs, analyzeAuditLogs, getAuditRiskMap,
  getLogAIConfig, updateLogAIConfig, testLogAIConfig,
  type AuditLogQuery, type AuditAIAnalysisResponse,
  type LogAIConfig, type LogAIConfigUpdateBody,
} from '@/api/admin'

// ---------- 动作中文映射 ----------
const ACTION_MAP: Record<string, string> = {
  CREATE: '创建', UPDATE: '更新', DELETE: '删除',
}
const ACTION_COLOR: Record<string, string> = {
  CREATE: 'bg-green-100 text-green-600',
  UPDATE: 'bg-sky-100 text-sky-600',
  DELETE: 'bg-red-100 text-red-500',
}
const MODULE_MAP: Record<string, string> = {
  posts: '文章', comments: '评论', categories: '分类',
  tags: '标签', users: '用户', settings: '设置', auth: '认证', unknown: '未知',
}

// ---------- 风险等级样式 ----------
const RISK_LABEL: Record<string, string> = {
  critical: '严重', medium: '中等', low: '低等',
}
const RISK_BADGE: Record<string, string> = {
  critical: 'bg-red-100 text-red-600 border-red-300',
  medium: 'bg-amber-100 text-amber-700 border-amber-300',
  low: 'bg-green-100 text-green-600 border-green-300',
}
const RISK_ROW: Record<string, string> = {
  critical: 'bg-red-50/40 border-l-4 border-red-400',
  medium: 'bg-amber-50/30 border-l-4 border-amber-300',
  low: '',
}
const RISK_COLOR_HEX: Record<string, string> = {
  critical: '#ef4444', medium: '#f59e0b', low: '#22c55e',
}
const OVERALL_RISK_STYLE: Record<string, string> = {
  low: 'bg-green-50 text-green-700 border-green-300',
  medium: 'bg-amber-50 text-amber-700 border-amber-300',
  high: 'bg-orange-50 text-orange-700 border-orange-300',
  critical: 'bg-red-50 text-red-700 border-red-300',
}

// AI 配置示例
const AI_CONFIG_EXAMPLE: LogAIConfigUpdateBody = {
  provider: 'deepseek',
  api_key: 'sk-your-api-key-here',
  api_base: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  enabled: true,
  timeout: 30,
}

const LOG_TYPE = 'system'

export default function AuditLogs() {
  const [query, setQuery] = useState<AuditLogQuery>({ page: 1, page_size: 20 })
  const [operator, setOperator] = useState('')
  const [dateRange, setDateRange] = useState({ start: '', end: '' })
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [aiOpen, setAiOpen] = useState(false)
  const [aiConfigOpen, setAiConfigOpen] = useState(false)

  // AI 请求参数
  const [aiForm, setAiForm] = useState({
    start_date: '',
    end_date: '',
    focus: 'security' as 'security' | 'performance' | 'all',
    max_logs: 50,
    use_local_only: false,
  })

  // ---------- 查询审计日志列表 ----------
  const { data, isLoading } = useQuery({
    queryKey: ['admin-audit-logs', query],
    queryFn: () => listAuditLogs(query),
  })

  // ---------- 查询风险等级映射 ----------
  const riskParams = useMemo(() => ({
    start_date: query.start_date,
    end_date: query.end_date,
    limit: 500,
  }), [query.start_date, query.end_date])

  const riskQ = useQuery({
    queryKey: ['admin-audit-risk-map', riskParams],
    queryFn: () => getAuditRiskMap(riskParams),
  })

  const riskMap = useMemo(() => {
    const m = new Map<number, string>()
    riskQ.data?.items?.forEach((it) => m.set(it.id, it.risk))
    return m
  }, [riskQ.data])

  const riskCounts = riskQ.data?.counts ?? { critical: 0, medium: 0, low: 0 }
  const riskTotal = riskQ.data?.total ?? 0

  // ---------- AI 分析 ----------
  const analyzeMutation = useMutation({
    mutationFn: () => analyzeAuditLogs({
      start_date: aiForm.start_date || undefined,
      end_date: aiForm.end_date || undefined,
      focus: aiForm.focus,
      max_logs: aiForm.max_logs,
      use_local_only: aiForm.use_local_only,
    }),
    onSuccess: () => toast.success('AI 分析完成'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '分析失败'),
  })

  // ---------- AI 配置 ----------
  const aiConfigQ = useQuery<LogAIConfig>({
    queryKey: ['admin-log-ai-config', LOG_TYPE],
    queryFn: () => getLogAIConfig(LOG_TYPE),
  })

  const [aiConfigForm, setAiConfigForm] = useState<LogAIConfigUpdateBody>({
    provider: 'deepseek',
    api_key: '',
    api_base: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    enabled: false,
    timeout: 30,
  })

  const aiConfigSaveMutation = useMutation({
    mutationFn: () => updateLogAIConfig(LOG_TYPE, aiConfigForm),
    onSuccess: () => {
      toast.success('AI 配置已保存')
      aiConfigQ.refetch()
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  const aiConfigTestMutation = useMutation({
    mutationFn: () => testLogAIConfig(LOG_TYPE),
    onSuccess: () => toast.success('AI 连接测试成功'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '连接测试失败'),
  })

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setQuery((q) => ({
      ...q,
      operator: operator || undefined,
      start_date: dateRange.start || undefined,
      end_date: dateRange.end || undefined,
      page: 1,
    }))
  }

  const toggleExpand = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const logs = data?.items ?? []

  const pieData = [
    { name: '严重', value: riskCounts.critical, color: RISK_COLOR_HEX.critical },
    { name: '中等', value: riskCounts.medium, color: RISK_COLOR_HEX.medium },
    { name: '低等', value: riskCounts.low, color: RISK_COLOR_HEX.low },
  ].filter((d) => d.value > 0)

  return (
    <div className="space-y-6">
      {/* 页头 */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">📜 审计日志</h1>
          <p className="text-sm text-gray-400 mt-1">
            记录所有管理员写操作 · 三级风险定性 · AI 智能分析
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setAiConfigOpen((v) => !v)}
            className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-2 hover:border-sakura-200"
          >
            <Cpu className="w-4 h-4" /> AI 配置
          </button>
          <button
            onClick={() => setAiOpen(true)}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-sakura-500 to-sky-500 text-white text-sm flex items-center gap-2 hover:shadow-glow transition"
          >
            <Sparkles className="w-4 h-4" /> AI 智能分析
          </button>
        </div>
      </div>

      {/* AI 配置面板(可折叠) */}
      {aiConfigOpen && (
        <div className="card p-5 bg-sakura-50/30 border-sakura-200">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-sakura-500" />
              <h3 className="font-bold text-gray-800">AI 审计引擎配置</h3>
              {aiConfigQ.data?.enabled && (
                <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-600 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> 已启用
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setAiConfigForm(AI_CONFIG_EXAMPLE)
                  toast.success('已载入配置示例')
                }}
                className="text-xs text-sakura-500 hover:underline flex items-center gap-1"
              >
                <FileText className="w-3 h-3" /> 配置示例
              </button>
              <a
                href="https://docs.example.com/audit/ai-config"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-sakura-500 hover:underline flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" /> 官方文档
              </a>
              <button
                onClick={() => setAiConfigOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label className="text-xs text-gray-500 block mb-1">AI 服务商</label>
              <select
                value={aiConfigForm.provider}
                onChange={(e) => setAiConfigForm({ ...aiConfigForm, provider: e.target.value })}
                className="w-full px-3 py-2 bg-white rounded-lg text-sm outline-none border border-gray-200"
              >
                <option value="deepseek">DeepSeek</option>
                <option value="openai">OpenAI</option>
                <option value="qwen">阿里云百炼</option>
                <option value="zhipuai">智谱AI</option>
                <option value="other">自定义</option>
              </select>
            </div>

            <div>
              <label className="text-xs text-gray-500 block mb-1">API 地址</label>
              <input
                value={aiConfigForm.api_base}
                onChange={(e) => setAiConfigForm({ ...aiConfigForm, api_base: e.target.value })}
                className="w-full px-3 py-2 bg-white rounded-lg text-sm font-mono outline-none border border-gray-200 focus:border-sakura-300"
              />
            </div>

            <div>
              <label className="text-xs text-gray-500 block mb-1">模型名称</label>
              <input
                value={aiConfigForm.model}
                onChange={(e) => setAiConfigForm({ ...aiConfigForm, model: e.target.value })}
                className="w-full px-3 py-2 bg-white rounded-lg text-sm font-mono outline-none border border-gray-200 focus:border-sakura-300"
              />
            </div>

            <div>
              <label className="text-xs text-gray-500 block mb-1">API Key</label>
              <input
                type="password"
                value={aiConfigForm.api_key}
                onChange={(e) => setAiConfigForm({ ...aiConfigForm, api_key: e.target.value })}
                placeholder="sk-xxx..."
                className="w-full px-3 py-2 bg-white rounded-lg text-sm font-mono outline-none border border-gray-200 focus:border-sakura-300"
              />
              {aiConfigQ.data?.api_key_configured && (
                <span className="text-xs text-green-600 mt-1 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> 密钥已配置
                </span>
              )}
            </div>

            <div>
              <label className="text-xs text-gray-500 block mb-1">超时时间 (秒)</label>
              <input
                type="number"
                min={5}
                max={120}
                value={aiConfigForm.timeout}
                onChange={(e) => setAiConfigForm({ ...aiConfigForm, timeout: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-white rounded-lg text-sm outline-none border border-gray-200 focus:border-sakura-300"
              />
            </div>

            <div>
              <label className="text-xs text-gray-500 block mb-1">启用开关</label>
              <label className="flex items-center gap-2 cursor-pointer mt-2">
                <input
                  type="checkbox"
                  checked={aiConfigForm.enabled}
                  onChange={(e) => setAiConfigForm({ ...aiConfigForm, enabled: e.target.checked })}
                  className="w-4 h-4 rounded"
                />
                <span className="text-sm text-gray-600">
                  {aiConfigForm.enabled ? '已启用' : '未启用'}
                </span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white">
            <button
              onClick={() => aiConfigTestMutation.mutate()}
              disabled={aiConfigTestMutation.isPending}
              className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm hover:border-sakura-200 disabled:opacity-40 flex items-center gap-2"
            >
              <Play className="w-4 h-4" />
              {aiConfigTestMutation.isPending ? '测试中...' : '测试连接'}
            </button>
            <button
              onClick={() => aiConfigSaveMutation.mutate()}
              disabled={aiConfigSaveMutation.isPending}
              className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2"
            >
              <Settings className="w-4 h-4" />
              {aiConfigSaveMutation.isPending ? '保存中...' : '保存配置'}
            </button>
          </div>
        </div>
      )}

      {/* ---------- 风险统计卡片 + 图表 ---------- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 三个统计卡 */}
        <div className="card p-4 lg:col-span-1">
          <div className="flex items-center gap-2 mb-3">
            <ShieldAlert className="w-4 h-4 text-sakura-500" />
            <h3 className="font-bold text-gray-800 text-sm">风险等级统计</h3>
            <span className="text-xs text-gray-400 ml-auto">共 {riskTotal} 条</span>
          </div>
          <div className="space-y-2">
            <RiskBar label="严重" count={riskCounts.critical} total={riskTotal} color="bg-red-500" textColor="text-red-600" />
            <RiskBar label="中等" count={riskCounts.medium} total={riskTotal} color="bg-amber-500" textColor="text-amber-600" />
            <RiskBar label="低等" count={riskCounts.low} total={riskTotal} color="bg-green-500" textColor="text-green-600" />
          </div>
        </div>

        {/* 饼图 */}
        <div className="card p-4 lg:col-span-1">
          <h3 className="font-bold text-gray-800 text-sm mb-2 flex items-center gap-2">
            <Activity className="w-4 h-4 text-sky-500" /> 风险占比
          </h3>
          {pieData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-gray-400">暂无数据</div>
          ) : (
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={75}
                  paddingAngle={3}
                  dataKey="value"
                  label={({ name, value }) => `${name}: ${value}`}
                  labelLine={false}
                  style={{ fontSize: '11px' }}
                >
                  {pieData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* AI 引擎状态卡 */}
        <div className="card p-4 lg:col-span-1">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-bold text-gray-800 text-sm flex items-center gap-2">
              <Cpu className="w-4 h-4 text-purple-500" /> 审计引擎
            </h3>
            <button
              onClick={() => setAiConfigOpen((v) => !v)}
              className="text-xs text-sakura-500 hover:underline flex items-center gap-1"
            >
              <Settings className="w-3 h-3" /> 配置
            </button>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-gray-500">本地规则引擎</span>
              <span className="flex items-center gap-1 text-green-600">
                <CheckCircle2 className="w-3.5 h-3.5" /> 已启用
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-500">AI 大模型</span>
              <span className={cn(
                'flex items-center gap-1',
                aiConfigQ.data?.enabled ? 'text-sakura-500' : 'text-gray-400'
              )}>
                <Sparkles className="w-3.5 h-3.5" />
                {aiConfigQ.data?.enabled
                  ? `已接入 (${aiConfigQ.data.model})`
                  : '待接入'}
              </span>
            </div>
            <div className="text-xs text-gray-400 pt-2 border-t border-gray-100">
              {aiConfigQ.data?.enabled
                ? '✅ 当前使用 AI 大模型深度审查'
                : '💡 配置 API Key 启用 AI 深度分析,无配置时使用本地规则引擎'}
            </div>
          </div>
        </div>
      </div>

      {/* 筛选栏 */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={operator}
              onChange={(e) => setOperator(e.target.value)}
              placeholder="操作人"
              className="pl-9 pr-4 py-2 bg-sakura-50/50 rounded-lg text-sm w-36 outline-none focus:ring-2 focus:ring-sakura-200"
            />
          </div>
          <div className="flex items-center gap-1 text-xs text-gray-500">
            <Calendar className="w-4 h-4" />
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
              className="px-2 py-1.5 bg-sakura-50/50 rounded-lg text-sm outline-none"
            />
            <span>至</span>
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
              className="px-2 py-1.5 bg-sakura-50/50 rounded-lg text-sm outline-none"
            />
          </div>
          <button type="submit" className="btn-primary !py-2 text-sm flex items-center gap-1">
            <Search className="w-4 h-4" /> 搜索
          </button>
        </form>

        <select
          value={query.module ?? ''}
          onChange={(e) => setQuery((q) => ({ ...q, module: e.target.value || undefined, page: 1 }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        >
          <option value="">全部模块</option>
          <option value="posts">文章</option>
          <option value="comments">评论</option>
          <option value="categories">分类</option>
          <option value="tags">标签</option>
          <option value="users">用户</option>
          <option value="settings">设置</option>
        </select>

        <select
          value={query.action ?? ''}
          onChange={(e) => setQuery((q) => ({ ...q, action: e.target.value || undefined, page: 1 }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        >
          <option value="">全部动作</option>
          <option value="CREATE">创建</option>
          <option value="UPDATE">更新</option>
          <option value="DELETE">删除</option>
        </select>
      </div>

      {/* 日志表格 */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-400">加载中...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-gray-400">暂无审计记录</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-sakura-50/50 text-gray-600 text-sm">
                <tr>
                  <th className="text-center p-3 w-8"></th>
                  <th className="text-center p-3">风险</th>
                  <th className="text-left p-3">操作人</th>
                  <th className="text-center p-3">动作</th>
                  <th className="text-center p-3">模块</th>
                  <th className="text-left p-3 hidden md:table-cell">目标</th>
                  <th className="text-center p-3">状态码</th>
                  <th className="text-left p-3">时间戳</th>
                  <th className="text-left p-3 hidden lg:table-cell">IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const risk = riskMap.get(log.id) ?? 'low'
                  return (
                    <Fragment key={log.id}>
                      <tr
                        onClick={() => toggleExpand(log.id)}
                        className={cn(
                          'border-t border-sakura-50 hover:bg-sakura-50/30 transition cursor-pointer',
                          RISK_ROW[risk] ?? ''
                        )}
                      >
                        <td className="p-3 text-center text-gray-400">
                          {expanded.has(log.id) ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </td>
                        <td className="p-3 text-center">
                          <span className={cn(
                            'inline-block px-2 py-0.5 rounded-full text-xs font-medium border',
                            RISK_BADGE[risk] ?? RISK_BADGE.low
                          )}>
                            {RISK_LABEL[risk] ?? '低等'}
                          </span>
                        </td>
                        <td className="p-3 font-medium text-gray-800">{log.operator_username}</td>
                        <td className="p-3 text-center">
                          <span className={cn('px-2 py-1 rounded-full text-xs', ACTION_COLOR[log.action] ?? 'bg-gray-100 text-gray-500')}>
                            {ACTION_MAP[log.action] ?? log.action}
                          </span>
                        </td>
                        <td className="p-3 text-center text-gray-600 text-sm">{MODULE_MAP[log.module] ?? log.module}</td>
                        <td className="p-3 text-gray-500 text-sm hidden md:table-cell">
                          <span className="font-mono">{log.target_type}</span>
                          {log.target_id && <span className="text-gray-400">#{log.target_id}</span>}
                        </td>
                        <td className="p-3 text-center">
                          <span className={cn('text-sm font-mono',
                            log.status_code < 300 ? 'text-green-500' :
                            log.status_code < 400 ? 'text-sky-500' :
                            log.status_code < 500 ? 'text-amber-500' : 'text-red-500'
                          )}>
                            {log.status_code}
                          </span>
                        </td>
                        <td className="p-3 text-gray-500 text-sm font-mono">
                          {new Date(log.created_at).toLocaleString('zh-CN', { hour12: false })}
                        </td>
                        <td className="p-3 text-gray-400 text-sm font-mono hidden lg:table-cell">{log.ip}</td>
                      </tr>
                      {expanded.has(log.id) && (
                        <tr className="bg-gray-50/50">
                          <td colSpan={9} className="p-4">
                            <div className="text-xs text-gray-500 space-y-2">
                              <div><span className="font-semibold">资源类型:</span> {log.target_type}</div>
                              <div><span className="font-semibold">资源ID:</span> {log.target_id ?? '-'}</div>
                              <div><span className="font-semibold">User-Agent:</span> {log.user_agent ?? '-'}</div>
                              <div>
                                <span className="font-semibold">详情:</span>
                                <pre className="mt-1 p-3 bg-white rounded-lg overflow-x-auto text-xs font-mono max-h-64">
                                  {log.detail ? JSON.stringify(JSON.parse(log.detail), null, 2) : '{}'}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 分页 */}
      {data && data.total_pages > 1 && (
        <div className="flex items-center justify-center gap-2 flex-wrap">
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

      {/* AI 分析弹窗 */}
      {aiOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col animate-fade-in">
            <div className="flex items-center justify-between p-5 border-b">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-sakura-500" />
                <h2 className="text-lg font-bold text-gray-800">AI 审计智能分析</h2>
              </div>
              <button onClick={() => setAiOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              {/* 参数配置 */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
                <div>
                  <label className="text-xs text-gray-500">开始日期</label>
                  <input
                    type="date"
                    value={aiForm.start_date}
                    onChange={(e) => setAiForm({ ...aiForm, start_date: e.target.value })}
                    className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500">结束日期</label>
                  <input
                    type="date"
                    value={aiForm.end_date}
                    onChange={(e) => setAiForm({ ...aiForm, end_date: e.target.value })}
                    className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500">分析焦点</label>
                  <select
                    value={aiForm.focus}
                    onChange={(e) => setAiForm({ ...aiForm, focus: e.target.value as any })}
                    className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
                  >
                    <option value="security">安全审查</option>
                    <option value="performance">性能分析</option>
                    <option value="all">综合分析</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500">最大日志数</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={aiForm.max_logs}
                    onChange={(e) => setAiForm({ ...aiForm, max_logs: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
                  />
                </div>
              </div>

              {/* 引擎选项 */}
              <label className="flex items-center gap-2 text-xs text-gray-500 mb-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiForm.use_local_only}
                  onChange={(e) => setAiForm({ ...aiForm, use_local_only: e.target.checked })}
                />
                强制使用本地规则引擎(不调用 AI 大模型)
              </label>

              <button
                onClick={() => analyzeMutation.mutate()}
                disabled={analyzeMutation.isPending}
                className="w-full py-2.5 rounded-lg bg-gradient-to-r from-sakura-500 to-sky-500 text-white font-medium flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {analyzeMutation.isPending ? (
                  <><Zap className="w-4 h-4 animate-pulse" /> 分析中...</>
                ) : (
                  <><Sparkles className="w-4 h-4" /> 启动 AI 分析</>
                )}
              </button>

              {/* 结果 */}
              {analyzeMutation.data && (
                <AnalysisResult data={analyzeMutation.data} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------- 风险等级进度条 ----------
function RiskBar({
  label, count, total, color, textColor,
}: { label: string; count: number; total: number; color: string; textColor: string }) {
  const pct = total > 0 ? (count / total) * 100 : 0
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className={cn('font-medium', textColor)}>{label}</span>
        <span className="text-gray-500">{count} 条 ({pct.toFixed(1)}%)</span>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <div className={cn('h-full rounded-full transition-all duration-500', color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

// ---------- AI 分析结果组件 ----------
function AnalysisResult({ data }: { data: AuditAIAnalysisResponse }) {
  const pieData = [
    { name: '严重', value: data.level_counts.critical, color: RISK_COLOR_HEX.critical },
    { name: '中等', value: data.level_counts.medium, color: RISK_COLOR_HEX.medium },
    { name: '低等', value: data.level_counts.low, color: RISK_COLOR_HEX.low },
  ].filter((d) => d.value > 0)

  const moduleData = data.module_breakdown.map((m) => ({
    module: m.module,
    严重: m.critical,
    中等: m.medium,
    低等: m.low,
  }))

  return (
    <div className="mt-5 space-y-4">
      {/* 引擎标识 */}
      <div className="flex items-center gap-2 text-xs">
        <span className={cn(
          'px-2 py-0.5 rounded-full font-medium',
          data.engine === 'ai' ? 'bg-sakura-100 text-sakura-600' : 'bg-gray-100 text-gray-600'
        )}>
          {data.engine === 'ai' ? `🤖 AI 大模型 (${data.ai_model})` : '📋 本地规则引擎'}
        </span>
        <span className="text-gray-400">共分析 {data.total_logs} 条日志</span>
      </div>

      {/* 总体摘要 */}
      <div className={cn('rounded-lg p-4 border', OVERALL_RISK_STYLE[data.risk_level] ?? OVERALL_RISK_STYLE.low)}>
        <div className="flex items-center justify-between mb-2">
          <div className="font-bold text-sm">分析摘要</div>
          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-white/50">
            整体风险: {data.risk_level.toUpperCase()}
          </span>
        </div>
        <div className="text-sm">{data.summary}</div>
      </div>

      {/* 风险等级统计 + 模块分布图表 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 饼图 */}
        <div className="bg-gray-50/50 rounded-lg p-4">
          <div className="font-bold text-gray-800 text-sm mb-2">风险等级分布</div>
          {pieData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-gray-400">暂无数据</div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={3}
                  dataKey="value"
                  label={({ name, value }) => `${name}: ${value}`}
                  labelLine={false}
                  style={{ fontSize: '11px' }}
                >
                  {pieData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* 模块堆叠柱状图 */}
        <div className="bg-gray-50/50 rounded-lg p-4">
          <div className="font-bold text-gray-800 text-sm mb-2">模块风险分布</div>
          {moduleData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-gray-400">暂无数据</div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={moduleData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="module" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="严重" stackId="a" fill={RISK_COLOR_HEX.critical} />
                <Bar dataKey="中等" stackId="a" fill={RISK_COLOR_HEX.medium} />
                <Bar dataKey="低等" stackId="a" fill={RISK_COLOR_HEX.low} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 数据洞察 */}
      {data.data_insights.length > 0 && (
        <div className="bg-sky-50/50 rounded-lg p-4">
          <div className="flex items-center gap-2 font-bold text-gray-800 text-sm mb-2">
            <CheckCircle2 className="w-4 h-4 text-sky-500" /> 数据洞察
          </div>
          <ul className="text-sm text-gray-700 space-y-1 list-disc pl-5">
            {data.data_insights.map((ins, i) => <li key={i}>{ins}</li>)}
          </ul>
        </div>
      )}

      {/* 发现的问题 */}
      {data.issues.length > 0 && (
        <div className="bg-red-50/50 rounded-lg p-4">
          <div className="flex items-center gap-2 font-bold text-gray-800 text-sm mb-2">
            <AlertTriangle className="w-4 h-4 text-red-500" /> 识别到的风险
          </div>
          <ul className="text-sm space-y-2">
            {data.issues.map((iss, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className={cn(
                  'px-2 py-0.5 rounded-full text-xs shrink-0 border',
                  iss.severity === 'critical' ? 'bg-red-200 text-red-700 border-red-300' :
                  iss.severity === 'high' ? 'bg-orange-200 text-orange-700 border-orange-300' :
                  iss.severity === 'medium' ? 'bg-amber-200 text-amber-700 border-amber-300' :
                  'bg-green-200 text-green-700 border-green-300'
                )}>{RISK_LABEL[iss.severity] ?? iss.severity}</span>
                <span className="text-gray-700">{iss.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 架构诊断 */}
      {data.architecture_diagnostics.length > 0 && (
        <div className="bg-amber-50/50 rounded-lg p-4">
          <div className="flex items-center gap-2 font-bold text-gray-800 text-sm mb-2">
            <Sparkles className="w-4 h-4 text-amber-500" /> 架构诊断
          </div>
          <ul className="text-sm text-gray-700 space-y-1 list-disc pl-5">
            {data.architecture_diagnostics.map((d, i) => <li key={i}>{d}</li>)}
          </ul>
        </div>
      )}

      {/* 修复建议 */}
      {data.recommendations.length > 0 && (
        <div className="bg-green-50/50 rounded-lg p-4">
          <div className="flex items-center gap-2 font-bold text-gray-800 text-sm mb-2">
            <CheckCircle2 className="w-4 h-4 text-green-500" /> 修复建议
          </div>
          <ol className="text-sm text-gray-700 space-y-1 list-decimal pl-5">
            {data.recommendations.map((r, i) => <li key={i}>{r}</li>)}
          </ol>
        </div>
      )}
    </div>
  )
}
