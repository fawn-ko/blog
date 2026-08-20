// ===========================================================================
// 点赞榜 Top10 — 热门文章横向条形图(点击跳转文章详情)
// 数据源: AdminStats.top_liked_posts
// ===========================================================================
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import { useNavigate } from 'react-router-dom'
import { Award } from 'lucide-react'
import type { WidgetProps } from './WidgetRegistry'

// ---------- 条形颜色(前3名突出) ----------
const BAR_COLORS = ['#f59e0b', '#ec4899', '#a855f7', '#94a3b8', '#94a3b8']

export default function TopLikedPosts({ data, isLoading }: WidgetProps) {
  const navigate = useNavigate()
  // 点赞榜数据(截断标题避免Y轴溢出)
  const posts = (data?.top_liked_posts ?? []).map((p) => ({
    ...p,
    shortTitle: p.title.length > 10 ? p.title.slice(0, 10) + '…' : p.title,
  }))

  // 点击条形跳转文章详情
  const handleClick = (slug: string) => {
    navigate(`/post/${slug}`)
  }

  return (
    <div className="h-full flex flex-col">
      {/* ---------- 标题 ---------- */}
      <div className="flex items-center gap-2 mb-3">
        <Award className="w-4 h-4 text-amber-500" />
        <h3 className="font-semibold text-gray-700 text-sm">点赞榜 Top 10</h3>
      </div>

      {/* ---------- 图表 ---------- */}
      <div className="flex-1 min-h-0">
        {isLoading ? (
          <div className="h-full flex items-center justify-center text-gray-300 text-sm">
            加载中...
          </div>
        ) : posts.length === 0 ? (
          <div className="h-full flex items-center justify-center text-gray-300 text-sm">
            暂无文章数据
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={posts}
              layout="vertical"
              margin={{ top: 0, right: 10, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
              <XAxis
                type="number"
                tick={{ fontSize: 11, fill: '#999' }}
                allowDecimals={false}
              />
              <YAxis
                type="category"
                dataKey="shortTitle"
                tick={{ fontSize: 11, fill: '#666' }}
                width={80}
              />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8, border: 'none', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}
                formatter={(v: any, _name: any, props: any) => [
                  `${v} 赞 · ${props?.payload?.views ?? 0} 浏览`,
                  props?.payload?.title ?? '文章',
                ]}
                cursor={{ fill: 'rgba(0,0,0,0.03)' }}
              />
              <Bar
                dataKey="likes"
                radius={[0, 4, 4, 0]}
                onClick={(data: any) => {
                  if (data?.slug) handleClick(data.slug)
                }}
                cursor="pointer"
              >
                {posts.map((_, index) => (
                  <Cell key={index} fill={BAR_COLORS[index] ?? '#94a3b8'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
