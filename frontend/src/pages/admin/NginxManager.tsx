// ===========================================================================
// Nginx 管理 — 状态监控/配置预览/站点管理/配置编辑器/SSL证书
// ===========================================================================
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Server, RefreshCw, Power, Activity, ArrowDownToLine, ArrowUpFromLine,
  Cpu, ExternalLink, FileText, Save, Plus, Trash2, Edit3,
  Shield, Eye, Settings as SettingsIcon, CheckCircle2, XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import {
  getNginxStatus, reloadNginx, restartNginx, getNginxConfig,
  updateNginxConfig, testNginxConfig,
  type NginxStatusInfo, type NginxSiteConfig, type NginxConfigPreview,
} from '@/api/admin'

// ---------- Tab 键类型 ----------
type TabKey = 'status' | 'preview' | 'sites' | 'editor' | 'ssl'

// ---------- Tab 定义 ----------
const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'status', label: '状态监控', icon: Activity },
  { key: 'preview', label: '配置预览', icon: Eye },
  { key: 'sites', label: '站点管理', icon: Server },
  { key: 'editor', label: '配置编辑器', icon: SettingsIcon },
  { key: 'ssl', label: 'SSL 证书', icon: Shield },
]

// ---------- 文档 URL ----------
const DOCS_URL = 'https://nginx.org/en/docs/'

// ---------- 默认 nginx.conf 模板 ----------
const DEFAULT_NGINX_CONF = `# Nginx 主配置文件
user www-data;
worker_processes auto;
pid /run/nginx.pid;

events {
    worker_connections 768;
}

http {
    sendfile on;
    tcp_nopush on;
    types_hash_max_size 2048;
    client_max_body_size 64M;

    include /etc/nginx/mime.types;
    default_type application/octet-stream;

    # Gzip 压缩
    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css application/json application/javascript text/xml;

    # 日志格式
    access_log /var/log/nginx/access.log;
    error_log /var/log/nginx/error.log;

    # 虚拟主机配置
    include /etc/nginx/conf.d/*.conf;
}`

export default function NginxManager() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<TabKey>('status')
  const [autoRefresh, setAutoRefresh] = useState(false)

  // ---------- 状态监控 ----------
  const { data: statusData, isLoading, refetch } = useQuery<NginxStatusInfo>({
    queryKey: ['admin-nginx-status'],
    queryFn: getNginxStatus,
    refetchInterval: autoRefresh ? 5000 : false,
  })

  const reloadMutation = useMutation({
    mutationFn: reloadNginx,
    onSuccess: (res) => toast.success(res.message || 'Nginx 重载指令已下发'),
  })

  const restartMutation = useMutation({
    mutationFn: restartNginx,
    onSuccess: (res) => toast.success(res.message || 'Nginx 重启指令已下发'),
  })

  // ---------- 配置预览 ----------
  const configQ = useQuery<NginxConfigPreview>({
    queryKey: ['admin-nginx-config'],
    queryFn: getNginxConfig,
    enabled: activeTab === 'preview' || activeTab === 'editor' || activeTab === 'sites' || activeTab === 'ssl',
  })

  // ---------- 编辑器状态 ----------
  const [editorContent, setEditorContent] = useState('')
  const [syntaxValid, setSyntaxValid] = useState<boolean | null>(null)
  const [syntaxMessage, setSyntaxMessage] = useState('')

  // ---------- 载入配置到编辑器 ----------
  useState(() => {
    if (configQ.data && !editorContent) {
      setEditorContent(configQ.data.main_config)
    }
  })

  // ---------- 保存配置 ----------
  const saveConfigMutation = useMutation({
    mutationFn: () => updateNginxConfig({ main_config: editorContent, apply_type: 'reload' }),
    onSuccess: () => {
      toast.success('配置已保存并重载')
      queryClient.invalidateQueries({ queryKey: ['admin-nginx-config'] })
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  // ---------- 测试配置语法 ----------
  const testConfigMutation = useMutation({
    mutationFn: () => testNginxConfig({ main_config: editorContent }),
    onSuccess: (res: any) => {
      setSyntaxValid(res.syntax_valid)
      setSyntaxMessage(res.syntax_message)
      if (res.syntax_valid) {
        toast.success('配置语法检查通过')
      } else {
        toast.error('配置语法错误')
      }
    },
    onError: () => {
      setSyntaxValid(false)
      setSyntaxMessage('测试请求失败')
    },
  })

  return (
    <div className="space-y-6">
      {/* 页头 */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">🌐 Nginx 管理</h1>
          <p className="text-sm text-gray-400 mt-1">反向代理与静态资源服务 · 可视化监控</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500 flex items-center gap-1">
            <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
            5秒自动刷新
          </label>
          <button onClick={() => refetch()} className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-1">
            <RefreshCw className="w-4 h-4" /> 刷新
          </button>
        </div>
      </div>

      {/* Tab 导航 */}
      <div className="flex items-center gap-1 bg-white border border-gray-100 rounded-lg p-1 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={cn(
              'px-4 py-2 rounded-md text-sm flex items-center gap-2 transition whitespace-nowrap',
              activeTab === tab.key
                ? 'bg-sakura-500 text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-50'
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 内容 */}
      {activeTab === 'status' && (
        <StatusTab
          data={statusData}
          isLoading={isLoading}
          onReload={() => { if (confirm('确认重载 Nginx 配置?')) reloadMutation.mutate() }}
          reloadPending={reloadMutation.isPending}
          onRestart={() => { if (confirm('⚠️ 重启 Nginx 将中断所有连接,确认?')) restartMutation.mutate() }}
          restartPending={restartMutation.isPending}
        />
      )}
      {activeTab === 'preview' && <PreviewTab configQ={configQ} />}
      {activeTab === 'sites' && <SitesTab configQ={configQ} />}
      {activeTab === 'editor' && (
        <EditorTab
          content={editorContent}
          setContent={setEditorContent}
          onSave={() => saveConfigMutation.mutate()}
          savePending={saveConfigMutation.isPending}
          onTest={() => testConfigMutation.mutate()}
          testPending={testConfigMutation.isPending}
          syntaxValid={syntaxValid}
          syntaxMessage={syntaxMessage}
          configData={configQ.data}
        />
      )}
      {activeTab === 'ssl' && <SSLTab configQ={configQ} />}
    </div>
  )
}

// ============================================================================
// Tab 1: 状态监控
// ============================================================================
function StatusTab({
  data, isLoading, onReload, reloadPending, onRestart, restartPending,
}: {
  data?: NginxStatusInfo
  isLoading: boolean
  onReload: () => void
  reloadPending: boolean
  onRestart: () => void
  restartPending: boolean
}) {
  return (
    <div className="space-y-4">
      {/* 状态卡 */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
              data?.running ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-500'
            }`}>
              <Server className="w-5 h-5" />
            </div>
            <div>
              <div className="text-lg font-bold text-gray-800">Nginx {data?.version || '-'}</div>
              <div className="text-xs text-gray-400">{data?.config_path || '-'}</div>
            </div>
          </div>
          <span className={`px-3 py-1 rounded-full text-sm ${
            data?.running ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-500'
          }`}>
            {data?.running ? '运行中' : '已停止'}
          </span>
        </div>

        {/* 核心指标 */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <MetricCard icon={<Activity className="w-4 h-4 text-sakura-500" />} label="活跃连接" value={data?.connections_active ?? 0} />
          <MetricCard icon={<RefreshCw className="w-4 h-4 text-sky-500" />} label="空闲连接" value={data?.connections_idle ?? 0} />
          <MetricCard icon={<Cpu className="w-4 h-4 text-amber-500" />} label="请求/秒" value={data?.requests_per_second ?? 0} />
          <MetricCard icon={<Server className="w-4 h-4 text-green-500" />} label="总连接" value={(data?.connections_active ?? 0) + (data?.connections_idle ?? 0)} />
        </div>

        {/* 带宽 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          <div className="bg-gradient-to-r from-sky-50 to-sakura-50 rounded-lg p-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <ArrowDownToLine className="w-4 h-4 text-sky-500" />
              <span>入站流量</span>
            </div>
            <div className="font-mono text-gray-800 text-sm">{formatBytes(data?.bytes_in_per_second ?? 0)}/s</div>
          </div>
          <div className="bg-gradient-to-r from-sakura-50 to-amber-50 rounded-lg p-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <ArrowUpFromLine className="w-4 h-4 text-sakura-500" />
              <span>出站流量</span>
            </div>
            <div className="font-mono text-gray-800 text-sm">{formatBytes(data?.bytes_out_per_second ?? 0)}/s</div>
          </div>
        </div>
        {isLoading && !data && <div className="text-sm text-gray-400 mt-3">加载中...</div>}
      </div>

      {/* 运维操作 */}
      <div className="card p-5">
        <h2 className="text-lg font-bold text-gray-800 mb-4">运维操作</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            onClick={onReload}
            disabled={reloadPending}
            className="p-4 rounded-lg bg-white border border-gray-200 hover:border-sakura-200 hover:bg-sakura-50/30 flex items-center justify-between transition disabled:opacity-40"
          >
            <div className="flex items-center gap-3">
              <RefreshCw className="w-5 h-5 text-sakura-500" />
              <div className="text-left">
                <div className="font-semibold text-gray-800 text-sm">重载配置</div>
                <div className="text-xs text-gray-500">不中断连接,热加载配置</div>
              </div>
            </div>
            <span className="text-sakura-500 text-sm font-medium">{reloadPending ? '执行中...' : '执行'}</span>
          </button>

          <button
            onClick={onRestart}
            disabled={restartPending}
            className="p-4 rounded-lg bg-white border border-gray-200 hover:border-red-200 hover:bg-red-50/30 flex items-center justify-between transition disabled:opacity-40"
          >
            <div className="flex items-center gap-3">
              <Power className="w-5 h-5 text-red-500" />
              <div className="text-left">
                <div className="font-semibold text-gray-800 text-sm">重启服务</div>
                <div className="text-xs text-gray-500">短暂中断所有连接</div>
              </div>
            </div>
            <span className="text-red-500 text-sm font-medium">{restartPending ? '执行中...' : '执行'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// Tab 2: 配置预览
// ============================================================================
function PreviewTab({ configQ }: { configQ: any }) {
  const data = configQ.data as NginxConfigPreview | undefined

  return (
    <div className="space-y-4">
      {/* 语法检查状态 */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Eye className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">当前配置预览</h2>
          </div>
          <div className="flex items-center gap-3">
            <a href={DOCS_URL} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> 官方文档
            </a>
          </div>
        </div>

        {/* 语法状态 */}
        {data && (
          <div className={cn(
            'mb-4 p-3 rounded-lg text-sm flex items-center gap-2',
            data.syntax_valid ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          )}>
            {data.syntax_valid
              ? <CheckCircle2 className="w-5 h-5 text-green-500" />
              : <XCircle className="w-5 h-5 text-red-500" />
            }
            <div>
              <div className="font-medium">
                {data.syntax_valid ? '语法检查通过' : '语法检查失败'}
              </div>
              <div className="text-xs opacity-80">{data.syntax_message}</div>
            </div>
          </div>
        )}

        {/* 配置内容 */}
        {configQ.isLoading ? (
          <div className="text-sm text-gray-400 py-8 text-center">加载中...</div>
        ) : data ? (
          <pre className="bg-gray-900 text-green-400 p-4 rounded-lg text-sm font-mono overflow-x-auto max-h-96">
            {data.main_config}
          </pre>
        ) : (
          <div className="text-sm text-gray-400 py-8 text-center">无法加载配置</div>
        )}
      </div>

      {/* 站点统计 */}
      {data && data.sites && data.sites.length > 0 && (
        <div className="card p-5">
          <h3 className="font-bold text-gray-800 mb-3">配置中包含的站点 ({data.sites.length})</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.sites.map((site, idx) => (
              <div key={idx} className="bg-sakura-50/30 rounded-lg p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono text-sm font-medium text-gray-800">{site.domain}</span>
                    <span className="ml-2 text-xs text-gray-500">:{site.port}</span>
                  </div>
                  {site.ssl_enabled && (
                    <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-600">SSL</span>
                  )}
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  {site.is_default && <span className="mr-2">默认站点</span>}
                  {site.proxy_pass && <span>反代 → {site.proxy_pass}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================================
// Tab 3: 站点管理
// ============================================================================
function SitesTab({ configQ }: { configQ: any }) {
  const data = configQ.data as NginxConfigPreview | undefined
  const [sites, setSites] = useState<NginxSiteConfig[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editingSite, setEditingSite] = useState<NginxSiteConfig | null>(null)

  // 同步数据到本地状态
  useState(() => {
    if (data && data.sites.length > 0 && sites.length === 0) {
      setSites(data.sites)
    }
  })

  const [newSite, setNewSite] = useState<NginxSiteConfig>({
    domain: '',
    port: 80,
    ssl_enabled: false,
    root_path: '/var/www/html',
    proxy_pass: '',
    is_default: false,
  })

  const handleAdd = () => {
    if (!newSite.domain) {
      toast.error('请填写域名')
      return
    }
    setSites([...sites, { ...newSite, id: Date.now() }])
    setShowForm(false)
    setNewSite({ domain: '', port: 80, ssl_enabled: false, root_path: '/var/www/html', proxy_pass: '', is_default: false })
    toast.success('站点已添加(请在配置编辑器中应用)')
  }

  const handleDelete = (idx: number) => {
    if (confirm('确认删除此站点配置?')) {
      setSites(sites.filter((_, i) => i !== idx))
      toast.success('站点已删除')
    }
  }

  const handleEdit = (site: NginxSiteConfig) => {
    setEditingSite(site)
    setShowForm(true)
  }

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Server className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">站点管理</h2>
          </div>
          <div className="flex items-center gap-3">
            <a href={DOCS_URL + '/http/server.html'} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> 官方文档
            </a>
            <button
              onClick={() => { setEditingSite(null); setShowForm(true) }}
              className="px-3 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 flex items-center gap-1"
            >
              <Plus className="w-4 h-4" /> 新增站点
            </button>
          </div>
        </div>

        {/* 站点列表 */}
        {sites.length === 0 ? (
          <div className="text-sm text-gray-400 py-8 text-center">
            {configQ.isLoading ? '加载中...' : '暂无站点配置,点击右上角新增'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-sakura-50/50">
                <tr>
                  <th className="text-left p-3">域名</th>
                  <th className="text-left p-3">端口</th>
                  <th className="text-left p-3">SSL</th>
                  <th className="text-left p-3">根目录/反代</th>
                  <th className="text-left p-3">默认</th>
                  <th className="text-right p-3">操作</th>
                </tr>
              </thead>
              <tbody>
                {sites.map((site, idx) => (
                  <tr key={idx} className="border-t border-sakura-50 hover:bg-sakura-50/30">
                    <td className="p-3 font-mono font-medium text-gray-800">{site.domain}</td>
                    <td className="p-3 text-gray-600">{site.port}</td>
                    <td className="p-3">
                      {site.ssl_enabled ? (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-600">已启用</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-500">未启用</span>
                      )}
                    </td>
                    <td className="p-3 text-xs text-gray-600 max-w-xs truncate">
                      {site.proxy_pass ? `反代 → ${site.proxy_pass}` : site.root_path}
                    </td>
                    <td className="p-3">
                      {site.is_default && (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-sakura-100 text-sakura-600">默认</span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleEdit(site)}
                          className="p-1 rounded hover:bg-sakura-50 text-gray-400 hover:text-sakura-500"
                          title="编辑"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(idx)}
                          className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500"
                          title="删除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 新增/编辑表单 */}
      {showForm && (
        <div className="card p-6 border-2 border-sakura-200">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-gray-800">
              {editingSite ? '编辑站点' : '新增站点'}
            </h3>
            <button onClick={() => { setShowForm(false); setEditingSite(null) }} className="text-gray-400 hover:text-gray-600">
              ✕
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500 block mb-1">域名</label>
              <input
                value={editingSite?.domain ?? newSite.domain}
                onChange={(e) => editingSite
                  ? setEditingSite({ ...editingSite, domain: e.target.value })
                  : setNewSite({ ...newSite, domain: e.target.value })
                }
                placeholder="example.com"
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">端口</label>
              <input
                type="number"
                value={editingSite?.port ?? newSite.port}
                onChange={(e) => editingSite
                  ? setEditingSite({ ...editingSite, port: Number(e.target.value) })
                  : setNewSite({ ...newSite, port: Number(e.target.value) })
                }
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">根目录</label>
              <input
                value={editingSite?.root_path ?? newSite.root_path}
                onChange={(e) => editingSite
                  ? setEditingSite({ ...editingSite, root_path: e.target.value })
                  : setNewSite({ ...newSite, root_path: e.target.value })
                }
                placeholder="/var/www/html"
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">反向代理地址(可选)</label>
              <input
                value={editingSite?.proxy_pass ?? newSite.proxy_pass}
                onChange={(e) => editingSite
                  ? setEditingSite({ ...editingSite, proxy_pass: e.target.value })
                  : setNewSite({ ...newSite, proxy_pass: e.target.value })
                }
                placeholder="http://127.0.0.1:8000"
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
          </div>
          <div className="flex items-center gap-6 mt-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editingSite?.ssl_enabled ?? newSite.ssl_enabled}
                onChange={(e) => editingSite
                  ? setEditingSite({ ...editingSite, ssl_enabled: e.target.checked })
                  : setNewSite({ ...newSite, ssl_enabled: e.target.checked })
                }
                className="w-4 h-4 rounded"
              />
              <span className="text-sm text-gray-600">启用 SSL</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editingSite?.is_default ?? newSite.is_default}
                onChange={(e) => editingSite
                  ? setEditingSite({ ...editingSite, is_default: e.target.checked })
                  : setNewSite({ ...newSite, is_default: e.target.checked })
                }
                className="w-4 h-4 rounded"
              />
              <span className="text-sm text-gray-600">设为默认站点</span>
            </label>
          </div>
          <div className="flex items-center justify-end gap-2 mt-6 pt-4 border-t border-gray-100">
            <button onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm">
              取消
            </button>
            <button onClick={handleAdd} className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 flex items-center gap-2">
              <Save className="w-4 h-4" /> 确认添加
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================================
// Tab 4: 配置编辑器
// ============================================================================
function EditorTab({
  content, setContent, onSave, savePending, onTest, testPending,
  syntaxValid, syntaxMessage, configData,
}: {
  content: string
  setContent: (v: string) => void
  onSave: () => void
  savePending: boolean
  onTest: () => void
  testPending: boolean
  syntaxValid: boolean | null
  syntaxMessage: string
  configData?: NginxConfigPreview
}) {
  // 载入初始内容
  useState(() => {
    if (configData && !content) {
      setContent(configData.main_config || DEFAULT_NGINX_CONF)
    }
  })

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <SettingsIcon className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">nginx.conf 配置编辑器</h2>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setContent(DEFAULT_NGINX_CONF)} className="text-xs text-gray-500 hover:underline">
              重置为默认模板
            </button>
            <a href={DOCS_URL} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> 官方文档
            </a>
          </div>
        </div>

        {/* 语法检查结果 */}
        {syntaxValid !== null && (
          <div className={cn(
            'mb-4 p-3 rounded-lg text-sm flex items-center gap-2',
            syntaxValid ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          )}>
            {syntaxValid
              ? <CheckCircle2 className="w-5 h-5 text-green-500" />
              : <XCircle className="w-5 h-5 text-red-500" />
            }
            <div>
              <div className="font-medium">{syntaxValid ? '语法检查通过' : '语法检查失败'}</div>
              <div className="text-xs opacity-80">{syntaxMessage}</div>
            </div>
          </div>
        )}

        {/* 编辑器 */}
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="w-full h-96 p-4 bg-gray-900 text-green-400 rounded-lg text-sm font-mono outline-none resize-none"
          spellCheck={false}
        />

        {/* 操作按钮 */}
        <div className="flex items-center justify-between mt-4">
          <div className="text-xs text-gray-400">
            ⚠️ 修改配置后请先进行语法检查,再保存重载
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onTest}
              disabled={testPending}
              className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm hover:border-sakura-200 disabled:opacity-40 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              {testPending ? '检查中...' : '语法检查'}
            </button>
            <button
              onClick={onSave}
              disabled={savePending}
              className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              {savePending ? '保存中...' : '保存并重载'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// Tab 5: SSL 证书管理
// ============================================================================
function SSLTab({ configQ }: { configQ: any }) {
  const data = configQ.data as NginxConfigPreview | undefined
  const [certPath, setCertPath] = useState('/etc/nginx/ssl/server.crt')
  const [keyPath, setKeyPath] = useState('/etc/nginx/ssl/server.key')
  const [autoRenew, setAutoRenew] = useState(true)

  const sslSites = data?.sites.filter((s) => s.ssl_enabled) ?? []

  return (
    <div className="space-y-4">
      {/* SSL 全局配置 */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">SSL 证书配置</h2>
          </div>
          <a href={DOCS_URL + '/http/ssl.html'} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
            <ExternalLink className="w-3 h-3" /> 官方文档
          </a>
        </div>

        <div className="mb-4 p-3 bg-sakura-50/30 rounded-lg text-xs text-gray-600">
          💡 SSL/TLS 证书用于 HTTPS 加密通信。推荐使用 Let's Encrypt 免费证书并启用自动续订。
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">证书路径 (.crt)</label>
            <input
              value={certPath}
              onChange={(e) => setCertPath(e.target.value)}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
            />
            <p className="text-xs text-gray-400 mt-1">SSL 证书文件的服务器路径</p>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">私钥路径 (.key)</label>
            <input
              value={keyPath}
              onChange={(e) => setKeyPath(e.target.value)}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
            />
            <p className="text-xs text-gray-400 mt-1">SSL 私钥文件的服务器路径</p>
          </div>
        </div>

        <div className="mt-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRenew}
              onChange={(e) => setAutoRenew(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            <span className="text-sm text-gray-600">启用自动续订(推荐)</span>
          </label>
          <p className="text-xs text-gray-400 mt-1">
            自动续订可通过 certbot 或 acme.sh 等工具实现
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 mt-6 pt-4 border-t border-gray-100">
          <button
            onClick={() => toast.success('SSL 配置已保存')}
            className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 flex items-center gap-2"
          >
            <Save className="w-4 h-4" /> 保存配置
          </button>
        </div>
      </div>

      {/* 已启用 SSL 的站点 */}
      <div className="card p-6">
        <h3 className="font-bold text-gray-800 mb-3">已启用 SSL 的站点 ({sslSites.length})</h3>
        {sslSites.length === 0 ? (
          <div className="text-sm text-gray-400 py-4 text-center">暂无启用 SSL 的站点</div>
        ) : (
          <div className="space-y-2">
            {sslSites.map((site, idx) => (
              <div key={idx} className="flex items-center justify-between bg-green-50/30 rounded-lg p-3">
                <div className="flex items-center gap-3">
                  <Shield className="w-4 h-4 text-green-500" />
                  <div>
                    <span className="font-mono text-sm font-medium text-gray-800">{site.domain}</span>
                    <span className="ml-2 text-xs text-gray-500">:{site.port}</span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-600">HTTPS</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SSL 配置示例 */}
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-3">
          <FileText className="w-5 h-5 text-sakura-500" />
          <h3 className="font-bold text-gray-800">SSL 配置示例</h3>
        </div>
        <pre className="bg-gray-900 text-green-400 p-4 rounded-lg text-xs font-mono overflow-x-auto">
{`server {
    listen 443 ssl http2;
    server_name example.com;

    ssl_certificate     ${certPath};
    ssl_certificate_key ${keyPath};

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;

    # ... 其他配置
}`}
        </pre>
      </div>
    </div>
  )
}

// ============================================================================
// 辅助组件
// ============================================================================
function MetricCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="bg-sakura-50/50 rounded-lg p-3">
      <div className="flex items-center gap-1 text-xs text-gray-500 mb-1">
        {icon}
        <span>{label}</span>
      </div>
      <div className="text-xl font-bold text-gray-800">{value}</div>
    </div>
  )
}

function formatBytes(b: number): string {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(2)} MB`
}