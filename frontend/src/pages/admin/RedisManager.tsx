// ===========================================================================
// Redis 管理 — 状态监控/连接配置/内存淘汰/持久化/键管理/慢查询/数据库列表
// ===========================================================================
import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Database, Search, Trash2, AlertTriangle, RefreshCw, Server, Key,
  ExternalLink, FileText, Save, Play, HardDrive, Clock, DatabaseZap,
  Activity,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import {
  getRedisStatus, listRedisKeys, deleteRedisKey, flushRedis,
  getRedisConfig, updateRedisConfig, getRedisSlowLog, getRedisDatabases,
  type RedisStatusInfo, type RedisKeyInfo, type RedisSlowLogInfo,
  type RedisDatabaseInfo, type RedisConfigUpdateBody,
} from '@/api/admin'

// ---------- Tab 键类型 ----------
type TabKey = 'status' | 'connection' | 'memory' | 'persistence' | 'keys' | 'slowlog' | 'databases'

// ---------- Tab 定义 ----------
const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'status', label: '状态监控', icon: Activity },
  { key: 'connection', label: '连接配置', icon: Server },
  { key: 'memory', label: '内存与淘汰', icon: DatabaseZap },
  { key: 'persistence', label: '持久化', icon: HardDrive },
  { key: 'keys', label: '键管理', icon: Key },
  { key: 'slowlog', label: '慢查询日志', icon: Clock },
  { key: 'databases', label: '数据库列表', icon: Database },
]

// ---------- 文档 URL ----------
const DOCS_URL = 'https://redis.io/docs/latest/'

// ---------- 配置示例 ----------
const TAB_EXAMPLES: Record<TabKey, Record<string, string>> = {
  status: {},
  connection: { host: 'localhost', port: '6379', password: '', database: '0' },
  memory: { maxmemory: '256mb', maxmemory_policy: 'allkeys-lru' },
  persistence: { rdb_enabled: 'true', rdb_save_interval: '600', aof_enabled: 'false', aof_sync_policy: 'everysec' },
  keys: {},
  slowlog: {},
  databases: {},
}

// ---------- 策略选项 ----------
const EVICTION_POLICIES = [
  { value: 'noeviction', label: 'noeviction - 不淘汰,写入报错' },
  { value: 'allkeys-lru', label: 'allkeys-lru - 淘汰最近最少使用的键' },
  { value: 'volatile-lru', label: 'volatile-lru - 淘汰设置了过期时间的键' },
  { value: 'allkeys-lfu', label: 'allkeys-lfu - 淘汰最不经常使用的键' },
  { value: 'volatile-lfu', label: 'volatile-lfu - 淘汰设置了过期时间的键' },
  { value: 'allkeys-random', label: 'allkeys-random - 随机淘汰任意键' },
  { value: 'volatile-random', label: 'volatile-random - 随机淘汰带过期的键' },
  { value: 'volatile-ttl', label: 'volatile-ttl - 淘汰剩余存活时间最短的键' },
]

// ---------- 持久化策略说明 ----------
const PERSISTENCE_DESC: Record<string, string> = {
  rdb: 'RDB 快照:在指定时间间隔内将内存中的数据写入磁盘的 dump.rdb 文件',
  aof: 'AOF 日志:将每个写命令追加到 appendonly.aof 文件,重启时重放恢复',
  everysec: '每秒同步一次(性能与安全的折中方案)',
  always: '每次写操作都同步(最安全,但性能最差)',
  no: '由操作系统决定何时同步(最快,但最不安全)',
}

export default function RedisManager() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<TabKey>('status')

  // ---------- 状态查询 ----------
  const statusQ = useQuery<RedisStatusInfo>({
    queryKey: ['admin-redis-status'],
    queryFn: getRedisStatus,
    refetchInterval: 10000,
  })

  const running = statusQ.data?.running

  // ---------- 连接配置 ----------
  const [connForm, setConnForm] = useState({
    host: 'localhost',
    port: 6379,
    password: '',
    database: 0,
  })

  const connSaveMutation = useMutation({
    mutationFn: () => updateRedisConfig({
      host: connForm.host,
      port: connForm.port,
      password: connForm.password,
      database: connForm.database,
    }),
    onSuccess: () => toast.success('Redis 连接配置已保存'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  // ---------- 内存与淘汰 ----------
  const [memForm, setMemForm] = useState({
    maxmemory: '256mb',
    maxmemory_policy: 'allkeys-lru',
  })

  const memSaveMutation = useMutation({
    mutationFn: () => updateRedisConfig({
      maxmemory: memForm.maxmemory,
      maxmemory_policy: memForm.maxmemory_policy,
    }),
    onSuccess: () => toast.success('内存配置已保存'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  // ---------- 持久化 ----------
  const [persistForm, setPersistForm] = useState({
    rdb_enabled: true,
    rdb_save_interval: 600,
    aof_enabled: false,
    aof_sync_policy: 'everysec',
  })

  const persistSaveMutation = useMutation({
    mutationFn: () => updateRedisConfig({
      save_enabled: persistForm.rdb_enabled,
      save_seconds: persistForm.rdb_save_interval,
      save_changes: 100,
      appendonly_enabled: persistForm.aof_enabled,
      appendfsync: persistForm.aof_sync_policy,
    }),
    onSuccess: () => toast.success('持久化配置已保存'),
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  // ---------- 加载配置到表单 ----------
  const configQ = useQuery({
    queryKey: ['admin-redis-config'],
    queryFn: getRedisConfig,
    enabled: activeTab === 'connection' || activeTab === 'memory' || activeTab === 'persistence',
  })

  // 加载配置数据到表单
  useEffect(() => {
    if (configQ.data) {
      const cfg = configQ.data as any
      if (activeTab === 'connection') {
        setConnForm({
          host: cfg.host || 'localhost',
          port: cfg.port || 6379,
          password: cfg.password || '',
          database: cfg.database ?? cfg.db ?? 0,
        })
      } else if (activeTab === 'memory') {
        setMemForm({
          maxmemory: cfg.maxmemory || '256mb',
          maxmemory_policy: cfg.maxmemory_policy || 'allkeys-lru',
        })
      }
    }
  }, [configQ.data, activeTab])

  // ---------- 键管理 ----------
  const [pattern, setPattern] = useState('*')
  const [confirmFlush, setConfirmFlush] = useState(false)

  const keysQ = useQuery<RedisKeyInfo[]>({
    queryKey: ['admin-redis-keys', pattern],
    queryFn: () => listRedisKeys(pattern),
    enabled: !!running,
  })

  const deleteKeyMutation = useMutation({
    mutationFn: (key: string) => deleteRedisKey(key),
    onSuccess: () => {
      toast.success('键已删除')
      queryClient.invalidateQueries({ queryKey: ['admin-redis-keys'] })
    },
  })

  const flushMutation = useMutation({
    mutationFn: () => flushRedis(true),
    onSuccess: () => {
      toast.success('Redis 已清空')
      setConfirmFlush(false)
      queryClient.invalidateQueries({ queryKey: ['admin-redis-keys'] })
      queryClient.invalidateQueries({ queryKey: ['admin-redis-status'] })
    },
  })

  // ---------- 慢查询日志 ----------
  const slowLogQ = useQuery<RedisSlowLogInfo[]>({
    queryKey: ['admin-redis-slowlog'],
    queryFn: () => getRedisSlowLog(50),
    enabled: !!running && activeTab === 'slowlog',
  })

  // ---------- 数据库列表 ----------
  const databasesQ = useQuery<RedisDatabaseInfo[]>({
    queryKey: ['admin-redis-databases'],
    queryFn: getRedisDatabases,
    enabled: !!running && activeTab === 'databases',
  })

  // ---------- 载入配置示例 ----------
  const loadExample = () => {
    const example = TAB_EXAMPLES[activeTab]
    if (Object.keys(example).length === 0) {
      toast.error('此 Tab 无配置示例')
      return
    }
    if (activeTab === 'connection') {
      setConnForm({
        host: example.host ?? 'localhost',
        port: Number(example.port ?? 6379),
        password: example.password ?? '',
        database: Number(example.database ?? 0),
      })
    } else if (activeTab === 'memory') {
      setMemForm({
        maxmemory: example.maxmemory ?? '256mb',
        maxmemory_policy: example.maxmemory_policy ?? 'allkeys-lru',
      })
    } else if (activeTab === 'persistence') {
      setPersistForm({
        rdb_enabled: example.rdb_enabled === 'true',
        rdb_save_interval: Number(example.rdb_save_interval ?? 600),
        aof_enabled: example.aof_enabled === 'true',
        aof_sync_policy: example.aof_sync_policy ?? 'everysec',
      })
    }
    toast.success('已载入配置示例')
  }

  return (
    <div className="space-y-6">
      {/* 页头 */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">⚡ Redis 管理</h1>
          <p className="text-sm text-gray-400 mt-1">缓存服务状态 · 键管理 · 持久化配置</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => queryClient.invalidateQueries({ queryKey: ['admin-redis'] })} className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-1">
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
      {activeTab === 'status' && <StatusTab statusQ={statusQ} running={!!running} />}
      {activeTab === 'connection' && (
        <ConnectionTab
          form={connForm}
          setForm={setConnForm}
          onSave={() => connSaveMutation.mutate()}
          savePending={connSaveMutation.isPending}
          loadExample={loadExample}
        />
      )}
      {activeTab === 'memory' && (
        <MemoryTab
          form={memForm}
          setForm={setMemForm}
          onSave={() => memSaveMutation.mutate()}
          savePending={memSaveMutation.isPending}
          loadExample={loadExample}
          statusData={statusQ.data}
        />
      )}
      {activeTab === 'persistence' && (
        <PersistenceTab
          form={persistForm}
          setForm={setPersistForm}
          onSave={() => persistSaveMutation.mutate()}
          savePending={persistSaveMutation.isPending}
          loadExample={loadExample}
        />
      )}
      {activeTab === 'keys' && (
        <KeysTab
          pattern={pattern}
          setPattern={setPattern}
          keysQ={keysQ}
          running={!!running}
          onDeleteKey={(k) => { if (confirm(`确认删除键 ${k}?`)) deleteKeyMutation.mutate(k) }}
          onFlush={() => setConfirmFlush(true)}
          flushPending={flushMutation.isPending}
        />
      )}
      {activeTab === 'slowlog' && <SlowLogTab slowLogQ={slowLogQ} />}
      {activeTab === 'databases' && <DatabasesTab databasesQ={databasesQ} />}

      {/* 清空确认弹窗 */}
      {confirmFlush && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <h2 className="text-lg font-bold text-gray-800 mb-1">清空 Redis</h2>
            <p className="text-sm text-gray-500 mb-4">
              ⚠️ 此操作将清空当前 Redis 数据库的所有键,无法恢复。
            </p>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setConfirmFlush(false)} className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm">
                取消
              </button>
              <button
                onClick={() => flushMutation.mutate()}
                disabled={flushMutation.isPending}
                className="px-4 py-2 rounded-lg bg-red-500 text-white text-sm hover:bg-red-600 disabled:opacity-40"
              >
                {flushMutation.isPending ? '执行中...' : '确认清空'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================================
// Tab 1: 状态监控
// ============================================================================
function StatusTab({ statusQ, running }: { statusQ: any; running: boolean }) {
  const data = statusQ.data as RedisStatusInfo | undefined
  return (
    <div className="space-y-4">
      {/* 状态卡 */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
              running ? 'bg-red-100 text-red-500' : 'bg-gray-100 text-gray-400'
            }`}>
              <Server className="w-5 h-5" />
            </div>
            <div>
              <div className="text-lg font-bold text-gray-800">Redis {data?.version || '-'}</div>
              <div className="text-xs text-gray-400">
                运行时长: {Math.round((data?.uptime_in_seconds ?? 0) / 60)} 分钟
              </div>
            </div>
          </div>
          <span className={`px-3 py-1 rounded-full text-sm ${
            running ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-500'
          }`}>
            {running ? '运行中' : '未连接'}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard icon={<Database className="w-4 h-4 text-red-500" />} label="客户端数" value={data?.connected_clients ?? 0} />
          <StatCard icon={<Key className="w-4 h-4 text-sky-500" />} label="总键数" value={data?.total_keys ?? 0} />
          <StatCard icon={<RefreshCw className="w-4 h-4 text-amber-500" />} label="内存占用" value={data?.used_memory_human || '-'} isText />
          <StatCard icon={<AlertTriangle className="w-4 h-4 text-sakura-500" />} label="峰值内存" value={data?.used_memory_peak_human || '-'} isText />
        </div>
      </div>

      {/* 实时统计 */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-gray-800">实时统计</h3>
          <span className="text-xs text-gray-400">每 10 秒自动刷新</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <StatCard icon={<Server className="w-4 h-4 text-green-500" />} label="连接的客户端" value={data?.connected_clients ?? 0} />
          <StatCard icon={<DatabaseZap className="w-4 h-4 text-amber-500" />} label="内存使用" value={data?.used_memory_human || '-'} isText />
          <StatCard icon={<AlertTriangle className="w-4 h-4 text-red-500" />} label="峰值内存" value={data?.used_memory_peak_human || '-'} isText />
        </div>
        {statusQ.isLoading && !data && <div className="mt-3 text-sm text-gray-400">加载中...</div>}
      </div>
    </div>
  )
}

// ============================================================================
// Tab 2: 连接配置
// ============================================================================
function ConnectionTab({
  form, setForm, onSave, savePending, loadExample,
}: {
  form: { host: string; port: number; password: string; database: number }
  setForm: (v: any) => void
  onSave: () => void
  savePending: boolean
  loadExample: () => void
}) {
  return (
    <div className="card p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Server className="w-5 h-5 text-sakura-500" />
          <h2 className="font-bold text-gray-800">Redis 连接配置</h2>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={loadExample} className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
            <FileText className="w-3 h-3" /> 配置示例
          </button>
          <a href={DOCS_URL} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
            <ExternalLink className="w-3 h-3" /> 官方文档
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="text-xs text-gray-500 block mb-1">主机</label>
          <input
            value={form.host}
            onChange={(e) => setForm({ ...form, host: e.target.value })}
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
          />
          <p className="text-xs text-gray-400 mt-1">Redis 服务器地址,本地通常为 localhost</p>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">端口</label>
          <input
            type="number"
            value={form.port}
            onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
          />
          <p className="text-xs text-gray-400 mt-1">默认端口 6379</p>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">密码</label>
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
          />
          <p className="text-xs text-gray-400 mt-1">如果 Redis 设置了密码,请在此填写</p>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">默认数据库</label>
          <input
            type="number"
            min={0}
            max={15}
            value={form.database}
            onChange={(e) => setForm({ ...form, database: Number(e.target.value) })}
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
          />
          <p className="text-xs text-gray-400 mt-1">Redis 默认有 16 个数据库(0-15)</p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 mt-6 pt-4 border-t border-gray-100">
        <button onClick={onSave} disabled={savePending} className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2">
          <Save className="w-4 h-4" />
          {savePending ? '保存中...' : '保存配置'}
        </button>
      </div>
    </div>
  )
}

// ============================================================================
// Tab 3: 内存与淘汰
// ============================================================================
function MemoryTab({
  form, setForm, onSave, savePending, loadExample, statusData,
}: {
  form: { maxmemory: string; maxmemory_policy: string }
  setForm: (v: any) => void
  onSave: () => void
  savePending: boolean
  loadExample: () => void
  statusData?: RedisStatusInfo
}) {
  return (
    <div className="space-y-4">
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <DatabaseZap className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">内存与淘汰策略</h2>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={loadExample} className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <FileText className="w-3 h-3" /> 配置示例
            </button>
            <a href={DOCS_URL + '/management/eviction/'} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> 官方文档
            </a>
          </div>
        </div>

        {/* 当前内存状态 */}
        {statusData && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
            <div className="bg-sakura-50/50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">当前内存使用</div>
              <div className="text-lg font-semibold text-gray-800">{statusData.used_memory_human}</div>
            </div>
            <div className="bg-sakura-50/50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">内存峰值</div>
              <div className="text-lg font-semibold text-gray-800">{statusData.used_memory_peak_human}</div>
            </div>
            <div className="bg-sakura-50/50 rounded-lg p-3">
              <div className="text-xs text-gray-500 mb-1">总键数</div>
              <div className="text-lg font-semibold text-gray-800">{statusData.total_keys}</div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">最大内存限制</label>
            <input
              value={form.maxmemory}
              onChange={(e) => setForm({ ...form, maxmemory: e.target.value })}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200"
            />
            <p className="text-xs text-gray-400 mt-1">如: 256mb, 512mb, 1gb。设为 0 表示不限制</p>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">淘汰策略</label>
            <select
              value={form.maxmemory_policy}
              onChange={(e) => setForm({ ...form, maxmemory_policy: e.target.value })}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
            >
              {EVICTION_POLICIES.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* 策略说明 */}
        <div className="mt-4 p-3 bg-sakura-50/30 rounded-lg text-xs text-gray-600">
          💡 <strong>策略说明:</strong> 当内存达到 maxmemory 时,Redis 会根据选择的策略淘汰数据。
          <br />• <code className="bg-white px-1 rounded">noeviction</code>: 不淘汰,写入命令会报错
          <br />• <code className="bg-white px-1 rounded">allkeys-lru</code>: 推荐方案,淘汰最少使用的键
          <br />• <code className="bg-white px-1 rounded">volatile-*</code>: 仅淘汰设置了过期时间的键
        </div>

        <div className="flex items-center justify-end gap-2 mt-6 pt-4 border-t border-gray-100">
          <button onClick={onSave} disabled={savePending} className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2">
            <Save className="w-4 h-4" />
            {savePending ? '保存中...' : '保存配置'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// Tab 4: 持久化
// ============================================================================
function PersistenceTab({
  form, setForm, onSave, savePending, loadExample,
}: {
  form: { rdb_enabled: boolean; rdb_save_interval: number; aof_enabled: boolean; aof_sync_policy: string }
  setForm: (v: any) => void
  onSave: () => void
  savePending: boolean
  loadExample: () => void
}) {
  return (
    <div className="space-y-4">
      {/* RDB 配置 */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">RDB 快照持久化</h2>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={loadExample} className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <FileText className="w-3 h-3" /> 配置示例
            </button>
            <a href={DOCS_URL + '/management/persistence/'} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> 官方文档
            </a>
          </div>
        </div>

        <div className="mb-4 p-3 bg-sakura-50/30 rounded-lg text-xs text-gray-600">
          💡 {PERSISTENCE_DESC.rdb}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">启用 RDB</label>
            <label className="flex items-center gap-2 cursor-pointer mt-1">
              <input
                type="checkbox"
                checked={form.rdb_enabled}
                onChange={(e) => setForm({ ...form, rdb_enabled: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              <span className="text-sm text-gray-600">{form.rdb_enabled ? '已启用' : '已禁用'}</span>
            </label>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">保存间隔(秒)</label>
            <input
              type="number"
              value={form.rdb_save_interval}
              onChange={(e) => setForm({ ...form, rdb_save_interval: Number(e.target.value) })}
              disabled={!form.rdb_enabled}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-200 disabled:opacity-40"
            />
            <p className="text-xs text-gray-400 mt-1">默认 600 秒(10 分钟)</p>
          </div>
        </div>
      </div>

      {/* AOF 配置 */}
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <DatabaseZap className="w-5 h-5 text-sakura-500" />
          <h2 className="font-bold text-gray-800">AOF 日志持久化</h2>
        </div>

        <div className="mb-4 p-3 bg-sakura-50/30 rounded-lg text-xs text-gray-600">
          💡 {PERSISTENCE_DESC.aof}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">启用 AOF</label>
            <label className="flex items-center gap-2 cursor-pointer mt-1">
              <input
                type="checkbox"
                checked={form.aof_enabled}
                onChange={(e) => setForm({ ...form, aof_enabled: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              <span className="text-sm text-gray-600">{form.aof_enabled ? '已启用' : '已禁用'}</span>
            </label>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">同步策略</label>
            <select
              value={form.aof_sync_policy}
              onChange={(e) => setForm({ ...form, aof_sync_policy: e.target.value })}
              disabled={!form.aof_enabled}
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200 disabled:opacity-40"
            >
              <option value="always">always - 每次写操作都同步</option>
              <option value="everysec">everysec - 每秒同步一次(推荐)</option>
              <option value="no">no - 由操作系统决定</option>
            </select>
            <p className="text-xs text-gray-400 mt-1">
              {PERSISTENCE_DESC[form.aof_sync_policy] || ''}
            </p>
          </div>
        </div>

        {/* 保存按钮 */}
        <div className="flex items-center justify-end gap-2 mt-6 pt-4 border-t border-gray-100">
          <button onClick={onSave} disabled={savePending} className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2">
            <Save className="w-4 h-4" />
            {savePending ? '保存中...' : '保存配置'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// Tab 5: 键管理
// ============================================================================
function KeysTab({
  pattern, setPattern, keysQ, running, onDeleteKey, onFlush, flushPending,
}: {
  pattern: string
  setPattern: (v: string) => void
  keysQ: any
  running: boolean
  onDeleteKey: (key: string) => void
  onFlush: () => void
  flushPending: boolean
}) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="匹配模式(如 session:* 或 *)"
              className="pl-9 pr-4 py-2 bg-sakura-50/50 rounded-lg text-sm w-64 outline-none focus:ring-2 focus:ring-sakura-200"
            />
          </div>
          <button
            onClick={() => keysQ.refetch()}
            className="px-3 py-2 rounded-lg bg-sakura-50 text-sakura-500 text-sm hover:bg-sakura-100"
          >
            搜索
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onFlush}
            disabled={!running || flushPending}
            className="px-3 py-2 rounded-lg bg-red-50 text-red-500 text-sm hover:bg-red-100 disabled:opacity-40 flex items-center gap-1"
          >
            <Trash2 className="w-4 h-4" /> 清空当前库
          </button>
        </div>
      </div>

      {!running ? (
        <div className="py-10 text-center text-gray-400 text-sm">Redis 未连接,无法查看键列表</div>
      ) : keysQ.isLoading ? (
        <div className="py-10 text-center text-gray-400 text-sm">加载中...</div>
      ) : !keysQ.data || keysQ.data.length === 0 ? (
        <div className="py-10 text-center text-gray-400 text-sm">没有匹配的键</div>
      ) : (
        <div className="max-h-96 overflow-y-auto border border-sakura-50 rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-sakura-50/50 sticky top-0">
              <tr>
                <th className="text-left p-2">键</th>
                <th className="text-left p-2">类型</th>
                <th className="text-left p-2">TTL</th>
                <th className="text-right p-2">操作</th>
              </tr>
            </thead>
            <tbody>
              {keysQ.data.map((k: RedisKeyInfo) => (
                <tr key={k.key} className="border-t border-sakura-50 hover:bg-sakura-50/30">
                  <td className="p-2 font-mono text-gray-700">{k.key}</td>
                  <td className="p-2">
                    <span className="px-2 py-0.5 rounded-full text-xs bg-sky-100 text-sky-600">{k.type}</span>
                  </td>
                  <td className="p-2 font-mono text-xs text-gray-500">
                    {k.ttl === -1 ? '永久' : k.ttl === -2 ? '已过期' : `${k.ttl}s`}
                  </td>
                  <td className="p-2 text-right">
                    <button
                      onClick={() => onDeleteKey(k.key)}
                      className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500"
                      title="删除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ============================================================================
// Tab 6: 慢查询日志
// ============================================================================
function SlowLogTab({ slowLogQ }: { slowLogQ: any }) {
  const data = slowLogQ.data as RedisSlowLogInfo[] | undefined
  const errorMsg = slowLogQ.error?.response?.data?.detail || slowLogQ.error?.message || '未知错误'

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">慢查询日志</h2>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => slowLogQ.refetch()} className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <RefreshCw className="w-3 h-3" /> 刷新
            </button>
            <a href={DOCS_URL + '/manage/observability/logging/#slowlog'} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> 官方文档
            </a>
          </div>
        </div>

        <div className="mb-4 p-3 bg-amber-50/50 border border-amber-200 rounded-lg text-xs text-amber-700">
          💡 慢查询日志记录执行时间超过阈值的命令。默认阈值为 10ms,可在 Redis 配置中修改 <code className="bg-white px-1 rounded">slowlog-log-slower-than</code>。
        </div>

        {slowLogQ.isLoading ? (
          <div className="text-sm text-gray-400 py-8 text-center">加载中...</div>
        ) : slowLogQ.isError ? (
          <div className="py-8 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-2" />
            <div className="text-sm text-amber-700">{errorMsg}</div>
            <button onClick={() => slowLogQ.refetch()} className="mt-3 text-xs text-sakura-500 hover:underline">
              点击重试
            </button>
          </div>
        ) : !data || data.length === 0 ? (
          <div className="text-sm text-gray-400 py-8 text-center">暂无慢查询记录</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-sakura-50/50">
                <tr>
                  <th className="text-left p-3">ID</th>
                  <th className="text-left p-3">时间</th>
                  <th className="text-left p-3">命令</th>
                  <th className="text-left p-3">执行时间</th>
                  <th className="text-left p-3">客户端地址</th>
                </tr>
              </thead>
              <tbody>
                {data.map((log) => (
                  <tr key={log.id} className="border-t border-sakura-50 hover:bg-sakura-50/30">
                    <td className="p-3 font-mono text-gray-600">{log.id}</td>
                    <td className="p-3 text-gray-600">{log.timestamp ? new Date(log.timestamp).toLocaleString('zh-CN') : '-'}</td>
                    <td className="p-3 font-mono text-gray-800 max-w-md truncate">{log.command}</td>
                    <td className="p-3">
                      <span className={cn(
                        'px-2 py-0.5 rounded-full text-xs font-medium',
                        log.duration_us > 10000 ? 'bg-red-100 text-red-600' :
                        log.duration_us > 5000 ? 'bg-amber-100 text-amber-600' :
                        'bg-green-100 text-green-600'
                      )}>
                        {log.duration_us > 1000
                          ? `${(log.duration_us / 1000).toFixed(2)} ms`
                          : `${log.duration_us} μs`}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-xs text-gray-500">{log.client_addr || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ============================================================================
// Tab 7: 数据库列表
// ============================================================================
function DatabasesTab({ databasesQ }: { databasesQ: any }) {
  const data = databasesQ.data as RedisDatabaseInfo[] | undefined

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-sakura-500" />
            <h2 className="font-bold text-gray-800">Redis 数据库列表</h2>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => databasesQ.refetch()} className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <RefreshCw className="w-3 h-3" /> 刷新
            </button>
            <a href={DOCS_URL + '/manage/keyspace/'} target="_blank" rel="noreferrer" className="text-xs text-sakura-500 hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> 官方文档
            </a>
          </div>
        </div>

        <div className="mb-4 p-3 bg-sakura-50/30 rounded-lg text-xs text-gray-600">
          💡 Redis 提供 16 个独立的数据库(db0 ~ db15),每个数据库有自己独立的键空间。
          不同数据库之间的数据是隔离的,可以通过 <code className="bg-white px-1 rounded">SELECT</code> 命令切换。
        </div>

        {databasesQ.isLoading ? (
          <div className="text-sm text-gray-400 py-8 text-center">加载中...</div>
        ) : !data || data.length === 0 ? (
          <div className="text-sm text-gray-400 py-8 text-center">暂无数据库信息</div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
            {data.map((db) => (
              <div
                key={db.db}
                className={cn(
                  'p-4 rounded-xl border-2 text-center transition',
                  db.keys > 0
                    ? 'border-sakura-200 bg-sakura-50/50'
                    : 'border-gray-100 bg-gray-50'
                )}
              >
                <div className="text-xs text-gray-500 mb-1">db{db.db}</div>
                <div className="text-xl font-bold text-gray-800">{db.keys}</div>
                <div className="text-xs text-gray-500 mt-1">
                  {db.expires > 0 ? (
                    <span className="text-amber-600">过期: {db.expires}</span>
                  ) : (
                    <span className="text-gray-400">无过期键</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ============================================================================
// 辅助组件
// ============================================================================
function StatCard({ icon, label, value, isText }: { icon: React.ReactNode; label: string; value: number | string; isText?: boolean }) {
  return (
    <div className="bg-sakura-50/50 rounded-lg p-3">
      <div className="flex items-center gap-1 text-xs text-gray-500 mb-1">{icon}<span>{label}</span></div>
      <div className={`font-bold text-gray-800 ${isText ? 'text-base' : 'text-xl'}`}>{value}</div>
    </div>
  )
}