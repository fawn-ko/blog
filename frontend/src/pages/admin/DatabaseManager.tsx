// ===========================================================================
// 数据库管理 — 主备状态 + 连接配置 + 数据库列表 + 创建 + 备份
// ===========================================================================
import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Database, Activity, RefreshCw, AlertTriangle, CheckCircle2,
  Server, Plus, Download, Upload, ExternalLink, FileText,
  HardDrive, Trash2, Play, Save,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import {
  getDatabaseStatus, failoverDatabase,
  getDatabaseConnections, updateDatabaseConnections, testDatabaseConnection,
  createDatabase, backupDatabase, listDatabases,
  type DatabaseStatusInfo, type DatabaseConnectionConfigBody,
  type DatabaseCreateRequest, type DatabaseBackupRequest, type DatabaseInfo,
} from '@/api/admin'

type TabKey = 'status' | 'connection' | 'list' | 'create' | 'backup'

const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'status', label: '主备状态', icon: Activity },
  { key: 'connection', label: '连接配置', icon: Server },
  { key: 'list', label: '数据库列表', icon: HardDrive },
  { key: 'create', label: '创建数据库', icon: Plus },
  { key: 'backup', label: '备份管理', icon: Download },
]

const DOCS_URL = 'https://docs.example.com/database'

export default function DatabaseManager() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<TabKey>('status')
  const [autoRefresh, setAutoRefresh] = useState(false)

  // ---------- 主备状态 ----------
  const statusQ = useQuery<DatabaseStatusInfo>({
    queryKey: ['admin-database-status'],
    queryFn: getDatabaseStatus,
    refetchInterval: autoRefresh ? 10000 : false,
  })

  const failoverMutation = useMutation({
    mutationFn: () => failoverDatabase(true),
    onSuccess: () => {
      toast.success('主备切换指令已下发')
      queryClient.invalidateQueries({ queryKey: ['admin-database-status'] })
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || '切换失败'),
  })

  // ---------- 连接配置 ----------
  const connQ = useQuery<DatabaseConnectionConfigBody>({
    queryKey: ['admin-database-connections'],
    queryFn: getDatabaseConnections,
  })

  const [connForm, setConnForm] = useState<DatabaseConnectionConfigBody>({
    host: 'localhost',
    port: 3306,
    username: 'root',
    password: '',
    database: 'anime_blog',
    charset: 'utf8mb4',
    collation: 'utf8mb4_unicode_ci',
    backend: 'sqlite',
    db_type: 'sqlite',
  })

  useEffect(() => {
    if (connQ.data) {
      setConnForm(prev => ({
        ...prev,
        host: connQ.data.host ?? prev.host,
        port: connQ.data.port ?? prev.port,
        username: connQ.data.username ?? prev.username,
        password: prev.password || '',
        database: connQ.data.database ?? prev.database,
        charset: connQ.data.charset ?? prev.charset,
        collation: connQ.data.collation ?? prev.collation,
        backend: (connQ.data as any).backend ?? prev.backend,
      }))
    }
  }, [connQ.data])

  const connSaveMutation = useMutation({
    mutationFn: () => updateDatabaseConnections(connForm),
    onSuccess: () => {
      toast.success('连接配置已保存')
      connQ.refetch()
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  const connTestMutation = useMutation({
    mutationFn: () => testDatabaseConnection(connForm),
    onSuccess: (res) => toast.success(res.message || '连接测试成功'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '连接测试失败'),
  })

  // ---------- 数据库列表 ----------
  const listQ = useQuery<DatabaseInfo[]>({
    queryKey: ['admin-database-list'],
    queryFn: listDatabases,
  })

  // ---------- 创建数据库 ----------
  const [createForm, setCreateForm] = useState<DatabaseCreateRequest>({
    database_name: '',
    charset: 'utf8mb4',
    collation: 'utf8mb4_general_ci',
  })

  const createMutation = useMutation({
    mutationFn: () => createDatabase(createForm),
    onSuccess: () => {
      toast.success('数据库创建成功')
      setCreateForm({ database_name: '', charset: 'utf8mb4', collation: 'utf8mb4_general_ci' })
      queryClient.invalidateQueries({ queryKey: ['admin-database-list'] })
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || '创建失败'),
  })

  // ---------- 备份 ----------
  const [backupForm, setBackupForm] = useState<DatabaseBackupRequest>({
    database_name: '',
  })

  const backupMutation = useMutation({
    mutationFn: () => backupDatabase(backupForm),
    onSuccess: (res) => toast.success(res.message || '备份成功'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '备份失败'),
  })

  const data = statusQ.data
  const primaryOnline = data?.primary_status === 'online'
  const slaveOnline = data?.slave_status === 'online'
  const modeMap: Record<string, string> = {
    'read-write': '读写模式', 'read-only': '只读模式',
    'failed-over': '已切换(主备互换)', 'down': '不可用',
  }

  return (
    <div className="space-y-6">
      {/* 页头 */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">🗄️ 数据库管理</h1>
          <p className="text-sm text-gray-400 mt-1">MySQL 主备管理 · 连接配置 · 备份恢复</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500 flex items-center gap-1">
            <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
            10秒自动刷新
          </label>
          <button onClick={() => statusQ.refetch()} className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-1">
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
          data={data}
          isLoading={statusQ.isLoading}
          primaryOnline={primaryOnline}
          slaveOnline={slaveOnline}
          modeMap={modeMap}
          onFailover={() => {
            if (confirm('⚠️ 确认执行手动主备切换?此操作将影响正在进行的写请求!')) {
              failoverMutation.mutate()
            }
          }}
          failoverPending={failoverMutation.isPending}
        />
      )}

      {activeTab === 'connection' && (
        <ConnectionTab
          form={connForm}
          setForm={setConnForm}
          isLoading={connQ.isLoading}
          onSave={() => connSaveMutation.mutate()}
          savePending={connSaveMutation.isPending}
          onTest={() => connTestMutation.mutate()}
          testPending={connTestMutation.isPending}
          testResult={connTestMutation.data}
        />
      )}

      {activeTab === 'list' && (
        <ListTab
          data={listQ.data ?? []}
          isLoading={listQ.isLoading}
          onRefresh={() => listQ.refetch()}
        />
      )}

      {activeTab === 'create' && (
        <CreateTab
          form={createForm}
          setForm={setCreateForm}
          onSubmit={() => createMutation.mutate()}
          isPending={createMutation.isPending}
        />
      )}

      {activeTab === 'backup' && (
        <BackupTab
          form={backupForm}
          setForm={setBackupForm}
          databases={listQ.data ?? []}
          onBackup={() => backupMutation.mutate()}
          isPending={backupMutation.isPending}
          backupResult={backupMutation.data}
          onRefresh={() => listQ.refetch()}
        />
      )}
    </div>
  )
}

// ---------- 子组件 ----------
function StatusTab({
  data, isLoading, primaryOnline, slaveOnline, modeMap, onFailover, failoverPending,
}: {
  data?: DatabaseStatusInfo
  isLoading: boolean
  primaryOnline: boolean
  slaveOnline: boolean
  modeMap: Record<string, string>
  onFailover: () => void
  failoverPending: boolean
}) {
  return (
    <div className="space-y-4">
      {/* 主备卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Server className="w-5 h-5 text-sakura-500" />
              <span className="font-bold text-gray-800">主库 (Primary)</span>
            </div>
            <span className={cn(
              'px-2 py-0.5 rounded-full text-xs font-medium',
              primaryOnline ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-500'
            )}>
              {primaryOnline ? '在线' : '离线'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="bg-sakura-50/50 rounded-lg p-3">
              <div className="text-xs text-gray-500">延迟</div>
              <div className="text-lg font-semibold text-gray-800">
                {data?.primary_latency_ms?.toFixed?.(2) ?? data?.primary_latency_ms ?? '-'} ms
              </div>
            </div>
            <div className="bg-sakura-50/50 rounded-lg p-3">
              <div className="text-xs text-gray-500">角色</div>
              <div className="text-lg font-semibold text-gray-800">写操作</div>
            </div>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-sky-500" />
              <span className="font-bold text-gray-800">从库 (Slave)</span>
            </div>
            <span className={cn(
              'px-2 py-0.5 rounded-full text-xs font-medium',
              slaveOnline ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-500'
            )}>
              {slaveOnline ? '在线' : '离线/未配置'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="bg-sakura-50/50 rounded-lg p-3">
              <div className="text-xs text-gray-500">延迟</div>
              <div className="text-lg font-semibold text-gray-800">
                {data?.slave_latency_ms?.toFixed?.(2) ?? data?.slave_latency_ms ?? '-'} ms
              </div>
            </div>
            <div className="bg-sakura-50/50 rounded-lg p-3">
              <div className="text-xs text-gray-500">角色</div>
              <div className="text-lg font-semibold text-gray-800">读操作</div>
            </div>
          </div>
        </div>
      </div>

      {/* 模式/操作 */}
      <div className="card p-5">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-sakura-500" />
            <div>
              <div className="text-xs text-gray-500">当前模式</div>
              <div className="text-lg font-semibold text-gray-800">
                {modeMap[data?.mode ?? ''] ?? (data?.mode ?? '-')}
              </div>
            </div>
          </div>
          <div className="text-sm text-gray-500">
            复制延迟: <span className="font-mono text-gray-700">{data?.replication_lag_seconds ?? 0}s</span>
          </div>
          <button
            onClick={onFailover}
            disabled={failoverPending}
            className="px-4 py-2 rounded-lg bg-amber-500 text-white text-sm hover:bg-amber-600 disabled:opacity-40 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4" />
            {failoverPending ? '切换中...' : '手动主备切换'}
          </button>
        </div>

        {/* 健康检查 */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-3">
          <StatusRow icon={<CheckCircle2 className="w-4 h-4 text-green-500" />} label="主库可达" ok={primaryOnline} />
          <StatusRow icon={<CheckCircle2 className="w-4 h-4 text-green-500" />} label="从库可达" ok={slaveOnline} />
          <StatusRow icon={<CheckCircle2 className="w-4 h-4 text-green-500" />} label="读写分离已启用" ok={!!(data && data.mode !== 'down')} />
        </div>
        {isLoading && !data && <div className="mt-4 text-sm text-gray-400">加载中...</div>}
      </div>

      {/* 拓扑可视化 */}
      <div className="card p-5">
        <h3 className="font-bold text-gray-800 mb-4">主备拓扑图</h3>
        <div className="flex items-center justify-center gap-4 md:gap-8 flex-wrap">
          <div className={cn(
            'p-4 rounded-xl border-2 text-center min-w-[120px] transition',
            primaryOnline ? 'border-green-300 bg-green-50' : 'border-red-300 bg-red-50'
          )}>
            <Server className={cn('w-8 h-8 mx-auto mb-2', primaryOnline ? 'text-green-500' : 'text-red-500')} />
            <div className="font-bold text-sm text-gray-800">主库</div>
            <div className="text-xs text-gray-500 mt-1">读写</div>
          </div>
          <div className="flex flex-col items-center">
            <div className={cn('text-xs font-medium', data?.replication_lag_seconds === 0 ? 'text-green-500' : 'text-amber-500')}>
              ⟵ 同步延迟 {data?.replication_lag_seconds ?? 0}s
            </div>
            <div className="w-16 h-0.5 bg-gradient-to-r from-sakura-300 to-sky-300 my-2"></div>
            <div className="text-xs text-gray-400">复制</div>
          </div>
          <div className={cn(
            'p-4 rounded-xl border-2 text-center min-w-[120px] transition',
            slaveOnline ? 'border-green-300 bg-green-50' : 'border-gray-300 bg-gray-50'
          )}>
            <Database className={cn('w-8 h-8 mx-auto mb-2', slaveOnline ? 'text-green-500' : 'text-gray-400')} />
            <div className="font-bold text-sm text-gray-800">从库</div>
            <div className="text-xs text-gray-500 mt-1">只读</div>
          </div>
        </div>
      </div>

      {/* 提示 */}
      <div className="card p-5 bg-amber-50/50 border-amber-200">
        <div className="flex gap-2 text-sm text-amber-700">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <div>
            <div className="font-semibold mb-1">操作提示</div>
            <ul className="list-disc pl-4 space-y-0.5 text-xs text-amber-600">
              <li>开发模式下默认使用 SQLite,主备状态均显示为在线</li>
              <li>生产环境请通过 .env 配置 MYSQL_SLAVE_HOST 启用读写分离</li>
              <li>主备切换前请确保从库同步延迟为 0,避免数据丢失</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

function ConnectionTab({
  form, setForm, isLoading, onSave, savePending, onTest, testPending, testResult,
}: {
  form: DatabaseConnectionConfigBody
  setForm: (v: DatabaseConnectionConfigBody) => void
  isLoading: boolean
  onSave: () => void
  savePending: boolean
  onTest: () => void
  testPending: boolean
  testResult?: { success: boolean; message: string; latency_ms: number }
}) {
  return (
    <div className="space-y-4">
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Server className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">数据库连接配置</h2>
          </div>
          <a href={DOCS_URL} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
            <ExternalLink className="w-3 h-3" /> 官方文档
          </a>
        </div>

        {isLoading ? (
          <div className="text-sm text-gray-400 py-4">加载中...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500 block mb-1">数据库类型</label>
              <select
                value={form.db_type}
                onChange={(e) => setForm({ ...form, db_type: e.target.value as any })}
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
              >
                <option value="mysql">MySQL</option>
                <option value="postgresql">PostgreSQL</option>
                <option value="sqlite">SQLite</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">主机</label>
              <input
                value={form.host}
                onChange={(e) => setForm({ ...form, host: e.target.value })}
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">端口</label>
              <input
                type="number"
                value={form.port}
                onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">用户名</label>
              <input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">密码</label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="留空则不修改"
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">数据库名</label>
              <input
                value={form.database}
                onChange={(e) => setForm({ ...form, database: e.target.value })}
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">字符集</label>
              <select
                value={form.charset}
                onChange={(e) => setForm({ ...form, charset: e.target.value })}
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
              >
                <option value="utf8mb4">utf8mb4</option>
                <option value="utf8">utf8</option>
                <option value="gbk">gbk</option>
                <option value="latin1">latin1</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">排序规则</label>
              <input
                value={form.collation}
                onChange={(e) => setForm({ ...form, collation: e.target.value })}
                className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
              />
            </div>
          </div>
        )}

        {/* 测试结果 */}
        {testResult && (
          <div className={cn(
            'mt-4 p-3 rounded-lg text-sm',
            testResult.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          )}>
            <div className="flex items-center gap-2">
              <CheckCircle2 className={cn('w-4 h-4', testResult.success ? 'text-green-500' : 'text-red-500')} />
              <span>{testResult.message}</span>
              <span className="text-xs text-gray-400">(延迟 {testResult.latency_ms}ms)</span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 mt-6 pt-4 border-t border-gray-100">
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

function ListTab({ data, isLoading, onRefresh }: { data: DatabaseInfo[]; isLoading: boolean; onRefresh: () => void }) {
  return (
    <div className="card p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <HardDrive className="w-5 h-5 text-sakura-500" />
          <h2 className="font-bold text-gray-800">数据库列表 ({data.length})</h2>
        </div>
        <button onClick={onRefresh} className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
          <RefreshCw className="w-3 h-3" /> 刷新
        </button>
      </div>

      {isLoading ? (
        <div className="text-sm text-gray-400 py-8 text-center">加载中...</div>
      ) : data.length === 0 ? (
        <div className="text-sm text-gray-400 py-8 text-center">暂无数据库</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-sakura-50/50">
              <tr>
                <th className="text-left p-3">数据库名</th>
                <th className="text-left p-3">大小</th>
                <th className="text-left p-3">表数量</th>
                <th className="text-left p-3">字符集</th>
                <th className="text-left p-3">排序规则</th>
              </tr>
            </thead>
            <tbody>
              {data.map((db) => (
                <tr key={db.name} className="border-t border-sakura-50 hover:bg-sakura-50/30">
                  <td className="p-3 font-mono font-medium text-gray-800">{db.name}</td>
                  <td className="p-3 text-gray-600">{db.size_mb.toFixed(2)} MB</td>
                  <td className="p-3 text-gray-600">{db.table_count}</td>
                  <td className="p-3 text-gray-600">{db.charset}</td>
                  <td className="p-3 text-gray-600">{db.collation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function CreateTab({
  form, setForm, onSubmit, isPending,
}: {
  form: DatabaseCreateRequest
  setForm: (v: DatabaseCreateRequest) => void
  onSubmit: () => void
  isPending: boolean
}) {
  return (
    <div className="card p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Plus className="w-5 h-5 text-sakura-500" />
          <h2 className="font-bold text-gray-800">创建新数据库</h2>
        </div>
        <a href={DOCS_URL} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
          <ExternalLink className="w-3 h-3" /> 官方文档
        </a>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="text-xs text-gray-500 block mb-1">数据库名</label>
          <input
            value={form.database_name}
            onChange={(e) => setForm({ ...form, database_name: e.target.value })}
            placeholder="my_database"
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
          />
          <p className="text-xs text-gray-400 mt-1">仅支持字母、数字和下划线</p>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">字符集</label>
          <select
            value={form.charset}
            onChange={(e) => setForm({ ...form, charset: e.target.value })}
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
          >
            <option value="utf8mb4">utf8mb4</option>
            <option value="utf8">utf8</option>
            <option value="gbk">gbk</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">排序规则</label>
          <select
            value={form.collation}
            onChange={(e) => setForm({ ...form, collation: e.target.value })}
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
          >
            <option value="utf8mb4_general_ci">utf8mb4_general_ci</option>
            <option value="utf8mb4_unicode_ci">utf8mb4_unicode_ci</option>
            <option value="utf8_general_ci">utf8_general_ci</option>
          </select>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 mt-6 pt-4 border-t border-gray-100">
        <button
          onClick={onSubmit}
          disabled={isPending || !form.database_name}
          className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          {isPending ? '创建中...' : '创建数据库'}
        </button>
      </div>
    </div>
  )
}

function BackupTab({
  form, setForm, databases, onBackup, isPending, backupResult, onRefresh,
}: {
  form: DatabaseBackupRequest
  setForm: (v: DatabaseBackupRequest) => void
  databases: DatabaseInfo[]
  onBackup: () => void
  isPending: boolean
  backupResult?: { success: boolean; message: string; backup_file?: string; size_bytes?: number }
  onRefresh: () => void
}) {
  return (
    <div className="space-y-4">
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Download className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">立即备份</h2>
          </div>
          <a href={DOCS_URL} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
            <ExternalLink className="w-3 h-3" /> 官方文档
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">选择数据库</label>
            <select
              value={form.database_name}
              onChange={(e) => setForm({ ...form, database_name: e.target.value })}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
            >
              <option value="">请选择</option>
              {databases.map((db) => (
                <option key={db.name} value={db.name}>{db.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">备份路径 (可选)</label>
            <input
              value={form.backup_path ?? ''}
              onChange={(e) => setForm({ ...form, backup_path: e.target.value })}
              placeholder="/backup/mysql/"
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
            />
          </div>
        </div>

        {backupResult && (
          <div className={cn(
            'p-3 rounded-lg text-sm mb-4',
            backupResult.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          )}>
            <div className="flex items-center gap-2">
              <CheckCircle2 className={cn('w-4 h-4', backupResult.success ? 'text-green-500' : 'text-red-500')} />
              <span>{backupResult.message}</span>
            </div>
            {backupResult.backup_file && (
              <div className="text-xs text-gray-500 mt-1 font-mono">文件: {backupResult.backup_file}</div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            onClick={onRefresh}
            className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm hover:border-sakura-200 flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" /> 刷新
          </button>
          <button
            onClick={onBackup}
            disabled={isPending || !form.database_name}
            className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            {isPending ? '备份中...' : '立即备份'}
          </button>
        </div>
      </div>

      {/* 定时备份配置 */}
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <Activity className="w-5 h-5 text-sakura-500" />
          <h2 className="font-bold text-gray-800">定时备份配置</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">备份频率</label>
            <select className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none">
              <option value="daily">每天</option>
              <option value="weekly">每周</option>
              <option value="monthly">每月</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">备份时间</label>
            <input type="time" defaultValue="03:00" className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none" />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">保留份数</label>
            <input type="number" defaultValue="7" className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none" />
          </div>
        </div>
        <div className="mt-4 text-xs text-gray-400">
          💡 定时备份功能需要系统级 cron 任务支持,请在服务器上配置。
        </div>
      </div>
    </div>
  )
}

// ---------- 辅助组件 ----------
function StatusRow({ icon, label, ok }: { icon: React.ReactNode; label: string; ok: boolean }) {
  return (
    <div className={cn(
      'flex items-center gap-2 px-3 py-2 rounded-lg text-sm',
      ok ? 'bg-green-50 text-green-700' : 'bg-gray-50 text-gray-500'
    )}>
      {icon}
      <span>{label}</span>
    </div>
  )
}
