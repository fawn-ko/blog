// ===========================================================================
// 管理后台布局 — 左侧 AdminSidebar(桌面端固定,移动端抽屉) + 顶部面包屑 + 内容区
// ===========================================================================
import { useState } from 'react'
import { Outlet, useLocation, Link } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import AdminSidebar from './AdminSidebar'

// ---------- 路由路径 → 面包屑名称映射 ----------
const BREADCRUMB_MAP: Record<string, string> = {
  '/admin': '仪表盘',
  '/admin/posts': '文章管理',
  '/admin/posts/new': '新建文章',
  '/admin/categories': '分类管理',
  '/admin/tags': '标签管理',
  '/admin/users': '用户管理',
  '/admin/login-logs': '登录日志',
  '/admin/audit-logs': '审计日志',
  '/admin/ai-config': 'AI 大模型配置',
  '/admin/settings': '站点设置',
  '/admin/database': '数据库管理',
  '/admin/nginx': 'Nginx 管理',
  '/admin/redis': 'Redis 管理',
  '/admin/plugins': '插件管理',
  '/admin/media': '媒体管理',
  '/admin/security': '安全检测',
  '/admin/snapshots': '快照管理',
  '/admin/cursor-mascot': '光标与看板娘',
  '/admin/system-logs': '系统日志',
  '/admin/change-password': '修改密码',
}

export default function AdminLayout() {
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const path = location.pathname
  let currentName = BREADCRUMB_MAP[path]
  if (!currentName) {
    if (/^\/admin\/posts\/\d+\/edit$/.test(path)) {
      currentName = '编辑文章'
    } else {
      currentName = '管理后台'
    }
  }

  return (
    <div className="min-h-screen flex bg-gray-50">
      {/* 移动端遮罩 */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* 左侧侧边栏 - 桌面端固定,移动端抽屉 */}
      <div
        className={`fixed z-50 md:z-40 transition-transform duration-300
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}
      >
        <AdminSidebar onNavigate={() => setSidebarOpen(false)} />
      </div>

      {/* 右侧主区域 */}
      <div className="flex-1 flex flex-col min-w-0 md:ml-60">
        {/* 顶部面包屑 */}
        <header className="h-14 md:h-16 bg-white border-b border-gray-100 flex items-center px-4 md:px-6 sticky top-0 z-30">
          {/* 移动端菜单按钮 */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="md:hidden mr-3 p-1.5 rounded-lg hover:bg-gray-100"
          >
            {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <nav className="flex items-center gap-2 text-sm overflow-hidden">
            <Link to="/admin" className="text-gray-400 hover:text-sakura-500 transition whitespace-nowrap">
              管理后台
            </Link>
            <span className="text-gray-300">/</span>
            <span className="text-gray-700 font-medium truncate">{currentName}</span>
          </nav>
        </header>

        {/* 内容区 */}
        <main className="flex-1 p-3 md:p-6 overflow-x-hidden animate-fade-in">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
