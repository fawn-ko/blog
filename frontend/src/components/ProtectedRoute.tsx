// ===========================================================================
// 路由守卫 — 鉴权与角色控制
// ===========================================================================
import { Navigate, Outlet } from 'react-router-dom'             // 路由导航组件
import { useAuthStore } from '@/store/auth'                     // 认证状态管理

// ---------- Props ----------
interface Props {
  role?: string                                                 // 需要的角色(如 'admin')
  children?: React.ReactNode                                    // 子组件(可选)
}

// 受保护的路由组件: 检查登录状态和角色
export default function ProtectedRoute({ role, children }: Props) {
  const { isAuthenticated, user, isLoading } = useAuthStore()    // 从 store 获取认证状态

  // 加载中: 显示樱花动画等待
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-bounce-soft text-sakura-500 text-4xl">🌸</div>
      </div>
    )
  }

  // 未登录: 跳转登录页(替换当前历史记录)
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // 需要特定角色但用户无权限: 跳转首页
  if (role && user?.role !== role) {
    return <Navigate to="/" replace />
  }

  // 鉴权通过: 渲染子组件或 Outlet(嵌套路由)
  return <>{children || <Outlet />}</>
}