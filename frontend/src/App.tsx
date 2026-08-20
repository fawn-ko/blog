// ===========================================================================
// 应用根组件 — 路由配置
// 页面: 首页、文章详情、登录、注册、管理后台
// 【性能优化】管理后台页面使用 React.lazy 按需加载,减少首屏包体
// ===========================================================================
import { Suspense, lazy, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from '@/store/auth'

// 布局组件
import Layout from '@/components/layout/Layout'
import AdminLayout from '@/components/admin/AdminLayout'

// 效果组件(全局)
import ParticleBackground from '@/components/effects/ParticleBackground'
import ClickEffect from '@/components/effects/ClickEffect'
import MikuCursor from '@/components/effects/MikuCursor'

// 首屏关键页面(直接导入,优先渲染)
import Home from '@/pages/Home'
import PostDetail from '@/pages/PostDetail'
import Login from '@/pages/Login'
import Register from '@/pages/Register'
import Profile from '@/pages/Profile'
import NotFound from '@/pages/NotFound'
import About from '@/pages/About'
import ChangePassword from '@/pages/ChangePassword'

// 管理后台页面(按需懒加载) - 仅访问 /admin/* 时才下载
const AdminDashboard = lazy(() => import('@/pages/admin/Dashboard'))
const PostEditor = lazy(() => import('@/pages/admin/PostEditor'))
const PostManager = lazy(() => import('@/pages/admin/PostManager'))
const UserManager = lazy(() => import('@/pages/admin/UserManager'))
const LoginLogs = lazy(() => import('@/pages/admin/LoginLogs'))
const AuditLogs = lazy(() => import('@/pages/admin/AuditLogs'))
const Settings = lazy(() => import('@/pages/admin/Settings'))
const CategoryManager = lazy(() => import('@/pages/admin/CategoryManager'))
const TagManager = lazy(() => import('@/pages/admin/TagManager'))
const Plugins = lazy(() => import('@/pages/admin/Plugins'))
const DatabaseManager = lazy(() => import('@/pages/admin/DatabaseManager'))
const NginxManager = lazy(() => import('@/pages/admin/NginxManager'))
const RedisManager = lazy(() => import('@/pages/admin/RedisManager'))
const MediaManager = lazy(() => import('@/pages/admin/MediaManager'))
const SystemLogs = lazy(() => import('@/pages/admin/SystemLogs'))
const SecurityManager = lazy(() => import('@/pages/admin/SecurityManager'))
const SnapshotManager = lazy(() => import('@/pages/admin/SnapshotManager'))
const CursorMascotManager = lazy(() => import('@/pages/admin/CursorMascotManager'))

// 路由守卫
import ProtectedRoute from '@/components/ProtectedRoute'

// 懒加载占位(避免白屏闪烁)
const AdminLoading = () => (
  <div style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '60vh',
    color: '#94a3b8',
    fontSize: 14,
  }}>
    加载中…
  </div>
)

function App() {
  const init = useAuthStore((s) => s.init)

  useEffect(() => {
    init()
  }, [init])

  return (
    <>
      <ParticleBackground />
      <MikuCursor />
      <ClickEffect />
      <Routes>
        {/* 公开路由(带主布局) */}
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/post/:slug" element={<PostDetail />} />
          <Route path="/category/:slug" element={<Home />} />
          <Route path="/tag/:slug" element={<Home />} />
          <Route path="/search" element={<Home />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        {/* 登录/注册(独立布局,无导航栏) */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/change-password" element={<ChangePassword />} />

        {/* 管理后台(需管理员权限,独立布局,所有子页面懒加载) */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute role="admin">
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Suspense fallback={<AdminLoading />}><AdminDashboard /></Suspense>} />
          <Route path="posts" element={<Suspense fallback={<AdminLoading />}><PostManager /></Suspense>} />
          <Route path="posts/new" element={<Suspense fallback={<AdminLoading />}><PostEditor /></Suspense>} />
          <Route path="posts/:id/edit" element={<Suspense fallback={<AdminLoading />}><PostEditor /></Suspense>} />
          <Route path="categories" element={<Suspense fallback={<AdminLoading />}><CategoryManager /></Suspense>} />
          <Route path="tags" element={<Suspense fallback={<AdminLoading />}><TagManager /></Suspense>} />
          <Route path="users" element={<Suspense fallback={<AdminLoading />}><UserManager /></Suspense>} />
          <Route path="login-logs" element={<Suspense fallback={<AdminLoading />}><LoginLogs /></Suspense>} />
          <Route path="audit-logs" element={<Suspense fallback={<AdminLoading />}><AuditLogs /></Suspense>} />
          <Route path="settings" element={<Suspense fallback={<AdminLoading />}><Settings /></Suspense>} />
          <Route path="plugins" element={<Suspense fallback={<AdminLoading />}><Plugins /></Suspense>} />
          <Route path="database" element={<Suspense fallback={<AdminLoading />}><DatabaseManager /></Suspense>} />
          <Route path="nginx" element={<Suspense fallback={<AdminLoading />}><NginxManager /></Suspense>} />
          <Route path="redis" element={<Suspense fallback={<AdminLoading />}><RedisManager /></Suspense>} />
          <Route path="media" element={<Suspense fallback={<AdminLoading />}><MediaManager /></Suspense>} />
          <Route path="security" element={<Suspense fallback={<AdminLoading />}><SecurityManager /></Suspense>} />
          <Route path="snapshots" element={<Suspense fallback={<AdminLoading />}><SnapshotManager /></Suspense>} />
          <Route path="cursor-mascot" element={<Suspense fallback={<AdminLoading />}><CursorMascotManager /></Suspense>} />
          <Route path="system-logs" element={<Suspense fallback={<AdminLoading />}><SystemLogs /></Suspense>} />
        </Route>
      </Routes>
    </>
  )
}

export default App