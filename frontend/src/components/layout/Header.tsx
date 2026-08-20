// ===========================================================================
// 顶部导航栏 — Logo + 导航链接 + 用户菜单
// ===========================================================================
import { useState } from 'react'                                // 状态 hook
import { Link, useNavigate, useLocation } from 'react-router-dom' // 路由 hooks
import { Search, User, LogOut, PenTool, LayoutDashboard, Menu, X, KeyRound } from 'lucide-react' // 图标
import { useAuthStore } from '@/store/auth'                     // 认证状态管理
import { cn } from '@/lib/utils'                                  // 工具函数

// 顶部导航组件
export default function Header() {
  const navigate = useNavigate()                                // 路由跳转
  const location = useLocation()                                // 当前路由位置
  const { user, isAuthenticated, logout } = useAuthStore()     // 从 store 解构认证信息
  const [menuOpen, setMenuOpen] = useState(false)               // 移动端菜单开关
  const [userMenu, setUserMenu] = useState(false)               // 用户下拉菜单开关

  // 处理登出: 调用 API 后跳转首页
  const handleLogout = async () => {
    await logout()
    navigate('/')
  }

  // 处理搜索: 提交表单后跳转到搜索页
  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const keyword = new FormData(e.currentTarget).get('keyword') as string
    if (keyword.trim()) {
      navigate(`/search?keyword=${encodeURIComponent(keyword)}`)
    }
  }

  return (
    <header className="sticky top-0 z-50 bg-[#0d1330]/70 backdrop-blur-md border-b border-white/10 shadow-soft">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
        {/* ---------- Logo ---------- */}
        <Link to="/" className="flex items-center gap-2 text-2xl font-cute text-sakura-400">
          <span className="animate-bounce-soft">🌸</span>
          <span>Anime Blog</span>
        </Link>

        {/* ---------- 桌面端导航(md 以上显示) ---------- */}
        <nav className="hidden md:flex items-center gap-6">
          <Link to="/" className="text-slate-300 hover:text-sakura-400 transition">首页</Link>
          <Link to="/category/all" className="text-slate-300 hover:text-sakura-400 transition">分类</Link>
          <Link to="/about" className="text-slate-300 hover:text-sakura-400 transition">关于</Link>

          {/* 搜索框 */}
          <form onSubmit={handleSearch} className="relative">
            <input
              name="keyword"
              type="text"
              placeholder="搜索文章..."
              className="w-40 px-4 py-1.5 pr-8 bg-white/10 text-slate-200 placeholder-slate-400 rounded-full text-sm
                         focus:w-56 focus:bg-white/15 focus:ring-2 focus:ring-sakura-400/40
                         outline-none transition-all"
            />
            <Search className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-sakura-400" />
          </form>

          {/* 用户菜单(已登录) */}
          {isAuthenticated ? (
            <div className="relative" onMouseEnter={() => setUserMenu(true)} onMouseLeave={() => setUserMenu(false)}>
              <button className="flex items-center gap-2 px-3 py-1.5 rounded-full hover:bg-white/10 transition">
                {user?.avatar ? (
                  <img src={user.avatar} alt="avatar" className="w-8 h-8 rounded-full" />
                ) : (
                  // 无头像时显示昵称首字母
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-sakura-400 to-sakura-500
                                  flex items-center justify-center text-white text-sm">
                    {user?.nickname?.[0] || user?.username[0]}
                  </div>
                )}
              </button>

              {/* 下拉菜单(悬停显示) */}
              {userMenu && (
                <div className="absolute right-0 top-full mt-1 w-48 card py-2 animate-fade-in">
                  <Link to="/profile" className="flex items-center gap-2 px-4 py-2 hover:bg-sakura-50">
                    <User className="w-4 h-4" /> 个人中心
                  </Link>
                  {user?.role === 'admin' && (
                    <>
                      <Link
                        to={`/admin/change-password?id=${user?.id}&name=${encodeURIComponent(user?.username || '')}&from=${encodeURIComponent(location.pathname)}`}
                        className="flex items-center gap-2 px-4 py-2 hover:bg-sakura-50"
                      >
                        <KeyRound className="w-4 h-4" /> 修改密码
                      </Link>
                      <Link to="/admin" className="flex items-center gap-2 px-4 py-2 hover:bg-sakura-50">
                        <LayoutDashboard className="w-4 h-4" /> 管理后台
                      </Link>
                      <Link to="/admin/posts/new" className="flex items-center gap-2 px-4 py-2 hover:bg-sakura-50">
                        <PenTool className="w-4 h-4" /> 写文章
                      </Link>
                    </>
                  )}
                  <hr className="my-1 border-sakura-100" />
                  <button onClick={handleLogout} className="flex items-center gap-2 px-4 py-2 hover:bg-sakura-50 text-red-500 w-full">
                    <LogOut className="w-4 h-4" /> 退出
                  </button>
                </div>
              )}
            </div>
          ) : (
            // 未登录: 显示登录/注册按钮
            <div className="flex items-center gap-3">
              <Link to="/login" className="text-sakura-500 hover:text-sakura-600 transition">登录</Link>
              <Link to="/register" className="btn-primary !py-1.5 !px-4 text-sm">注册</Link>
            </div>
          )}
        </nav>

        {/* ---------- 移动端菜单按钮 ---------- */}
        <button className="md:hidden text-slate-200" onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X /> : <Menu />}
        </button>
      </div>

      {/* ---------- 移动端展开菜单 ---------- */}
      {menuOpen && (
        <nav className="md:hidden bg-[#0d1330]/95 border-t border-white/10 px-4 py-3 space-y-2">
          <Link to="/" onClick={() => setMenuOpen(false)} className="block py-2 text-slate-300">首页</Link>
          <Link to="/about" onClick={() => setMenuOpen(false)} className="block py-2 text-slate-300">关于</Link>
          {isAuthenticated ? (
            <>
              <Link to="/profile" onClick={() => setMenuOpen(false)} className="block py-2 text-slate-300">个人中心</Link>
              {user?.role === 'admin' && (
                <Link to="/admin" onClick={() => setMenuOpen(false)} className="block py-2 text-slate-300">管理后台</Link>
              )}
              <button onClick={handleLogout} className="block py-2 text-red-400">退出</button>
            </>
          ) : (
            <div className="flex gap-4 py-2">
              <Link to="/login" onClick={() => setMenuOpen(false)} className="text-sakura-400">登录</Link>
              <Link to="/register" onClick={() => setMenuOpen(false)} className="text-sakura-400">注册</Link>
            </div>
          )}
        </nav>
      )}
    </header>
  )
}