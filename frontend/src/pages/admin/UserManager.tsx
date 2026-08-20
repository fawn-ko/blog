// ===========================================================================
// 用户管理 — 搜索/筛选/改角色/启停/新建/删除/重置密码
// 重置自己密码:跳转到 /admin/change-password 进行原密码验证
// 重置他人密码:弹窗直接重置(管理员权限即可)
// ===========================================================================
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search, Shield, ShieldCheck, Ban, CheckCircle, Plus, Trash2, KeyRound, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { listUsers, updateUser, createUser, deleteUser, resetUserPassword, type UserQuery } from '@/api/admin'
import { useAuthStore } from '@/store/auth'
import { formatDate } from '@/lib/utils'

// ---------- 新建用户表单类型 ----------
interface NewUserForm {
  username: string
  email: string
  password: string
  role: 'admin' | 'user'
  is_active: boolean
}

export default function UserManager() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const currentUser = useAuthStore((s) => s.user)  // 当前登录用户

  // ---------- 筛选状态 ----------
  const [query, setQuery] = useState<UserQuery>({ page: 1, page_size: 20 })
  const [keyword, setKeyword] = useState('')

  // ---------- 弹窗状态 ----------
  const [createOpen, setCreateOpen] = useState(false)
  const [resetTarget, setResetTarget] = useState<{ id: number; username: string } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; username: string } | null>(null)

  // ---------- 查询用户列表 ----------
  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', query],
    queryFn: () => listUsers(query),
  })

  // ---------- 修改用户(角色/状态) ----------
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: { role?: 'admin' | 'user'; is_active?: boolean } }) =>
      updateUser(id, data),
    onSuccess: () => {
      toast.success('更新成功')
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    },
  })

  // ---------- 创建用户 ----------
  const createMutation = useMutation({
    mutationFn: (payload: NewUserForm) => createUser(payload),
    onSuccess: () => {
      toast.success('用户创建成功')
      setCreateOpen(false)
      setNewUserForm({ username: '', email: '', password: '', role: 'user', is_active: true })
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    },
  })

  // ---------- 删除用户 ----------
  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteUser(id),
    onSuccess: () => {
      toast.success('用户已删除')
      setDeleteTarget(null)
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    },
  })

  // ---------- 重置密码 ----------
  const resetMutation = useMutation({
    mutationFn: ({ id, pwd }: { id: number; pwd: string }) => resetUserPassword(id, pwd),
    onSuccess: () => {
      toast.success('密码已重置')
      setResetTarget(null)
      setResetPwd('')
    },
  })
  // ---------- 新建表单状态 ----------
  const [newUserForm, setNewUserForm] = useState<NewUserForm>({
    username: '', email: '', password: '', role: 'user', is_active: true,
  })

  // ---------- 重置密码临时值 ----------
  const [resetPwd, setResetPwd] = useState('')

  // ---------- 搜索 ----------
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setQuery((q) => ({ ...q, keyword: keyword || undefined, page: 1 }))
  }

  // ---------- 切换角色 ----------
  const handleToggleRole = (id: number, currentRole: string, username: string) => {
    if (id === currentUser?.id) {
      toast.error('不能修改自己的角色')
      return
    }
    const nextRole = currentRole === 'admin' ? 'user' : 'admin'
    if (confirm(`确认将「${username}」的角色改为 ${nextRole === 'admin' ? '管理员' : '普通用户'}?`)) {
      updateMutation.mutate({ id, data: { role: nextRole } })
    }
  }

  // ---------- 切换启用状态 ----------
  const handleToggleActive = (id: number, currentActive: boolean, username: string) => {
    const action = currentActive ? '禁用' : '启用'
    if (confirm(`确认${action}用户「${username}」?`)) {
      updateMutation.mutate({ id, data: { is_active: !currentActive } })
    }
  }

  // ---------- 提交新建 ----------
  const handleCreateSubmit = () => {
    if (!newUserForm.username.trim() || !newUserForm.email.trim() || !newUserForm.password) {
      toast.error('请填写完整信息')
      return
    }
    if (newUserForm.password.length < 8) {
      toast.error('密码长度至少 8 位')
      return
    }
    createMutation.mutate(newUserForm)
  }

  // ---------- 提交重置密码 ----------
  const handleResetSubmit = () => {
    if (!resetTarget) return
    if (resetPwd.length < 8) {
      toast.error('密码长度至少 8 位')
      return
    }
    resetMutation.mutate({ id: resetTarget.id, pwd: resetPwd })
  }

  const users = data?.items ?? []

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">👥 用户管理</h1>
          <p className="text-sm text-gray-400 mt-1">管理用户角色与启用状态 · 支持新建/删除/重置密码</p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="btn-primary flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> 新建用户
        </button>
      </div>

      {/* ---------- 筛选栏 ---------- */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索用户名/邮箱"
              className="pl-9 pr-4 py-2 bg-sakura-50/50 rounded-lg text-sm w-56 outline-none focus:ring-2 focus:ring-sakura-200"
            />
          </div>
          <button type="submit" className="btn-primary !py-2 text-sm">搜索</button>
        </form>

        {/* 角色筛选 */}
        <select
          value={query.role ?? ''}
          onChange={(e) => setQuery((q) => ({ ...q, role: e.target.value || undefined, page: 1 }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        >
          <option value="">全部角色</option>
          <option value="admin">管理员</option>
          <option value="user">普通用户</option>
        </select>

        {/* 状态筛选 */}
        <select
          value={query.is_active === undefined ? '' : String(query.is_active)}
          onChange={(e) => setQuery((q) => ({
            ...q,
            is_active: e.target.value === '' ? undefined : e.target.value === 'true',
            page: 1,
          }))}
          className="px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
        >
          <option value="">全部状态</option>
          <option value="true">已启用</option>
          <option value="false">已禁用</option>
        </select>
      </div>

      {/* ---------- 用户表格 ---------- */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-400">加载中...</div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-gray-400">暂无用户</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-sakura-50/50 text-gray-600 text-sm">
                <tr>
                  <th className="text-left p-3">用户</th>
                  <th className="text-left p-3">邮箱</th>
                  <th className="text-center p-3">角色</th>
                  <th className="text-center p-3">状态</th>
                  <th className="text-left p-3 hidden md:table-cell">最近登录</th>
                  <th className="text-left p-3 hidden lg:table-cell">登录IP</th>
                  <th className="text-center p-3">操作</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t border-sakura-50 hover:bg-sakura-50/30 transition">
                    {/* 用户名 */}
                    <td className="p-3">
                      <div className="font-medium text-gray-800">{u.username}</div>
                      <div className="text-xs text-gray-400">{formatDate(u.created_at)}注册</div>
                    </td>
                    {/* 邮箱 */}
                    <td className="p-3 text-gray-600 text-sm">{u.email}</td>
                    {/* 角色 */}
                    <td className="p-3 text-center">
                      <span className={`px-2 py-1 rounded-full text-xs ${
                        u.role === 'admin' ? 'bg-sakura-100 text-sakura-600' : 'bg-gray-100 text-gray-500'
                      }`}>
                        {u.role === 'admin' ? '管理员' : '用户'}
                      </span>
                    </td>
                    {/* 状态 */}
                    <td className="p-3 text-center">
                      <span className={`px-2 py-1 rounded-full text-xs ${
                        u.is_active ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-500'
                      }`}>
                        {u.is_active ? '启用' : '禁用'}
                      </span>
                    </td>
                    {/* 最近登录 */}
                    <td className="p-3 text-gray-400 text-sm hidden md:table-cell">
                      {u.last_login ? formatDate(u.last_login) : '从未登录'}
                    </td>
                    {/* 登录IP */}
                    <td className="p-3 text-gray-400 text-sm hidden lg:table-cell">
                      {u.last_login_ip ?? '-'}
                    </td>
                    {/* 操作 */}
                    <td className="p-3">
                      <div className="flex items-center justify-center gap-1 flex-wrap">
                        {/* 切换角色 */}
                        <button
                          onClick={() => handleToggleRole(u.id, u.role, u.username)}
                          disabled={u.id === currentUser?.id}
                          title="切换角色"
                          className="p-2 rounded-lg hover:bg-sakura-50 text-gray-400 hover:text-sakura-500 transition disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          {u.role === 'admin' ? <ShieldCheck className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                        </button>
                        {/* 切换启用状态 */}
                        <button
                          onClick={() => handleToggleActive(u.id, u.is_active, u.username)}
                          title={u.is_active ? '禁用用户' : '启用用户'}
                          className={`p-2 rounded-lg transition ${
                            u.is_active
                              ? 'hover:bg-red-50 text-gray-400 hover:text-red-500'
                              : 'hover:bg-green-50 text-gray-400 hover:text-green-500'
                          }`}
                        >
                          {u.is_active ? <Ban className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                        </button>
                        {/* 重置密码 */}
                        <button
                          onClick={() => {
                            // 重置自己密码 → 跳转到密码修改页(需原密码验证)
                            if (u.id === currentUser?.id) {
                              navigate(
                                `/admin/change-password?id=${u.id}&name=${encodeURIComponent(u.username)}&from=${encodeURIComponent('/admin/users')}`,
                              )
                            } else {
                              // 重置他人密码 → 弹窗直接重置(管理员权限)
                              setResetTarget({ id: u.id, username: u.username })
                              setResetPwd('')
                            }
                          }}
                          title={u.id === currentUser?.id ? '修改我的密码' : '重置密码'}
                          className="p-2 rounded-lg hover:bg-sky-50 text-gray-400 hover:text-sky-500 transition"
                        >
                          <KeyRound className="w-4 h-4" />
                        </button>
                        {/* 删除 */}
                        <button
                          onClick={() => setDeleteTarget({ id: u.id, username: u.username })}
                          disabled={u.id === currentUser?.id}
                          title="删除用户"
                          className="p-2 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition disabled:opacity-30 disabled:cursor-not-allowed"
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

      {/* ---------- 新建用户弹窗 ---------- */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 animate-fade-in">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800">新建用户</h2>
              <button onClick={() => setCreateOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-gray-500">用户名</label>
                <input
                  value={newUserForm.username}
                  onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                  className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
                  placeholder="3-50 位字符"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500">邮箱</label>
                <input
                  type="email"
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                  className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500">初始密码(至少 8 位)</label>
                <input
                  type="password"
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                  className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500">角色</label>
                  <select
                    value={newUserForm.role}
                    onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value as 'admin' | 'user' })}
                    className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none"
                  >
                    <option value="user">普通用户</option>
                    <option value="admin">管理员</option>
                  </select>
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <input
                    type="checkbox"
                    id="is_active"
                    checked={newUserForm.is_active}
                    onChange={(e) => setNewUserForm({ ...newUserForm, is_active: e.target.checked })}
                  />
                  <label htmlFor="is_active" className="text-sm text-gray-600">启用账号</label>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm"
              >
                取消
              </button>
              <button
                onClick={handleCreateSubmit}
                disabled={createMutation.isPending}
                className="btn-primary disabled:opacity-40"
              >
                {createMutation.isPending ? '创建中...' : '创建'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- 重置密码弹窗 ---------- */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 animate-fade-in">
            <h2 className="text-lg font-bold text-gray-800 mb-1">重置密码</h2>
            <p className="text-sm text-gray-500 mb-4">用户: {resetTarget.username}</p>
            <input
              type="password"
              value={resetPwd}
              onChange={(e) => setResetPwd(e.target.value)}
              placeholder="新密码(至少 8 位)"
              className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
            />
            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm"
              >
                取消
              </button>
              <button
                onClick={handleResetSubmit}
                disabled={resetMutation.isPending}
                className="btn-primary disabled:opacity-40"
              >
                {resetMutation.isPending ? '提交中...' : '确认'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- 删除确认弹窗 ---------- */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 animate-fade-in">
            <h2 className="text-lg font-bold text-gray-800 mb-1">删除用户</h2>
            <p className="text-sm text-gray-500 mb-4">
              确定要删除用户「<span className="font-semibold text-gray-700">{deleteTarget.username}</span>」吗?此操作不可恢复。
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm"
              >
                取消
              </button>
              <button
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 rounded-lg bg-red-500 text-white text-sm hover:bg-red-600 disabled:opacity-40"
              >
                {deleteMutation.isPending ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
