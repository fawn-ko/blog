// ===========================================================================
// 管理后台仪表盘 — 汇总卡片 + 可拖拽可视化组件网格
// 数据源: GET /api/admin/stats(60秒自动刷新 + 60秒后端缓存)
// 组件: 活跃用户曲线/文章增长趋势/点赞榜/评论登录趋势 + 插件提供的 widget
// ===========================================================================
import { useEffect, useState, useRef } from 'react' // useEffect/useState/useRef 钩子
import { useQuery } from '@tanstack/react-query' // React Query 查询钩子
import { Link } from 'react-router-dom' // 路由链接组件
import { FileText, Eye, MessageCircle, Users, PenTool } from 'lucide-react' // 图标组件
import { getAdminStats, type AdminStats } from '@/api/admin' // 管理后台统计 API
import { getSlotWidgets, type PluginWidget } from '@/api/plugins' // 插件插槽 API
import { formatNumber } from '@/lib/utils' // 数字格式化工具
import DashboardGrid from '@/components/admin/DashboardGrid' // 可拖拽网格组件
import { registerWidget, syncPluginWidgets } from '@/components/admin/widgets/WidgetRegistry' // Widget 注册表
import { makePluginDashboardWidget } from '@/plugins/PluginLoader' // 插件加载器
import ActiveUsersChart from '@/components/admin/widgets/ActiveUsersChart' // 活跃用户图表
import PostsGrowthChart from '@/components/admin/widgets/PostsGrowthChart' // 文章增长图表
import TopLikedPosts from '@/components/admin/widgets/TopLikedPosts' // 点赞榜图表
import TrendsChart from '@/components/admin/widgets/TrendsChart' // 趋势图表

// ---------- 注册4个内置组件(模块级,只注册一次) ----------
// 内置 widget 来源标记为 builtin,不会被 syncPluginWidgets 清理
registerWidget({
  id: 'active-users', // 组件唯一 ID
  title: '活跃用户曲线', // 组件标题
  component: ActiveUsersChart, // React 组件引用
  defaultLayout: { i: 'active-users', x: 0, y: 0, w: 6, h: 4 }, // 默认网格布局位置
  category: 'user', // 分类
  source: 'builtin', // 来源标记:内置
})
registerWidget({
  id: 'posts-growth',
  title: '文章增长趋势',
  component: PostsGrowthChart,
  defaultLayout: { i: 'posts-growth', x: 6, y: 0, w: 6, h: 4 },
  category: 'content',
  source: 'builtin',
})
registerWidget({
  id: 'top-liked',
  title: '点赞榜',
  component: TopLikedPosts,
  defaultLayout: { i: 'top-liked', x: 0, y: 4, w: 6, h: 5 },
  category: 'content',
  source: 'builtin',
})
registerWidget({
  id: 'trends',
  title: '评论与登录趋势',
  component: TrendsChart,
  defaultLayout: { i: 'trends', x: 6, y: 4, w: 6, h: 5 },
  category: 'overview',
  source: 'builtin',
})

export default function AdminDashboard() {
  // ---------- 查询仪表盘统计(60秒自动刷新) ----------
  const { data, isLoading } = useQuery<AdminStats>({
    queryKey: ['admin-stats'], // 查询缓存键
    queryFn: getAdminStats, // 获取管理后台统计数据
    refetchInterval: 60000, // 每60秒自动刷新
  })

  // ---------- 查询插件提供的 dashboard 插槽 widget ----------
  const { data: pluginWidgets = [] } = useQuery<PluginWidget[]>({
    queryKey: ['plugin-widgets', 'dashboard'], // 插件 widget 缓存键
    queryFn: () => getSlotWidgets('dashboard'), // 获取 dashboard 插槽的插件 widget
    refetchInterval: 60000, // 每60秒自动刷新
  })

  // ---------- 注册表版本号(触发 DashboardGrid 重新读取) ----------
  const [registryVersion, setRegistryVersion] = useState(0) // 版本号状态,每次同步后递增

  // ---------- 同步插件 widget 到注册表(仅在长度变化时更新版本号) ----------
  const prevPluginCountRef = useRef(0) // 上一次的插件数量
  useEffect(() => {
    const currentCount = pluginWidgets.length
    // 只有当插件数量变化时才同步并更新版本号(避免无限循环)
    if (currentCount !== prevPluginCountRef.current) {
      prevPluginCountRef.current = currentCount
      if (currentCount === 0) {
        syncPluginWidgets([], () => null)
      } else {
        const factory = (name: string) => {
          const w = pluginWidgets.find((p) => p.name === name)
          return w ? makePluginDashboardWidget(w) : null
        }
        syncPluginWidgets(pluginWidgets, factory)
      }
      setRegistryVersion((v) => v + 1) // 递增版本号触发网格重新渲染
    }
  }, [pluginWidgets])

  // ---------- 汇总卡片配置 ----------
  const cards = [
    { label: '文章总数', value: data?.summary.posts ?? '-', icon: FileText, color: 'from-sakura-400 to-sakura-500' },
    { label: '总浏览量', value: data?.summary.views ?? '-', icon: Eye, color: 'from-sky-400 to-sky-500' },
    { label: '评论总数', value: data?.summary.comments ?? '-', icon: MessageCircle, color: 'from-purple-400 to-purple-500' },
    { label: '用户总数', value: data?.summary.users ?? '-', icon: Users, color: 'from-pink-400 to-pink-500' },
  ]

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">📊 仪表盘</h1>
          <p className="text-sm text-gray-400 mt-1">站点运营数据概览 · 每60秒自动刷新</p>
        </div>
        <Link to="/admin/posts/new" className="btn-primary flex items-center gap-2">
          <PenTool className="w-4 h-4" /> 写文章
        </Link>
      </div>

      {/* ---------- 汇总卡片(列表渲染) ---------- */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* 遍历渲染4个统计卡片 */}
        {cards.map((card, i) => (
          <div key={i} className="card p-5">
            <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${card.color}
                            flex items-center justify-center text-white mb-3`}>
              <card.icon className="w-5 h-5" />
            </div>
            <div className="text-2xl font-bold text-gray-800">
              {typeof card.value === 'number' ? formatNumber(card.value) : card.value}
            </div>
            <div className="text-sm text-gray-400">{card.label}</div>
          </div>
        ))}
      </div>

      {/* ---------- 可拖拽可视化组件网格 ---------- */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-bold text-gray-800">数据可视化</h3>
          <span className="text-xs text-gray-400">
            拖拽标题区调整布局 · 右下角拖拽调整大小
            {pluginWidgets.length > 0 && (
              <span className="ml-2 text-sakura-500">· 含 {pluginWidgets.length} 个插件组件</span>
            )}
          </span>
        </div>
        {/* 可拖拽网格组件(传入统计数据、加载状态、注册表版本号) */}
        <DashboardGrid data={data} isLoading={isLoading} registryVersion={registryVersion} />
      </div>
    </div>
  )
}