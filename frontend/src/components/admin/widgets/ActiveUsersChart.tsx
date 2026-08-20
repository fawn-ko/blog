// ===========================================================================
// 活跃用户曲线 — 近30天每日成功登录去重用户数(折线图)
// 数据源: AdminStats.active_users_30d
// ===========================================================================
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import { Users } from 'lucide-react'
import type { WidgetProps } from './WidgetRegistry'
import { formatNumber } from '@/lib/utils'

export default function ActiveUsersChart({ data, isLoading }: WidgetProps) {
  // 近30天活跃用户序列
  const series = data?.active_users_30d ?? []

  return (
    <div className="h-full flex flex-col">
      {/* ---------- 标题 ---------- */}
      <div className="flex items-center gap-2 mb-3">
        <Users className="w-4 h-4 text-sakura-500" />
        <h3 className="font-semibold text-gray-700 text-sm">近30天活跃用户</h3>
      </div>

      {/* ---------- 图表 ---------- */}
      <div className="flex-1 min-h-0">
        {isLoading ? (
          <div className="h-full flex items-center justify-center text-gray-300 text-sm">
            加载中...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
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
                tickFormatter={(v: any) => formatNumber(Number(v))}
              />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8, border: 'none', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}
                labelFormatter={(v: any) => `日期: ${v}`}
                formatter={(v: any) => [`${v} 人`, '活跃用户']}
              />
              <Line
                type="monotone"
                dataKey="count"
                stroke="#ec4899"
                strokeWidth={2}
                dot={{ r: 2, fill: '#ec4899' }}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
