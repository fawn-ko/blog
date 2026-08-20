import { useEffect, useState } from 'react'
import {
  Database, Plus, Trash2, RotateCcw, Shield,
  HardDrive, FileCheck, AlertTriangle, Settings,
  Download, Clock, X, Play,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { securityApi, type Snapshot, type SnapshotConfig, type SnapshotTestResult } from '@/api/security'

export default function SnapshotManager() {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [config, setConfig] = useState<SnapshotConfig | null>(null)
  const [loading, setLoading] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showConfigModal, setShowConfigModal] = useState(false)
  const [showRestoreModal, setShowRestoreModal] = useState<Snapshot | null>(null)
  const [showTestResult, setShowTestResult] = useState<SnapshotTestResult | null>(null)
  const [newSnapshot, setNewSnapshot] = useState({ name: '', description: '' })
  const [configForm, setConfigForm] = useState({ snapshot_dir: 'snapshots', max_snapshots: 3, retention_days: 7 })

  const loadData = async () => {
    try {
      setLoading(true)
      const [snapData, cfgData] = await Promise.all([
        securityApi.listSnapshots(),
        securityApi.getSnapshotConfig(),
      ])
      setSnapshots(snapData.items)
      setConfig(cfgData)
      setConfigForm({ snapshot_dir: cfgData.snapshot_dir, max_snapshots: cfgData.max_snapshots, retention_days: cfgData.retention_days || 7 })
    } catch { /* ignore */ }
    finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleCreateSnapshot = async () => {
    if (!newSnapshot.name.trim()) {
      toast.error('请输入快照名称')
      return
    }
    try {
      setLoading(true)
      await securityApi.createSnapshot({
        name: newSnapshot.name,
        description: newSnapshot.description || undefined,
      })
      toast.success('快照创建成功!')
      setShowCreateModal(false)
      setNewSnapshot({ name: '', description: '' })
      loadData()
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '快照创建失败')
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteSnapshot = async (id: number) => {
    if (!confirm('确定要删除此快照吗?删除后无法恢复!')) return
    try {
      await securityApi.deleteSnapshot(id)
      toast.success('快照已删除')
      loadData()
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '删除失败')
    }
  }

  const handleRestoreSnapshot = async () => {
    if (!showRestoreModal) return
    try {
      setLoading(true)
      const result = await securityApi.restoreSnapshot(showRestoreModal.id, true)
      setShowRestoreModal(null)
      toast.success(result.message)
      loadData()
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '回滚失败')
    } finally {
      setLoading(false)
    }
  }

  const handleTestSnapshot = async (snapshot: Snapshot) => {
    try {
      setLoading(true)
      const result = await securityApi.testSnapshot(snapshot.id)
      setShowTestResult(result)
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '测试失败')
    } finally {
      setLoading(false)
    }
  }

  const handleSaveConfig = async () => {
    try {
      setLoading(true)
      await securityApi.updateSnapshotConfig(configForm.snapshot_dir, configForm.max_snapshots, configForm.retention_days)
      toast.success('配置已保存')
      setShowConfigModal(false)
      loadData()
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '配置保存失败')
    } finally {
      setLoading(false)
    }
  }

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  }

  const typeLabels: Record<string, { label: string; color: string }> = {
    manual: { label: '手动创建', color: 'bg-blue-100 text-blue-700' },
    scan_fix: { label: '修复前快照', color: 'bg-orange-100 text-orange-700' },
    scheduled: { label: '定时快照', color: 'bg-purple-100 text-purple-700' },
  }

  return (
    <div className="p-6 space-y-6">
      {/* 页面头部 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-purple-100 rounded-lg">
            <Database className="w-6 h-6 text-purple-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">快照管理</h1>
            <p className="text-sm text-gray-500">系统状态快照，支持一键回滚</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowConfigModal(true)}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium text-gray-700 disabled:opacity-50"
          >
            <Settings className="w-4 h-4" />
            快照配置
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-medium disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            创建快照
          </button>
        </div>
      </div>

      {/* 概览卡片 */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 rounded-full">
              <HardDrive className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">{config?.current_count || snapshots.length}</div>
              <div className="text-sm text-gray-500">当前快照数</div>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-orange-100 rounded-full">
              <Database className="w-5 h-5 text-orange-600" />
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">{config?.max_snapshots || 3}</div>
              <div className="text-sm text-gray-500">最大快照数</div>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-100 rounded-full">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">{config?.retention_days || 7}</div>
              <div className="text-sm text-gray-500">保留天数</div>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 rounded-full">
              <FileCheck className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <div className="text-sm font-medium text-gray-900 truncate">{config?.snapshot_dir || '-'}</div>
              <div className="text-sm text-gray-500">存储路径</div>
            </div>
          </div>
        </div>
      </div>

      {/* 快照列表 */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
        <div className="p-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">快照列表</h2>
          <span className="text-sm text-gray-500">共 {snapshots.length} 个快照</span>
        </div>

        {snapshots.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <Database className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p className="text-sm">暂无快照记录</p>
            <p className="text-xs mt-1">创建快照可在安全修复前备份系统状态</p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="mt-3 text-sm text-purple-600 hover:text-purple-700 font-medium"
            >
              创建第一个快照 →
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {snapshots.map((snap) => {
              const typeInfo = typeLabels[snap.snapshot_type] || typeLabels.manual
              const isAvailable = snap.status === 'completed'
              return (
                <div key={snap.id} className="p-4 hover:bg-gray-50">
                  <div className="flex items-start gap-4">
                    <div className={`p-2 rounded-full ${isAvailable ? 'bg-green-100' : 'bg-red-100'}`}>
                      {isAvailable ? (
                        <Shield className="w-5 h-5 text-green-600" />
                      ) : (
                        <AlertTriangle className="w-5 h-5 text-red-600" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-gray-900 truncate">{snap.name}</h3>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${typeInfo.color}`}>
                          {typeInfo.label}
                        </span>
                        {snap.is_auto && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600">
                            自动
                          </span>
                        )}
                      </div>
                      {snap.description && (
                        <p className="text-sm text-gray-500 mt-1">{snap.description}</p>
                      )}
                      <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {snap.created_at ? new Date(snap.created_at).toLocaleString('zh-CN') : '-'}
                        </span>
                        {snap.expires_at && (
                          <span className={`inline-flex items-center gap-1 ${new Date(snap.expires_at) < new Date() ? 'text-red-500' : 'text-amber-600'}`}>
                            <Clock className="w-3 h-3" />
                            过期: {new Date(snap.expires_at).toLocaleString('zh-CN')}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <HardDrive className="w-3 h-3" />
                          {formatFileSize(snap.file_size)}
                        </span>
                        {snap.created_by && (
                          <span>操作人: {snap.created_by}</span>
                        )}
                        {snap.restored_at && (
                          <span className="text-orange-600">
                            上次回滚: {snap.restored_by} ({new Date(snap.restored_at).toLocaleString('zh-CN')})
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleTestSnapshot(snap)}
                        disabled={!isAvailable || loading}
                        className="inline-flex items-center gap-1 px-3 py-1 border border-gray-300 rounded text-xs hover:bg-gray-100 disabled:opacity-50"
                      >
                        <FileCheck className="w-3 h-3" />
                        完整性测试
                      </button>
                      <button
                        onClick={() => setShowRestoreModal(snap)}
                        disabled={!isAvailable || loading}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-orange-600 text-white rounded text-xs hover:bg-orange-700 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        回滚
                      </button>
                      <button
                        onClick={() => handleDeleteSnapshot(snap.id)}
                        disabled={loading}
                        className="inline-flex items-center p-1 text-gray-400 hover:text-red-500 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 创建快照弹窗 */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowCreateModal(false)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">创建系统快照</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">快照名称</label>
                <input
                  type="text"
                  value={newSnapshot.name}
                  onChange={(e) => setNewSnapshot({ ...newSnapshot, name: e.target.value })}
                  placeholder="如: 系统修复前快照"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">描述(可选)</label>
                <textarea
                  value={newSnapshot.description}
                  onChange={(e) => setNewSnapshot({ ...newSnapshot, description: e.target.value })}
                  placeholder="描述快照的用途和内容"
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-blue-800">
                    <strong>说明:</strong> 快照会备份当前系统的数据库文件。系统最多保存 {config?.max_snapshots || 3} 个快照,超出后自动删除最旧的。
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setShowCreateModal(false)}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                onClick={handleCreateSnapshot}
                disabled={loading}
                className="flex-1 px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50"
              >
                {loading ? '创建中...' : '创建快照'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 回滚确认弹窗 */}
      {showRestoreModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowRestoreModal(null)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-orange-100 rounded-full">
                <AlertTriangle className="w-6 h-6 text-orange-600" />
              </div>
              <h2 className="text-lg font-semibold text-gray-900">确认回滚快照</h2>
            </div>
            <p className="text-sm text-gray-600 mb-4">
              您即将回滚到快照 <strong>"{showRestoreModal.name}"</strong> ({showRestoreModal.created_at ? new Date(showRestoreModal.created_at).toLocaleString('zh-CN') : ''})
            </p>
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div className="text-xs text-red-800">
                  <strong>警告:</strong> 回滚将覆盖当前所有数据!此操作不可撤销,请确认已备份当前状态。
                </div>
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowRestoreModal(null)}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                onClick={handleRestoreSnapshot}
                disabled={loading}
                className="flex-1 px-4 py-2 bg-orange-600 text-white rounded-lg text-sm font-medium hover:bg-orange-700 disabled:opacity-50"
              >
                {loading ? '回滚中...' : '确认回滚'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 配置弹窗 */}
      {showConfigModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowConfigModal(false)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">快照配置</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">快照保存路径</label>
                <input
                  type="text"
                  value={configForm.snapshot_dir}
                  onChange={(e) => setConfigForm({ ...configForm, snapshot_dir: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">快照文件的存储目录(相对于项目根目录或绝对路径)</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">最大快照数量</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={configForm.max_snapshots}
                  onChange={(e) => setConfigForm({ ...configForm, max_snapshots: parseInt(e.target.value) || 3 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">超过限制的旧快照将被自动删除(1-10)</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">快照保留天数</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={configForm.retention_days}
                  onChange={(e) => setConfigForm({ ...configForm, retention_days: parseInt(e.target.value) || 7 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">过期快照将被自动删除(1-365天,默认7天)</p>
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setShowConfigModal(false)}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                onClick={handleSaveConfig}
                disabled={loading}
                className="flex-1 px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50"
              >
                {loading ? '保存中...' : '保存配置'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 测试结果弹窗 */}
      {showTestResult && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowTestResult(null)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              {showTestResult.failed === 0 ? (
                <div className="p-2 bg-green-100 rounded-full">
                  <FileCheck className="w-6 h-6 text-green-600" />
                </div>
              ) : (
                <div className="p-2 bg-yellow-100 rounded-full">
                  <AlertTriangle className="w-6 h-6 text-yellow-600" />
                </div>
              )}
              <h2 className="text-lg font-semibold text-gray-900">快照完整性测试结果</h2>
            </div>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-center">
                <div className="text-2xl font-bold text-green-600">{showTestResult.passed}</div>
                <div className="text-xs text-green-700">测试通过</div>
              </div>
              <div className={`p-3 ${showTestResult.failed === 0 ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'} rounded-lg text-center`}>
                <div className={`text-2xl font-bold ${showTestResult.failed === 0 ? 'text-green-600' : 'text-red-600'}`}>{showTestResult.failed}</div>
                <div className={`text-xs ${showTestResult.failed === 0 ? 'text-green-700' : 'text-red-700'}`}>测试失败</div>
              </div>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto mb-4">
              {showTestResult.details.map((detail, idx) => (
                <div key={idx} className={`p-3 rounded border-l-4 ${detail.status === 'pass' ? 'border-green-400 bg-green-50' : 'border-red-400 bg-red-50'}`}>
                  <div className="flex items-center gap-2">
                    {detail.status === 'pass' ? (
                      <FileCheck className="w-4 h-4 text-green-600" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-600" />
                    )}
                    <span className="text-sm font-medium text-gray-900">{detail.test}</span>
                  </div>
                  <p className={`text-xs mt-1 ${detail.status === 'pass' ? 'text-green-700' : 'text-red-700'}`}>{detail.message}</p>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowTestResult(null)}
              className="w-full px-4 py-2 bg-gray-100 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-200"
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
