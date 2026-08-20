// ===========================================================================
// 插件加载器 — 动态加载并渲染插件 widget
// 设计:
//   - 通过 React.lazy + import() 动态导入插件入口模块
//   - 用 ErrorBoundary 包裹,插件崩溃不影响主应用
//   - 内置加载/错误占位 UI
//   - 缓存已加载组件,避免重复 import
// ===========================================================================
import { Component, Suspense, lazy, type ComponentType } from 'react'
import { AlertCircle } from 'lucide-react'
import type { PluginWidget } from '@/api/plugins'

// ---------- 已加载组件缓存(name -> Component) ----------
const componentCache = new Map<string, ComponentType<any>>()

// ---------- 错误边界: 捕获插件渲染异常 ----------
class PluginErrorBoundary extends Component<
  { name: string; children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' }

  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err.message || '插件渲染失败' }
  }

  componentDidCatch(err: Error, info: React.ErrorInfo) {
    // 仅控制台输出,不上报(避免插件错误污染主日志)
    console.error(`[Plugin ${this.props.name}] 渲染失败:`, err, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-4 bg-red-50 border border-red-100 rounded-lg text-center">
          <AlertCircle className="w-6 h-6 text-red-400 mx-auto mb-2" />
          <p className="text-xs text-red-600 font-medium">插件「{this.props.name}」崩溃</p>
          <p className="text-xs text-red-400 mt-1 line-clamp-2">{this.state.message}</p>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------- 加载占位 ----------
function LoadingFallback() {
  return (
    <div className="p-4 text-center text-gray-400 text-sm animate-pulse">
      插件加载中...
    </div>
  )
}

// ---------- 动态导入函数 ----------
// 当前实现: 通过 Vite 的 import.meta.glob 静态扫描两个位置的插件入口
//   1. ../../../plugins/<name>/frontend/index.tsx  — 规范插件源码位置(项目根 plugins/)
//   2. ./installed/<name>/index.tsx — 兼容性位置(已安装插件)
// 注意: glob 必须用相对路径才能扫描 vite root 之外的目录
async function loadPluginComponent(widget: PluginWidget): Promise<ComponentType<any>> {
  // 缓存命中直接返回
  if (componentCache.has(widget.name)) {
    return componentCache.get(widget.name)!
  }

  // 合并两个 glob 结果(键为相对路径,值为动态 import 函数)
  const canonicalModules = import.meta.glob('../../../plugins/*/frontend/index.tsx')
  const installedModules = import.meta.glob('./installed/*/index.tsx')

  // 按插件名查找匹配的入口路径
  const canonicalKey = `../../../plugins/${widget.name}/frontend/index.tsx`
  const installedKey = `./installed/${widget.name}/index.tsx`
  const loader = canonicalModules[canonicalKey] || installedModules[installedKey]

  if (loader) {
    // 命中: 动态 import
    const mod: any = await loader()
    // 默认导出为组件,或命名导出 default
    const Comp = mod.default || mod[widget.name]
    if (Comp) {
      componentCache.set(widget.name, Comp)                       // 缓存已加载组件
      return Comp
    }
    throw new Error(`插件入口未导出默认组件: ${widget.name}`)
  }

  // 未命中: 抛错(避免静默失败)
  throw new Error(
    `插件 ${widget.name} 未找到入口文件。请将插件放到 /plugins/${widget.name}/frontend/index.tsx ` +
    `并导出默认 React 组件(接收 config/data/isLoading 等 props)。`
  )
}

// ---------- 插件 widget 渲染组件 ----------
export function PluginWidgetRenderer({
  widget,
  extraProps = {},
}: {
  widget: PluginWidget
  extraProps?: Record<string, any>
}) {
  // 用 React.lazy 包裹动态加载的组件
  const LazyComp = lazy(async () => ({ default: await loadPluginComponent(widget) }))

  return (
    <PluginErrorBoundary name={widget.name}>
      <Suspense fallback={<LoadingFallback />}>
        {/* 透传插件的 config 和外部传入的 extraProps */}
        <LazyComp config={widget.config} {...extraProps} />
      </Suspense>
    </PluginErrorBoundary>
  )
}

// ---------- 插件插槽渲染器 ----------
// 用于在前端任意插槽位置渲染所有已启用插件
import { useQuery } from '@tanstack/react-query'               // React Query hook
import { getSlotWidgets } from '@/api/plugins'                 // 插件 API

// 插槽组件: 获取指定位置的所有插件 widget 并渲染
export function PluginSlot({
  slot,
  extraProps = {},
  className = '',
}: {
  slot: string
  extraProps?: Record<string, any>
  className?: string
}) {
  // 查询该插槽下所有启用插件
  const { data: widgets = [], isLoading } = useQuery<PluginWidget[]>({
    queryKey: ['plugin-widgets', slot],
    queryFn: () => getSlotWidgets(slot),
    refetchInterval: 60000,                                      // 60秒刷新一次
  })

  if (isLoading || widgets.length === 0) return null

  return (
    <div className={className}>
      {widgets.map((w) => (
        <div key={w.name} className="plugin-widget-container">
          <PluginWidgetRenderer widget={w} extraProps={extraProps} />
        </div>
      ))}
    </div>
  )
}


// ---------- Dashboard widget 包装器 ----------
// 将 PluginWidget 包装成接受 WidgetProps 的 React 组件
import type { WidgetProps } from '@/components/admin/widgets/WidgetRegistry'

// 用于将插件 widget 注入仪表盘网格
export function makePluginDashboardWidget(widget: PluginWidget): ComponentType<WidgetProps> {
  const LazyComp = lazy(async () => ({ default: await loadPluginComponent(widget) }))

  return function PluginDashboardWidget(props: WidgetProps) {
    return (
      <PluginErrorBoundary name={widget.name}>
        <Suspense fallback={<LoadingFallback />}>
          {/* 透传插件的 config + 仪表盘数据源 */}
          <LazyComp config={widget.config} {...props} />
        </Suspense>
      </PluginErrorBoundary>
    )
  }
}