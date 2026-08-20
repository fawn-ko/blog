// ===========================================================================
// 文章增长趋势 — 近30天每日新增文章数(面积图)
// 数据源: AdminStats.posts_growth_30d
// ===========================================================================
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import { TrendingUp } from 'lucide-react'
import type { WidgetProps } from './WidgetRegistry'

export default function PostsGrowthChart({ data, isLoading }: WidgetProps) {
  // 近30天文章增长序列
  const series = data?.posts_growth_30d ?? []

  return (
    <div className="h-full flex flex-col">
      {/* ---------- 标题 ---------- */}
      <div className="flex items-center gap-2 mb-3">
        <TrendingUp className="w-4 h-4 text-sky-500" />
        <h3 className="font-semibold text-gray-700 text-sm">近30天文章增长</h3>
      </div>

      {/* ---------- 图表 ---------- */}
      <div className="flex-1 min-h-0">
        {isLoading ? (
          <div className="h-full flex items-center justify-center text-gray-300 text-sm">
            加载中...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
              <defs>
                {/* 渐变填充 */}
                <linearGradient id="postsGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: '#999' }}
                tickFormatter={(v: any) => String(v).slice(5)}
                interval={4}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#999' }}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8, border: 'none', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}
                labelFormatter={(v: any) => `日期: ${v}`}
                formatter={(v: any) => [`${v} 篇`, '新增文章']}
              />
              <Area
                type="monotone"
                dataKey="count"
                stroke="#38bdf8"
                strokeWidth={2}
                fill="url(#postsGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
