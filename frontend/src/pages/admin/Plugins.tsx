// ===========================================================================
// 插件管理页 — 列出已注册插件、扫描磁盘发现新插件、启停/配置/卸载
// 功能:
//   1. 已安装插件列表(启用开关、配置编辑、卸载)
//   2. 磁盘发现视图(扫描 /plugins/ 目录,一键注册到 DB)
//   3. 插件配置抽屉(根据 config_schema 渲染表单)
// ===========================================================================
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Puzzle, RefreshCw, Power, Trash2, Settings as SettingsIcon,
  Download, CheckCircle2, AlertCircle, X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  listPlugins, discoverPlugins, installPlugin, updatePlugin,
  updatePluginConfig, uninstallPlugin,
  type PluginInfo, type DiscoveredPlugin,
} from '@/api/plugins'

export default function Plugins() {
  const queryClient = useQueryClient()
  // 当前视图: installed(已安装) / discover(磁盘发现)
  const [view, setView] = useState<'installed' | 'discover'>('installed')
  // 配置抽屉: 当前编辑的插件(为 null 时关闭抽屉)
  const [configPlugin, setConfigPlugin] = useState<PluginInfo | null>(null)

  // ---------- 已安装插件查询 ----------
  const { data: plugins = [], isLoading } = useQuery<PluginInfo[]>({
    queryKey: ['admin-plugins'],
    queryFn: listPlugins,
  })

  // ---------- 磁盘发现查询 ----------
  const { data: discovered = [], isLoading: discovering } = useQuery<DiscoveredPlugin[]>({
    queryKey: ['admin-plugins-discover'],
    queryFn: discoverPlugins,
    enabled: view === 'discover',  // 切到发现视图才加载
  })

  // ---------- 安装插件 ----------
  const installMutation = useMutation({
    mutationFn: (name: string) => installPlugin({ name }),
    onSuccess: () => {
      toast.success('插件安装成功')
      queryClient.invalidateQueries({ queryKey: ['admin-plugins'] })
      queryClient.invalidateQueries({ queryKey: ['admin-plugins-discover'] })
    },
    onError: () => toast.error('安装失败'),
  })

  // ---------- 启用/禁用 ----------
  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      updatePlugin(id, { enabled }),
    onSuccess: (plugin) => {
      toast.success(plugin.enabled ? '插件已启用' : '插件已禁用')
      queryClient.invalidateQueries({ queryKey: ['admin-plugins'] })
    },
    onError: () => toast.error('操作失败'),
  })

  // ---------- 卸载 ----------
  const uninstallMutation = useMutation({
    mutationFn: (id: number) => uninstallPlugin(id),
    onSuccess: () => {
      toast.success('插件已卸载')
      queryClient.invalidateQueries({ queryKey: ['admin-plugins'] })
      queryClient.invalidateQueries({ queryKey: ['admin-plugins-discover'] })
    },
    onError: () => toast.error('卸载失败'),
  })

  const handleUninstall = (plugin: PluginInfo) => {
    if (confirm(`确定卸载插件「${plugin.display_name}」?\n(磁盘文件保留,可重新安装)`)) {
      uninstallMutation.mutate(plugin.id)
    }
  }

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">🧩 插件管理</h1>
          <p className="text-sm text-gray-400 mt-1">可插拔组件包 · 支持动态挂载到仪表盘/侧边栏等插槽</p>
        </div>
        <button
          onClick={() => queryClient.invalidateQueries({ queryKey: ['admin-plugins'] })}
          className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-2 hover:bg-gray-50"
        >
          <RefreshCw className="w-4 h-4" /> 刷新
        </button>
      </div>

      {/* ---------- 视图切换 ---------- */}
      <div className="flex gap-2 border-b border-gray-100">
        <button
          onClick={() => setView('installed')}
          className={`px-4 py-2 text-sm border-b-2 transition ${
            view === 'installed'
              ? 'border-sakura-500 text-sakura-600 font-medium'
              : 'border-transparent text-gray-500 hover:text-sakura-500'
          }`}
        >
          已安装 ({plugins.length})
        </button>
        <button
          onClick={() => setView('discover')}
          className={`px-4 py-2 text-sm border-b-2 transition ${
            view === 'discover'
              ? 'border-sakura-500 text-sakura-600 font-medium'
              : 'border-transparent text-gray-500 hover:text-sakura-500'
          }`}
        >
          磁盘发现
        </button>
      </div>

      {/* ---------- 已安装视图 ---------- */}
      {view === 'installed' && (
        <div className="space-y-3">
          {isLoading ? (
            <div className="text-center text-gray-400 py-8">加载中...</div>
          ) : plugins.length === 0 ? (
            <EmptyState
              icon={<Puzzle className="w-12 h-12 text-gray-300" />}
              title="暂无已安装插件"
              desc="切到「磁盘发现」视图,从本地目录扫描并安装插件"
            />
          ) : (
            plugins.map((p) => (
              <div key={p.id} className="card p-5 flex items-start gap-4">
                {/* ---------- 图标 ---------- */}
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 ${
                  p.enabled ? 'bg-gradient-to-br from-sakura-400 to-sakura-500' : 'bg-gray-300'
                }`}>
                  <Puzzle className="w-6 h-6" />
                </div>

                {/* ---------- 信息 ---------- */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-gray-800">{p.display_name}</h3>
                    <code className="text-xs text-sakura-500 bg-sakura-50 px-1.5 py-0.5 rounded">{p.name}</code>
                    <span className="text-xs text-gray-400">v{p.version}</span>
                    {p.enabled ? (
                      <span className="text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> 已启用
                      </span>
                    ) : (
                      <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">已禁用</span>
                    )}
                  </div>
                  <p className="text-sm text-gray-500 mt-1 line-clamp-2">{p.description || '无描述'}</p>
                  <div className="flex items-center gap-3 mt-2 text-xs text-gray-400">
                    {p.author && <span>作者: {p.author}</span>}
                    <span>插槽: {p.widget_slots.length > 0 ? p.widget_slots.join(', ') : '无'}</span>
                    <span>安装时间: {new Date(p.installed_at).toLocaleDateString()}</span>
                  </div>
                </div>

                {/* ---------- 操作 ---------- */}
                <div className="flex items-center gap-2 shrink-0">
                  {/* 启用开关 */}
                  <button
                    onClick={() => toggleMutation.mutate({ id: p.id, enabled: !p.enabled })}
                    disabled={toggleMutation.isPending}
                    className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1 transition ${
                      p.enabled
                        ? 'bg-amber-50 text-amber-600 hover:bg-amber-100'
                        : 'bg-green-50 text-green-600 hover:bg-green-100'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {p.enabled ? '禁用' : '启用'}
                  </button>
                  {/* 配置 */}
                  {Object.keys(p.config_schema).length > 0 && (
                    <button
                      onClick={() => setConfigPlugin(p)}
                      className="px-3 py-1.5 rounded-lg text-xs bg-sky-50 text-sky-600 hover:bg-sky-100 flex items-center gap-1"
                    >
                      <SettingsIcon className="w-3.5 h-3.5" /> 配置
                    </button>
                  )}
                  {/* 卸载 */}
                  <button
                    onClick={() => handleUninstall(p)}
                    disabled={uninstallMutation.isPending}
                    className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ---------- 磁盘发现视图 ---------- */}
      {view === 'discover' && (
        <div className="space-y-3">
          {discovering ? (
            <div className="text-center text-gray-400 py-8">扫描中...</div>
          ) : discovered.length === 0 ? (
            <EmptyState
              icon={<AlertCircle className="w-12 h-12 text-gray-300" />}
              title="未发现任何插件"
              desc={`在项目根 plugins/ 目录下创建子目录,并放入 manifest.json 即可被发现`}
            />
          ) : (
            discovered.map((d) => (
              <div key={d.name} className="card p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-sky-400 to-sky-500
                                flex items-center justify-center text-white shrink-0">
                  <Download className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-gray-800">{d.display_name}</h3>
                    <code className="text-xs text-sakura-500 bg-sakura-50 px-1.5 py-0.5 rounded">{d.name}</code>
                    <span className="text-xs text-gray-400">v{d.version}</span>
                    {d.registered ? (
                      <span className="text-xs text-sky-600 bg-sky-50 px-2 py-0.5 rounded-full">
                        {d.enabled ? '已启用' : '已注册(未启用)'}
                      </span>
                    ) : (
                      <span className="text-xs text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">未注册</span>
                    )}
                  </div>
                  <p className="text-sm text-gray-500 mt-1">{d.description || '无描述'}</p>
                </div>
                {!d.registered && (
                  <button
                    onClick={() => installMutation.mutate(d.name)}
                    disabled={installMutation.isPending}
                    className="px-4 py-2 rounded-lg text-sm bg-sakura-500 text-white hover:bg-sakura-600 flex items-center gap-2 disabled:opacity-40"
                  >
                    <Download className="w-4 h-4" /> 安装
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ---------- 配置抽屉 ---------- */}
      {configPlugin && (
        <PluginConfigDrawer
          plugin={configPlugin}
          onClose={() => setConfigPlugin(null)}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['admin-plugins'] })
            setConfigPlugin(null)
          }}
        />
      )}
    </div>
  )
}


// ===========================================================================
// 空状态组件
// ===========================================================================
function EmptyState({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="card p-12 text-center">
      <div className="flex justify-center mb-3">{icon}</div>
      <p className="text-gray-600 font-medium">{title}</p>
      <p className="text-sm text-gray-400 mt-1">{desc}</p>
    </div>
  )
}


// ===========================================================================
// 插件配置抽屉 — 根据 config_schema 渲染表单
// 当前实现支持 string/number/boolean 三种基础类型(覆盖大部分插件场景)
// ===========================================================================
function PluginConfigDrawer({
  plugin, onClose, onSaved,
}: {
  plugin: PluginInfo
  onClose: () => void
  onSaved: () => void
}) {
  const queryClient = useQueryClient()
  // 本地编辑态(初始为 user_config)
  const [config, setConfig] = useState<Record<string, any>>({ ...plugin.user_config })

  const saveMutation = useMutation({
    mutationFn: (cfg: Record<string, any>) => updatePluginConfig(plugin.id, cfg),
    onSuccess: () => {
      toast.success('配置已保存')
      queryClient.invalidateQueries({ queryKey: ['admin-plugins'] })
      onSaved()
    },
    onError: () => toast.error('保存失败'),
  })

  // ---------- 字段变更 ----------
  const handleFieldChange = (key: string, value: any) => {
    setConfig((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <>
      {/* 遮罩 */}
      <div
        className="fixed inset-0 bg-black/30 z-50"
        onClick={onClose}
      />
      {/* 抽屉(右侧滑出) */}
      <div className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-white z-50 shadow-2xl flex flex-col">
        {/* ---------- 头部 ---------- */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-800">配置: {plugin.display_name}</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {plugin.name} · v{plugin.version}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ---------- 表单 ---------- */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {Object.entries(plugin.config_schema).length === 0 ? (
            <div className="text-center text-gray-400 py-12">该插件无可配置项</div>
          ) : (
            Object.entries(plugin.config_schema).map(([key, schema]: [string, any]) => (
              <div key={key}>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {schema.label || key}
                  <code className="ml-2 text-xs text-gray-400 font-mono">{key}</code>
                </label>
                {schema.description && (
                  <p className="text-xs text-gray-400 mb-2">{schema.description}</p>
                )}
                {renderField(schema, config[key], (v) => handleFieldChange(key, v))}
              </div>
            ))
          )}
        </div>

        {/* ---------- 底部操作 ---------- */}
        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm border border-gray-200 hover:bg-gray-50"
          >
            取消
          </button>
          <button
            onClick={() => saveMutation.mutate(config)}
            disabled={saveMutation.isPending}
            className="btn-primary text-sm disabled:opacity-40"
          >
            {saveMutation.isPending ? '保存中...' : '保存配置'}
          </button>
        </div>
      </div>
    </>
  )
}


// ---------- 根据 schema 类型渲染对应表单控件 ----------
function renderField(
  schema: any,
  value: any,
  onChange: (v: any) => void,
): React.ReactNode {
  const type = schema.type || 'string'
  // 字符串/数字: 输入框
  if (type === 'string' || type === 'number') {
    return (
      <input
        type={type === 'number' ? 'number' : 'text'}
        value={value ?? schema.default ?? ''}
        onChange={(e) => onChange(type === 'number' ? Number(e.target.value) : e.target.value)}
        placeholder={schema.placeholder || ''}
        className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
      />
    )
  }
  // 布尔: 开关
  if (type === 'boolean') {
    return (
      <button
        onClick={() => onChange(!value)}
        className={`relative w-12 h-6 rounded-full transition ${value ? 'bg-sakura-500' : 'bg-gray-300'}`}
      >
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${value ? 'left-6' : 'left-0.5'}`} />
      </button>
    )
  }
  // 枚举: 下拉
  if (type === 'enum' && Array.isArray(schema.options)) {
    return (
      <select
        value={value ?? schema.default ?? ''}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
      >
        {schema.options.map((opt: any) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    )
  }
  // 未知类型: 文本框(兜底)
  return (
    <input
      type="text"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
    />
  )
}
