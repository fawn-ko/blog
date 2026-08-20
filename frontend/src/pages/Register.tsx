// ===========================================================================
// 注册页 — 用户名 + 邮箱 + 密码
// ===========================================================================
import { useState } from 'react' // useState 状态钩子
import { useNavigate, Link } from 'react-router-dom' // 路由跳转与链接组件
import { UserPlus } from 'lucide-react' // 注册图标
import toast from 'react-hot-toast' // Toast 提示
import { register, login, getMe } from '@/api/auth' // 注册/登录/获取用户信息 API
import { useAuthStore } from '@/store/auth' // 认证状态管理

export default function Register() {
  const navigate = useNavigate() // 路由跳转函数
  const setUser = useAuthStore((s) => s.setUser) // 获取设置用户信息的方法
  const [form, setForm] = useState({ // 注册表单状态
    username: '', email: '', password: '', confirm: '',
  })
  const [loading, setLoading] = useState(false) // 加载状态,控制按钮禁用

  // 注册表单提交处理
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault() // 阻止表单默认提交行为

    // 前端校验:必填项检查
    if (!form.username || !form.email || !form.password) {
      toast.error('请填写完整')
      return
    }
    // 密码长度校验:至少8位
    if (form.password.length < 8) {
      toast.error('密码至少8位')
      return
    }
    // 两次密码一致性校验
    if (form.password !== form.confirm) {
      toast.error('两次密码不一致')
      return
    }

    setLoading(true) // 设置加载中状态
    try {
      // 调用注册接口
      await register({
        username: form.username,
        email: form.email,
        password: form.password,
      })
      // 注册成功后自动登录
      await login({ username: form.username, password: form.password })
      const user = await getMe() // 获取用户信息
      setUser(user) // 存入全局状态
      toast.success('注册成功!')
      navigate('/') // 跳转到首页
    } catch {
      // 错误已由 axios 拦截器统一提示
    } finally {
      setLoading(false) // 恢复按钮状态
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4
                    bg-gradient-to-br from-sakura-100 via-cream to-sky-400/20">
      <div className="card p-8 w-full max-w-md animate-fade-in">
        <div className="text-center mb-8">
          <div className="text-5xl mb-3 animate-bounce-soft">✨</div>
          <h1 className="text-2xl font-cute text-sakura-500">加入我们</h1>
          <p className="text-gray-400 text-sm mt-1">创建你的 Anime Blog 账号</p>
        </div>

        {/* 注册表单 */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-gray-600 mb-1">用户名</label>
            <input
              type="text"
              value={form.username} // 绑定用户名状态
              onChange={(e) => setForm({ ...form, username: e.target.value })} // 更新用户名
              className="input-anime"
              placeholder="3-50个字符"
            />
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">邮箱</label>
            <input
              type="email"
              value={form.email} // 绑定邮箱状态
              onChange={(e) => setForm({ ...form, email: e.target.value })} // 更新邮箱
              className="input-anime"
              placeholder="your@email.com"
            />
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">密码</label>
            <input
              type="password"
              value={form.password} // 绑定密码状态
              onChange={(e) => setForm({ ...form, password: e.target.value })} // 更新密码
              className="input-anime"
              placeholder="至少8位"
            />
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">确认密码</label>
            <input
              type="password"
              value={form.confirm} // 绑定确认密码状态
              onChange={(e) => setForm({ ...form, confirm: e.target.value })} // 更新确认密码
              className="input-anime"
              placeholder="再次输入密码"
            />
          </div>

          {/* 提交按钮 */}
          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <UserPlus className="w-4 h-4" />
            {loading ? '注册中...' : '注册'}
          </button>
        </form>

        {/* 登录链接 */}
        <p className="text-center text-sm text-gray-500 mt-6">
          已有账号?
          <Link to="/login" className="text-sakura-500 hover:underline ml-1">去登录</Link>
        </p>
      </div>
    </div>
  )
}