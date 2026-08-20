// ===========================================================================
// 主布局组件 — Header + 内容区 + Footer
// ===========================================================================
import { Outlet } from 'react-router-dom'                       // 嵌套路由输出
import Header from './Header'                                   // 顶部导航
import Footer from './Footer'                                   // 底部信息栏

// 前台主布局: 顶部导航 + 中间内容 + 底部
export default function Layout() {
  return (
    <div className="min-h-screen flex flex-col relative z-10">
      {/* 顶部导航栏 */}
      <Header />

      {/* 主内容区: 居中,最大宽度 6xl,带淡入动画 */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-8 animate-fade-in">
        <Outlet />
      </main>

      {/* 底部信息栏 */}
      <Footer />
    </div>
  )
}