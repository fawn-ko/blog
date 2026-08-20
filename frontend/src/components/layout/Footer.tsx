// ===========================================================================
// 底部信息栏 — 版权 + 链接
// ===========================================================================
import { Heart } from 'lucide-react'                   // 图标组件(lucide 1.x 移除了品牌图标)

// GitHub 图标(lucide-react 1.x 移除了品牌图标,改用内联 SVG)
function GithubIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
    </svg>
  )
}

// 底部信息栏组件
export default function Footer() {
  const year = new Date().getFullYear()                         // 获取当前年份

  return (
    <footer className="mt-auto bg-[#0d1330]/70 backdrop-blur-sm border-t border-white/10 py-8">
      <div className="max-w-6xl mx-auto px-4 text-center space-y-2">
        {/* 装饰线 */}
        <div className="flex items-center justify-center gap-2 text-sakura-300">
          <span className="h-px w-12 bg-white/20" />
          <span className="text-sm">🌸</span>
          <span className="h-px w-12 bg-white/20" />
        </div>

        {/* 版权信息 */}
        <p className="text-slate-400 text-sm flex items-center justify-center gap-1">
          © {year} Anime Blog · Made with
          <Heart className="w-4 h-4 text-sakura-500 fill-sakura-500" />
          · MIT License
        </p>

        {/* 外部链接 */}
        <div className="flex items-center justify-center gap-4 text-slate-500">
          <a href="https://github.com" target="_blank" rel="noreferrer" className="hover:text-sakura-400 transition">
            <GithubIcon className="w-5 h-5" />
          </a>
        </div>
      </div>
    </footer>
  )
}