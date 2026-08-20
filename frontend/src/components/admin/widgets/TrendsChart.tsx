// ===========================================================================
// 评论与登录趋势 — 近30天双折线图
// 数据源: AdminStats.trends_30d (comments + logins)
// ===========================================================================
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { Activity } from 'lucide-react'
import type { WidgetProps } from './WidgetRegistry'

export default function TrendsChart({ data, isLoading }: WidgetProps) {
  // 合并评论与登录两条序列为单份数据(按日期对齐)
  const comments = data?.trends_30d?.comments ?? []
  const logins = data?.trends_30d?.logins ?? []
  // 以日期为键合并(两者日期序列长度一致,均为30天)
  const merged = comments.map((c, i) => ({
    date: c.date,
    comments: c.count,
    logins: logins[i]?.count ?? 0,
  }))

  return (
    <div className="h-full flex flex-col">
      {/* ---------- 标题 ---------- */}
      <div className="flex items-center gap-2 mb-3">
        <Activity className="w-4 h-4 text-purple-500" />
        <h3 className="font-semibold text-gray-700 text-sm">评论与登录趋势</h3>
      </div>

      {/* ---------- 图表 ---------- */}
      <div className="flex-1 min-h-0">
        {isLoading ? (
          <div className="h-full flex items-center justify-center text-gray-300 text-sm">
            加载中...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={merged} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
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
              />
              <Legend
                wrapperStyle={{ fontSize: 12 }}
                iconType="circle"
              />
              {/* 评论折线(紫色) */}
              <Line
                type="monotone"
                dataKey="comments"
                name="评论数"
                stroke="#a855f7"
                strokeWidth={2}
                dot={{ r: 2, fill: '#a855f7' }}
              />
              {/* 登录折线(青色) */}
              <Line
                type="monotone"
                dataKey="logins"
                name="登录次数"
                stroke="#06b6d4"
                strokeWidth={2}
                dot={{ r: 2, fill: '#06b6d4' }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
