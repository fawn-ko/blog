// ===========================================================================
// 修改密码页面 — 输入原密码验证 + 新密码 + 确认新密码
// 仅用于修改当前登录用户自己的密码(从 UserManager / Header 跳转过来)
// 成功后自动返回来源页面
// ===========================================================================
import { useState } from 'react' // useState 状态钩子
import { useNavigate, useSearchParams, Link } from 'react-router-dom' // 路由跳转 + 查询参数 + 链接
import { useMutation } from '@tanstack/react-query' // React Query Mutation 钩子
import { Lock, KeyRound, ArrowLeft, Eye, EyeOff, ShieldCheck } from 'lucide-react' // 图标组件
import toast from 'react-hot-toast' // Toast 提示
import { resetUserPassword } from '@/api/admin' // 管理员:重置用户密码 API
import { useAuthStore } from '@/store/auth' // 认证状态管理

export default function ChangePassword() {
  const navigate = useNavigate() // 路由跳转函数
  const [searchParams] = useSearchParams() // 获取 URL 查询参数
  const user = useAuthStore((s) => s.user) // 当前登录用户信息

  // 从 query 中读取来源路径与目标用户信息
  const from = searchParams.get('from') || '/admin/users' // 来源页面(密码修改后返回)
  const targetId = Number(searchParams.get('id') || user?.id || 0) // 目标用户ID(默认为当前用户)
  const targetName = searchParams.get('name') || user?.username || '' // 目标用户名(显示用)

  // 密码表单状态
  const [form, setForm] = useState({
    current_password: '', // 当前密码(用于验证身份)
    new_password: '', // 新密码
    confirm_password: '', // 确认新密码
  })
  // 密码可见性控制(控制三个密码框的显示/隐藏)
  const [showPwd, setShowPwd] = useState({
    current: false, new: false, confirm: false,
  })

  // ---------- 提交修改(使用 React Query Mutation) ----------
  const mutation = useMutation({
    mutationFn: () => {
      // 调用重置密码接口,始终传递 current_password 用于身份验证
      return resetUserPassword(
        targetId, // 目标用户ID
        form.new_password, // 新密码
        form.current_password, // 当前密码(验证身份)
      )
    },
    onSuccess: () => {
      toast.success('密码修改成功,即将返回...')
      setTimeout(() => navigate(from), 1000) // 延迟1秒后跳转回来源页面
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail // 从错误响应中提取详细信息
      // 拦截器已统一弹 toast,此处仅在未覆盖时补充提示
      if (!detail) {
        toast.error('密码修改失败,请检查网络或联系管理员')
      }
    },
  })

  // ---------- 表单校验 ----------
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault() // 阻止表单默认提交
    // 校验当前密码
    if (!form.current_password) {
      toast.error('请输入当前密码')
      return
    }
    // 校验新密码长度
    if (form.new_password.length < 8) {
      toast.error('新密码长度至少 8 位')
      return
    }
    // 校验新旧密码不同
    if (form.current_password === form.new_password) {
      toast.error('新密码不能与原密码相同')
      return
    }
    // 校验两次新密码一致
    if (form.new_password !== form.confirm_password) {
      toast.error('两次输入的新密码不一致')
      return
    }
    mutation.mutate() // 所有校验通过,触发提交
  }

  // ---------- 未获取到用户 ID 时提示 ----------
  if (!targetId) {
    return (
      <div className="max-w-md mx-auto">
        <div className="card p-8 text-center">
          <div className="text-4xl mb-3">😕</div>
          <p className="text-gray-500 mb-4">无法获取用户信息,请重新登录后重试</p>
          <Link to="/login" className="btn-primary">去登录</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto">
      {/* 返回按钮 */}
      <Link
        to={from}
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-sakura-500 transition mb-4"
      >
        <ArrowLeft className="w-4 h-4" /> 返回
      </Link>

      <div className="card p-6 md:p-8">
        {/* 标题区 */}
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-full bg-sakura-100 flex items-center justify-center mx-auto mb-3">
            <KeyRound className="w-7 h-7 text-sakura-500" />
          </div>
          <h1 className="text-xl font-bold text-gray-800">修改密码</h1>
          <p className="text-sm text-gray-500 mt-1">
            目标用户: <span className="font-medium text-gray-700">{targetName || '当前账号'}</span>
          </p>
        </div>

        {/* 安全提示 */}
        <div className="mb-5 p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-700">
            为保障账号安全,修改密码需要先验证<b>当前密码</b>。
            新密码将立即生效,其他设备的登录状态可能失效。
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 当前密码输入框 */}
          <div>
            <label className="text-xs text-gray-500 flex items-center gap-1 mb-1.5">
              <Lock className="w-3 h-3" /> 当前密码
            </label>
            <div className="relative">
              <input
                type={showPwd.current ? 'text' : 'password'} // 控制密码可见性
                value={form.current_password} // 绑定当前密码
                onChange={(e) => setForm({ ...form, current_password: e.target.value })}
                placeholder="请输入当前密码"
                className="w-full px-3 py-2.5 pr-10 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
                autoFocus
                autoComplete="current-password"
              />
              {/* 密码可见性切换按钮 */}
              <button
                type="button"
                onClick={() => setShowPwd({ ...showPwd, current: !showPwd.current })}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPwd.current ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* 新密码输入框 */}
          <div>
            <label className="text-xs text-gray-500 flex items-center gap-1 mb-1.5">
              <KeyRound className="w-3 h-3" /> 新密码
            </label>
            <div className="relative">
              <input
                type={showPwd.new ? 'text' : 'password'} // 控制密码可见性
                value={form.new_password} // 绑定新密码
                onChange={(e) => setForm({ ...form, new_password: e.target.value })}
                placeholder="至少 8 位字符"
                className="w-full px-3 py-2.5 pr-10 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
                autoComplete="new-password"
              />
              {/* 密码可见性切换按钮 */}
              <button
                type="button"
                onClick={() => setShowPwd({ ...showPwd, new: !showPwd.new })}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPwd.new ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {/* 密码强度指示器(条件渲染:有输入时显示) */}
            {form.new_password && (
              <div className="mt-1.5">
                <PasswordStrength password={form.new_password} />
              </div>
            )}
          </div>

          {/* 确认新密码输入框 */}
          <div>
            <label className="text-xs text-gray-500 flex items-center gap-1 mb-1.5">
              <ShieldCheck className="w-3 h-3" /> 确认新密码
            </label>
            <div className="relative">
              <input
                type={showPwd.confirm ? 'text' : 'password'} // 控制密码可见性
                value={form.confirm_password} // 绑定确认密码
                onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                placeholder="再次输入新密码"
                className={`w-full px-3 py-2.5 pr-10 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 ${
                  form.confirm_password && form.confirm_password !== form.new_password
                    ? 'ring-2 ring-red-200 focus:ring-red-300' // 两次不一致时红色提示
                    : 'focus:ring-sakura-200'
                }`}
                autoComplete="new-password"
              />
              {/* 密码可见性切换按钮 */}
              <button
                type="button"
                onClick={() => setShowPwd({ ...showPwd, confirm: !showPwd.confirm })}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPwd.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {/* 不一致错误提示(条件渲染) */}
            {form.confirm_password && form.confirm_password !== form.new_password && (
              <p className="text-xs text-red-500 mt-1">两次输入的密码不一致</p>
            )}
          </div>

          {/* 按钮组:提交 + 取消 */}
          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={mutation.isPending} // 提交中禁用
              className="btn-primary flex-1 disabled:opacity-40"
            >
              {mutation.isPending ? '提交中...' : '确认修改'}
            </button>
            <Link to={from} className="btn-outline">
              取消
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}

// ---------- 密码强度检查组件 ----------
function PasswordStrength({ password }: { password: string }) {
  // 密码强度检测规则
  const checks = [
    { label: '至少 8 位', ok: password.length >= 8 },
    { label: '包含字母', ok: /[a-zA-Z]/.test(password) },
    { label: '包含数字', ok: /\d/.test(password) },
    { label: '包含特殊字符', ok: /[^a-zA-Z0-9]/.test(password) },
  ]
  // 计算通过的规则数作为得分
  const score = checks.filter((c) => c.ok).length
  // 根据得分判定强度等级
  const level = score <= 1 ? '弱' : score === 2 ? '中' : score === 3 ? '强' : '极强'
  // 对应强度等级的颜色
  const color = score <= 1 ? 'bg-red-500' : score === 2 ? 'bg-amber-500' : score === 3 ? 'bg-sky-500' : 'bg-green-500'

  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          {/* 强度进度条,宽度根据得分动态变化 */}
          <div className={`h-full ${color} transition-all duration-300`} style={{ width: `${(score / 4) * 100}%` }} />
        </div>
        <span className="text-xs text-gray-500">{level}</span>
      </div>
      {/* 规则检查列表 */}
      <div className="flex flex-wrap gap-2">
        {checks.map((c, i) => (
          <span
            key={i}
            className={`text-[10px] px-1.5 py-0.5 rounded ${c.ok ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-400'}`}
          >
            {c.ok ? '✓' : '○'} {c.label}
          </span>
        ))}
      </div>
    </div>
  )
}