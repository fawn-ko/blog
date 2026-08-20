// ===========================================================================
// 登录页 — 用户名/邮箱 + 密码
// ===========================================================================
import { useState } from 'react' // useState 状态钩子
import { useNavigate, Link } from 'react-router-dom' // 路由跳转与链接组件
import { LogIn } from 'lucide-react' // 登录图标
import toast from 'react-hot-toast' // Toast 提示
import { login } from '@/api/auth' // 登录 API
import { useAuthStore } from '@/store/auth' // 认证状态管理
import { getMe } from '@/api/auth' // 获取当前用户信息 API

export default function Login() {
  const navigate = useNavigate() // 路由跳转函数
  const setUser = useAuthStore((s) => s.setUser) // 从认证 store 获取设置用户信息的方法
  const [form, setForm] = useState({ username: '', password: '' }) // 登录表单状态:用户名/邮箱 + 密码
  const [loading, setLoading] = useState(false) // 加载状态,控制按钮禁用

  // 表单提交处理:验证后调用登录接口
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault() // 阻止表单默认提交行为
    // 前端校验:用户名和密码不能为空
    if (!form.username || !form.password) {
      toast.error('请填写完整')
      return
    }
    setLoading(true) // 设置加载中状态
    try {
      await login(form)             // 登录获取令牌(自动存储)
      const user = await getMe()    // 获取当前用户详细信息
      setUser(user) // 将用户信息存入全局状态
      toast.success('登录成功!')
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
        {/* 标题区 */}
        <div className="text-center mb-8">
          <div className="text-5xl mb-3 animate-bounce-soft">🌸</div>
          <h1 className="text-2xl font-cute text-sakura-500">欢迎回来</h1>
          <p className="text-gray-400 text-sm mt-1">登录你的 Anime Blog 账号</p>
        </div>

        {/* 登录表单 */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-gray-600 mb-1">用户名 / 邮箱</label>
            <input
              type="text"
              value={form.username} // 绑定用户名状态
              onChange={(e) => setForm({ ...form, username: e.target.value })} // 更新用户名
              className="input-anime"
              placeholder="输入用户名或邮箱"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">密码</label>
            <input
              type="password"
              value={form.password} // 绑定密码状态
              onChange={(e) => setForm({ ...form, password: e.target.value })} // 更新密码
              className="input-anime"
              placeholder="输入密码"
            />
          </div>

          {/* 提交按钮(加载中禁用) */}
          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" />
            {loading ? '登录中...' : '登录'}
          </button>
        </form>

        {/* 注册链接 */}
        <p className="text-center text-sm text-gray-500 mt-6">
          还没有账号?
          <Link to="/register" className="text-sakura-500 hover:underline ml-1">立即注册</Link>
        </p>

        {/* 返回首页 */}
        <Link to="/" className="block text-center text-sm text-gray-400 hover:text-sakura-500 mt-3">
          ← 返回首页
        </Link>
      </div>
    </div>
  )
}