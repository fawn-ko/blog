// ===========================================================================
// 关于页面 — 介绍项目、团队、技术栈
// ===========================================================================
import { Link } from 'react-router-dom' // 路由链接组件
import { Heart, Sparkles, Rocket, Code2, Coffee, Users } from 'lucide-react' // 图标组件

export default function About() {
  // 核心功能列表数据
  const features = [
    { icon: '📝', title: '文章管理', desc: 'Markdown 富文本编辑 · 分类标签 · 草稿发布' },
    { icon: '💬', title: '评论互动', desc: '多用户评论 · 点赞收藏 · 关注订阅' },
    { icon: '🔒', title: '权限管理', desc: '多角色权限 · 审计日志 · 登录安全' },
    { icon: '🔌', title: '插件系统', desc: '动态加载 · 仪表盘扩展 · 自定义功能' },
    { icon: '🤖', title: 'AI 智能', desc: '智能审计 · 日志分析 · 异常诊断' },
  ]

  // 技术栈列表数据
  const techStack = [
    { name: 'React 18', color: 'bg-sky-500' },
    { name: 'TypeScript', color: 'bg-blue-500' },
    { name: 'Tailwind CSS', color: 'bg-cyan-500' },
    { name: 'Vite', color: 'bg-purple-500' },
    { name: 'FastAPI', color: 'bg-green-500' },
    { name: 'SQLAlchemy', color: 'bg-orange-500' },
    { name: 'PostgreSQL', color: 'bg-indigo-500' },
    { name: 'Redis', color: 'bg-red-500' },
  ]

  return (
    <div className="space-y-10 max-w-4xl mx-auto">
      {/* Hero 区域 */}
      <div className="text-center py-8 animate-fade-in">
        <div className="text-6xl mb-4">🌸</div>
        <h1 className="text-3xl md:text-4xl font-cute text-sakura-500 mb-3">关于 Kawaii Blog</h1>
        <p className="text-slate-300 text-base max-w-2xl mx-auto">
          一个融合二次元文化与技术分享的现代化博客系统 · 可爱与实用并存
        </p>
      </div>

      {/* 项目介绍 */}
      <section className="card p-6 md:p-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-sakura-100 flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-sakura-500" />
          </div>
          <h2 className="text-xl font-bold text-gray-800">项目简介</h2>
        </div>
        <p className="text-gray-600 leading-relaxed mb-3">
          Kawaii Blog 是一个全栈博客系统,使用 <b>React + FastAPI</b> 构建,面向喜欢二次元文化和技术分享的用户群体。
        </p>
        <p className="text-gray-600 leading-relaxed mb-3">
          我们致力于打造一个既 <b>可爱温馨</b> 又 <b>功能完备</b> 的内容分享平台,集成了评论互动、审计日志、插件系统等丰富功能。
        </p>
        <p className="text-gray-600 leading-relaxed">
          无论你是想分享技术心得,还是记录生活感悟,亦或是浏览二次元美图,Kawaii Blog 都能满足你的需求 💕
        </p>
      </section>

      {/* 核心功能 */}
      <section>
        <h2 className="text-xl font-bold text-slate-100 mb-4 flex items-center gap-2">
          <Rocket className="w-5 h-5 text-sakura-400" />
          核心功能
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* 遍历渲染功能卡片列表 */}
          {features.map((f, i) => (
            <div key={i} className="card p-4 hover:shadow-glow transition">
              <div className="text-2xl mb-2">{f.icon}</div>
              <h3 className="font-bold text-gray-800 mb-1">{f.title}</h3>
              <p className="text-sm text-gray-500">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 技术栈 */}
      <section>
        <h2 className="text-xl font-bold text-slate-100 mb-4 flex items-center gap-2">
          <Code2 className="w-5 h-5 text-sakura-400" />
          技术栈
        </h2>
        <div className="card p-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {/* 遍历渲染技术栈列表 */}
            {techStack.map((t) => (
              <div
                key={t.name}
                className="p-3 rounded-lg bg-gray-50 text-center text-sm font-medium text-gray-700 flex items-center justify-center gap-2"
              >
                <span className={`w-2 h-2 rounded-full ${t.color}`} /> {/* 技术栈颜色标识 */}
                {t.name}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 团队/联系 */}
      <section>
        <h2 className="text-xl font-bold text-slate-100 mb-4 flex items-center gap-2">
          <Users className="w-5 h-5 text-sakura-400" />
          联系我们
        </h2>
        <div className="card p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-sakura-400 to-sky-400 flex items-center justify-center text-xl">
              💕
            </div>
            <div>
              <h3 className="font-bold text-gray-800">Kawaii Blog Team</h3>
              <p className="text-sm text-gray-500">用爱发电 · 用心创造</p>
            </div>
          </div>
          <div className="space-y-2 text-sm text-gray-600">
            <p className="flex items-center gap-2">
              <Heart className="w-4 h-4 text-sakura-500" />
              如果你喜欢这个项目,请给我们一个 Star ⭐
            </p>
            <p className="flex items-center gap-2">
              <Coffee className="w-4 h-4 text-sakura-500" />
              欢迎提交 Issue 和 PR,一起让它变得更好
            </p>
          </div>
          <div className="mt-5 flex gap-3">
            <Link to="/" className="btn-primary">返回首页</Link>
            <Link to="/login" className="btn-secondary">登录后台</Link>
          </div>
        </div>
      </section>

      {/* 底部 */}
      <div className="text-center py-6 text-slate-400 text-sm">
        <p>Made with 💖 by Kawaii Blog Team</p>
      </div>
    </div>
  )
}