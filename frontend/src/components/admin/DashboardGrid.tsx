// ===========================================================================
// 仪表盘网格容器 — react-grid-layout 拖拽布局
// 功能:
//   - 从 /admin/dashboard/layout 加载已保存布局
//   - 拖拽/调整大小后 onLayoutChange 触发 PUT 持久化(防抖500ms)
//   - 无保存布局时使用各 widget 的 defaultLayout
//   - 支持外部传入 registryVersion,插件动态加载后刷新 widgets 列表
// ===========================================================================
import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { Responsive, useContainerWidth, type Layout, type LayoutItem } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import {
  getDashboardLayout, saveDashboardLayout,
  type DashboardLayoutItem, type AdminStats,
} from '@/api/admin'
import { getRegisteredWidgets, type WidgetDefinition, type WidgetProps } from './widgets/WidgetRegistry'

// ---------- react-grid-layout 2.x: 使用 useContainerWidth hook 提供容器宽度 ----------
const ResponsiveGridLayout = Responsive

interface Props {
  /** 仪表盘统计数据(传递给每个 widget) */
  data: AdminStats | undefined
  isLoading: boolean
  /** 注册表版本号(外部传入,变化时触发重新读取注册表) */
  registryVersion?: number
}

export default function DashboardGrid({ data, isLoading, registryVersion = 0 }: Props) {
  // ---------- react-grid-layout 2.x: 容器宽度自动测量 ----------
  const { width, containerRef, mounted } = useContainerWidth()
  // 已注册的组件(用 state 持有,registryVersion 变更时刷新)
  const [widgets, setWidgets] = useState<WidgetDefinition[]>(() => getRegisteredWidgets())
  // 当前布局
  const [layout, setLayout] = useState<DashboardLayoutItem[]>([])
  // 是否已加载远程布局
  const [loaded, setLoaded] = useState(false)
  // 防抖定时器引用
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 用于跳过初次渲染触发的 onLayoutChange(避免初始化时把默认布局误存为远程布局)
  const skipNextSave = useRef(true)
  // 存储上一次的布局(用于比较,避免循环更新)
  const lastLayoutRef = useRef<DashboardLayoutItem[]>([])

  // ---------- 监听注册表变化(插件动态加载后刷新 widgets) ----------
  useEffect(() => {
    setWidgets(getRegisteredWidgets())
  }, [registryVersion])

  // ---------- 加载远程布局 ----------
  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const res = await getDashboardLayout()
        if (mounted && res.layout?.length > 0) {
          setLayout(res.layout)
          // 同步更新 ref,避免 onLayoutChange 触发循环更新
          lastLayoutRef.current = res.layout
        }
      } catch {
        // 加载失败用默认布局
      } finally {
        if (mounted) setLoaded(true)
      }
    })()
    return () => { mounted = false }
  }, [])

  // ---------- 构造默认布局(各 widget 的 defaultLayout,用 useMemo 缓存避免每次渲染重建) ----------
  const defaultLayout = useMemo(
    () => widgets.map((w) => w.defaultLayout),
    [widgets],
  )

  // ---------- 当前生效布局(已保存的优先,否则用默认) ----------
  const effectiveLayout = useMemo(
    () => (layout.length > 0 ? layout : defaultLayout),
    [layout, defaultLayout],
  )

  // ---------- 布局变更回调(防抖持久化) ----------
  const handleLayoutChange = useCallback((currentLayout: Layout) => {
    // currentLayout 是 readonly LayoutItem[],转为可变数组处理
    const items: LayoutItem[] = [...currentLayout]
    // 跳过初次挂载触发的回调(此时无用户操作,只是初始化)
    if (skipNextSave.current) {
      skipNextSave.current = false
      // 初始化时保存当前布局到 ref
      lastLayoutRef.current = items.map((item) => ({
        i: item.i, x: item.x, y: item.y, w: item.w, h: item.h,
      }))
      return
    }
    // 转换为 API 格式(仅保留 i/x/y/w/h)
    const next: DashboardLayoutItem[] = items.map((item) => ({
      i: item.i,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
    }))
    // 与上一次布局比较(使用 ref,避免 state 更新延迟问题)
    const prev = lastLayoutRef.current
    const same =
      prev.length === next.length &&
      prev.every((p, i) =>
        p.i === next[i].i && p.x === next[i].x && p.y === next[i].y &&
        p.w === next[i].w && p.h === next[i].h,
      )
    // 如果没有变化,直接返回
    if (same) return
    // 更新 ref 并设置新布局
    lastLayoutRef.current = next
    setLayout(next)

    // 防抖保存(500ms 内多次拖拽只触发一次 PUT)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveDashboardLayout(next).catch(() => {
        // 保存失败静默(不打断用户操作)
      })
    }, 500)
  }, [])

  // 未加载完成不渲染(避免闪烁)
  if (!loaded) {
    return <div className="text-center text-gray-400 py-8">加载布局中...</div>
  }

  return (
    <div ref={containerRef}>
      {mounted && (
        <ResponsiveGridLayout
          className="layout"
          width={width}
          layouts={{ lg: effectiveLayout }}
          breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
          cols={{ lg: 12, md: 12, sm: 6, xs: 4, xxs: 2 }}
          rowHeight={60}
          margin={[12, 12]}
          onLayoutChange={handleLayoutChange}
          dragConfig={{ enabled: true, bounded: false, handle: '.widget-drag-handle', threshold: 3 }}
          resizeConfig={{ enabled: true, handles: ['se'] }}
        >
          {/* ---------- 渲染每个 widget ---------- */}
          {widgets.map((widget: WidgetDefinition) => {
            const Component = widget.component
            const widgetProps: WidgetProps = { data, isLoading }
            return (
              <div
                key={widget.id}
                className="card p-4 overflow-hidden"
              >
                {/* 拖拽手柄(仅标题区可拖) */}
                <div className="widget-drag-handle cursor-move text-xs text-gray-300 mb-1 select-none">
                  ⠿ 拖拽
                </div>
                <Component {...widgetProps} />
              </div>
            )
          })}
        </ResponsiveGridLayout>
      )}
    </div>
  )
}
