// ===========================================================================
// 管理后台侧边栏 — 分组导航
// 概览/内容/用户/运维/系统
// ===========================================================================
import { NavLink, Link } from 'react-router-dom'
import {
  LayoutDashboard, FileText, FolderTree, Tag, Users,
  LogIn, ScrollText, Settings as SettingsIcon, Puzzle,
  Database, Globe, Server, FileSearch,
  Image, Shield, HardDrive, MousePointer,
} from 'lucide-react'

// ---------- 导航项类型 ----------
interface NavItem {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}

// ---------- 分组定义 ----------
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: '概览',
    items: [
      { to: '/admin', label: '仪表盘', icon: LayoutDashboard },
    ],
  },
  {
    title: '内容',
    items: [
      { to: '/admin/posts', label: '文章管理', icon: FileText },
      { to: '/admin/categories', label: '分类管理', icon: FolderTree },
      { to: '/admin/tags', label: '标签管理', icon: Tag },
      { to: '/admin/media', label: '媒体管理', icon: Image },
    ],
  },
  {
    title: '用户',
    items: [
      { to: '/admin/users', label: '用户管理', icon: Users },
      { to: '/admin/login-logs', label: '登录日志', icon: LogIn },
      { to: '/admin/audit-logs', label: '审计日志', icon: ScrollText },
    ],
  },
  {
    title: '运维',
    items: [
      { to: '/admin/database', label: '数据库', icon: Database },
      { to: '/admin/nginx', label: 'Nginx', icon: Globe },
      { to: '/admin/redis', label: 'Redis', icon: Server },
      { to: '/admin/system-logs', label: '系统日志', icon: FileSearch },
      { to: '/admin/security', label: '安全检测', icon: Shield },
      { to: '/admin/snapshots', label: '快照管理', icon: HardDrive },
    ],
  },
  {
    title: '系统',
    items: [
      { to: '/admin/settings', label: '站点设置', icon: SettingsIcon },
      { to: '/admin/cursor-mascot', label: '光标与看板娘', icon: MousePointer },
      { to: '/admin/plugins', label: '插件管理', icon: Puzzle },
    ],
  },
]

export default function AdminSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const handleClick = () => {
    onNavigate?.()
  }

  return (
    <aside className="w-56 md:w-60 bg-white border-r border-gray-100 flex flex-col h-screen z-40">
      {/* ---------- Logo ---------- */}
      <div className="h-16 flex items-center px-6 border-b border-gray-100">
        <Link to="/admin" className="flex items-center gap-2 text-xl font-cute text-sakura-500">
          <span>🌸</span>
          <span>Admin</span>
        </Link>
      </div>

      {/* ---------- 导航分组 ---------- */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {/* 分组标题 */}
            <div className="px-3 mb-2 text-xs font-semibold text-gray-400 uppercase tracking-wider">
              {group.title}
            </div>
            {/* 分组项 */}
            <div className="space-y-1">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/admin'}
                  onClick={handleClick}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition ${
                      isActive
                        ? 'bg-sakura-50 text-sakura-600 font-medium'
                        : 'text-gray-600 hover:bg-gray-50 hover:text-sakura-500'
                    }`
                  }
                >
                  <item.icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* ---------- 底部:回前台 ---------- */}
      <div className="p-3 border-t border-gray-100">
        <a
          href="/"
          className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-gray-600 hover:bg-gray-50 hover:text-sakura-500 transition"
        >
          <span className="text-base">🏠</span>
          <span>返回前台</span>
        </a>
      </div>
    </aside>
  )
}