// ===========================================================================
// 404 页面 — 找不到页面
// ===========================================================================
import { Link } from 'react-router-dom' // 路由链接组件

export default function NotFound() {
  return (
    <div className="text-center py-20 animate-fade-in">
      {/* 404 樱花飘散动效 */}
      <div className="text-8xl mb-6 animate-bounce-soft">🌸</div>
      <h1 className="text-6xl font-cute text-sakura-400 mb-4">404</h1>
      <p className="text-slate-300 mb-8">这个页面像樱花一样飘散了...</p>
      <Link to="/" className="btn-primary">回到首页</Link>
    </div>
  )
}