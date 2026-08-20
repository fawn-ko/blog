// ===========================================================================
// 个人资料页 — 展示与编辑用户信息
// ===========================================================================
import { useState } from 'react' // useState 状态钩子
import { useAuthStore } from '@/store/auth' // 认证状态管理
import { User, Mail, Calendar, Edit3, Save } from 'lucide-react' // 图标组件
import toast from 'react-hot-toast' // Toast 提示
import api from '@/api/client' // HTTP 客户端
import { formatDate } from '@/lib/utils' // 日期格式化工具

export default function Profile() {
  const { user, setUser } = useAuthStore() // 获取当前用户与设置用户的方法
  const [editing, setEditing] = useState(false) // 编辑模式开关状态
  const [form, setForm] = useState({ // 编辑表单状态
    nickname: user?.nickname || '', // 昵称
    avatar: user?.avatar || '', // 头像 URL
    bio: user?.bio || '', // 个人简介
  })

  // 用户未登录时不渲染(路由已保护,此处兜底)
  if (!user) return null

  // 保存资料:PUT 提交修改请求
  const handleSave = async () => {
    try {
      const updated = await api.put('/auth/me', form) // 发送更新请求
      setUser({ ...user, ...updated }) // 合并本地状态与服务端返回
      setEditing(false) // 退出编辑模式
      toast.success('保存成功!')
    } catch {
      // 错误已由拦截器提示
    }
  }

  return (
    <div className="max-w-2xl mx-auto">
      {/* ---------- 用户卡片 ---------- */}
      <div className="card p-8 mb-6">
        <div className="flex items-center gap-6">
          {/* 用户头像(条件渲染:有头像显示图片,无头像显示首字母) */}
          {user.avatar ? (
            <img src={user.avatar} alt="avatar" className="w-24 h-24 rounded-full border-4 border-sakura-100" />
          ) : (
            <div className="w-24 h-24 rounded-full bg-gradient-to-br from-sakura-400 to-sakura-500
                            flex items-center justify-center text-white text-4xl font-bold">
              {user.nickname?.[0] || user.username[0]} {/* 取昵称或用户名首字母 */}
            </div>
          )}

          <div className="flex-1">
            {/* 用户名 + 管理员徽章 */}
            <h2 className="text-2xl font-bold text-gray-800">
              {user.nickname || user.username}
              {user.role === 'admin' && <span className="badge ml-2">管理员</span>}
            </h2>
            {/* 账号信息:用户名 + 邮箱 */}
            <div className="flex items-center gap-4 text-sm text-gray-400 mt-2">
              <span className="flex items-center gap-1"><User className="w-4 h-4" /> {user.username}</span>
              <span className="flex items-center gap-1"><Mail className="w-4 h-4" /> {user.email}</span>
            </div>
            {/* 注册时间 */}
            <p className="flex items-center gap-1 text-sm text-gray-400 mt-1">
              <Calendar className="w-4 h-4" /> 注册于 {formatDate(user.created_at)}
            </p>
          </div>
        </div>

        {/* 个人简介(条件渲染:有简介且非编辑模式时显示) */}
        {user.bio && !editing && (
          <p className="mt-4 text-gray-600 bg-sakura-50/50 rounded-xl p-4">{user.bio}</p>
        )}
      </div>

      {/* ---------- 编辑表单 ---------- */}
      <div className="card p-8">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-bold text-gray-800">编辑资料</h3>
          {/* 编辑/保存按钮切换(条件渲染) */}
          {!editing ? (
            <button onClick={() => setEditing(true)} className="btn-outline !py-1.5 text-sm flex items-center gap-1">
              <Edit3 className="w-4 h-4" /> 编辑
            </button>
          ) : (
            <button onClick={handleSave} className="btn-primary !py-1.5 text-sm flex items-center gap-1">
              <Save className="w-4 h-4" /> 保存
            </button>
          )}
        </div>

        {/* 表单字段(编辑模式下启用,非编辑模式下禁用只读) */}
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-gray-600 mb-1">昵称</label>
            <input
              type="text"
              value={form.nickname} // 绑定昵称
              onChange={(e) => setForm({ ...form, nickname: e.target.value })} // 更新昵称
              disabled={!editing} // 非编辑模式禁用
              className="input-anime disabled:bg-gray-50"
            />
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">头像 URL</label>
            <input
              type="text"
              value={form.avatar} // 绑定头像 URL
              onChange={(e) => setForm({ ...form, avatar: e.target.value })} // 更新头像 URL
              disabled={!editing} // 非编辑模式禁用
              className="input-anime disabled:bg-gray-50"
              placeholder="https://..."
            />
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">个人简介</label>
            <textarea
              value={form.bio} // 绑定简介
              onChange={(e) => setForm({ ...form, bio: e.target.value })} // 更新简介
              disabled={!editing} // 非编辑模式禁用
              className="input-anime min-h-[100px] resize-none disabled:bg-gray-50"
              placeholder="介绍一下自己吧..."
            />
          </div>
        </div>
      </div>
    </div>
  )
}