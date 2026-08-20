// ===========================================================================
// 示例插件: Hello Widget
// 演示如何开发一个挂载到仪表盘的插件
// 接收 props:
//   - config: 插件配置(由后端 /api/plugins/widgets/dashboard 返回,已合并默认值)
//   - data:   仪表盘聚合统计(AdminStats,可选,仅 dashboard 插槽可用)
//   - isLoading: 数据加载中标记
// ===========================================================================
import { useEffect, useState } from 'react'

// ---------- 插件配置类型 ----------
interface HelloWidgetConfig {
  name: string
  show_time: boolean
  greeting_style: 'casual' | 'formal' | 'anime'
}

// ---------- 仪表盘数据透传类型(可选使用) ----------
interface AdminStatsLike {
  summary?: {
    posts: number
    views: number
    comments: number
    users: number
  }
}

interface Props {
  config: HelloWidgetConfig
  data?: AdminStatsLike
  isLoading?: boolean
}

// ---------- 根据风格和时段生成问候语 ----------
function getGreeting(style: HelloWidgetConfig['greeting_style'], name: string, hour: number): string {
  // 时段判定
  const period =
    hour < 6 ? '凌晨' :
    hour < 12 ? '上午' :
    hour < 14 ? '中午' :
    hour < 18 ? '下午' :
    hour < 22 ? '晚上' : '深夜'

  if (style === 'formal') {
    return `${period}好,${name}。欢迎回到管理后台。`
  }
  if (style === 'anime') {
    // 二次元风格: 加点颜文字
    const emoji = hour < 12 ? '(≧▽≦)' : hour < 18 ? '(*^▽^*)' : '(๑•̀ㅂ•́)و✧'
    return `${period}好~${name}${emoji} 今天也要加油哦!`
  }
  // 轻松风格(默认)
  return `${period}好,${name}!`
}

export default function HelloWidget({ config, data, isLoading }: Props) {
  // 当前时间(每秒更新,仅当 show_time 开启时使用)
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    if (!config.show_time) return
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [config.show_time])

  const hour = now.getHours()
  const greeting = getGreeting(config.greeting_style, config.name, hour)

  return (
    <div className="h-full flex flex-col justify-center p-4 bg-gradient-to-br from-sakura-50 via-white to-sky-50 rounded-xl">
      {/* ---------- 问候语 ---------- */}
      <div className="flex items-center gap-2 mb-2">
        <span className="text-2xl">{hour < 12 ? '🌅' : hour < 18 ? '☀️' : '🌙'}</span>
        <h3 className="font-cute text-lg text-sakura-600">{greeting}</h3>
      </div>

      {/* ---------- 当前时间 ---------- */}
      {config.show_time && (
        <div className="text-2xl font-bold text-gray-700 font-mono">
          {now.toLocaleTimeString('zh-CN', { hour12: false })}
        </div>
      )}

      {/* ---------- 站点速览(使用透传的 data) ---------- */}
      {!isLoading && data?.summary && (
        <div className="mt-3 pt-3 border-t border-sakura-100 text-xs text-gray-500 flex gap-4">
          <span>📝 {data.summary.posts} 篇文章</span>
          <span>👁️ {data.summary.views} 次浏览</span>
          <span>💬 {data.summary.comments} 条评论</span>
        </div>
      )}

      {/* ---------- 插件标识 ---------- */}
      <div className="mt-2 text-xs text-gray-300">
        🧩 示例插件 hello-widget v1.0.0
      </div>
    </div>
  )
}
