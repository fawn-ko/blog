// ===========================================================================
// 仪表盘组件注册中心 — Widget Registry
// 为未来 Python/Java 可插拔组件包系统留接入点:
//   外部组件包只需调用 registerWidget() 即可注入仪表盘网格
// 扩展: 支持"插件 widget"(由后端 /plugins/widgets/dashboard 动态返回),
//       通过 syncPluginWidgets() 合并到注册表中,前端无需重启即可生效
// ===========================================================================
import type { ComponentType } from 'react'
import type { DashboardLayoutItem } from '@/api/admin'
import type { PluginWidget } from '@/api/plugins'

// ---------- 组件数据源类型(各 widget 共享 /admin/stats 的数据) ----------
export interface WidgetProps {
  /** 仪表盘聚合统计数据(来自 GET /api/admin/stats) */
  data: import('@/api/admin').AdminStats | undefined
  /** 是否加载中 */
  isLoading: boolean
}

// ---------- 组件定义 ----------
export interface WidgetDefinition {
  /** 唯一标识(用作 react-grid-layout 的 i) */
  id: string
  /** 组件标题 */
  title: string
  /** 渲染组件 */
  component: ComponentType<any>
  /** 默认布局(x/y/w/h,12列网格) */
  defaultLayout: DashboardLayoutItem
  /** 分类(用于未来按分类筛选) */
  category: 'overview' | 'content' | 'user' | 'system' | 'plugin'
  /** 来源标记: builtin 内置 / plugin 插件提供 */
  source: 'builtin' | 'plugin'
}

// ---------- 注册表(模块级单例) ----------
const registry = new Map<string, WidgetDefinition>()

/**
 * 注册一个仪表盘组件
 * 重复注册同 id 会覆盖(支持热替换)
 */
export function registerWidget(def: WidgetDefinition): void {
  registry.set(def.id, def)
}

/**
 * 获取所有已注册的组件
 */
export function getRegisteredWidgets(): WidgetDefinition[] {
  return Array.from(registry.values())
}

/**
 * 根据 id 获取单个组件
 */
export function getWidget(id: string): WidgetDefinition | undefined {
  return registry.get(id)
}

/**
 * 移除指定 id 的组件(用于卸载插件时清理)
 */
export function unregisterWidget(id: string): void {
  registry.delete(id)
}

/**
 * 同步插件 widget 到注册表
 * - 后端返回的每个 PluginWidget 注册为一个 widget(id 用 plugin:<name>)
 * - 已删除的插件 widget 自动从注册表移除
 * - 注意: 此函数仅记录元信息,真正的组件由调用方通过 React.lazy 注入
 *
 * @param pluginWidgets 后端 /plugins/widgets/dashboard 返回的列表
 * @param componentFactory 由 name 返回一个 React 组件(通常用 React.lazy)
 * @returns 本次注册的插件 widget 数量
 */
export function syncPluginWidgets(
  pluginWidgets: PluginWidget[],
  componentFactory: (name: string) => ComponentType<any> | null,
): number {
  // 当前注册表中所有的插件 widget id
  const existingPluginIds = new Set(
    Array.from(registry.values())
      .filter((w) => w.source === 'plugin')
      .map((w) => w.id)
  )
  // 本次同步保留的 id
  const keptIds = new Set<string>()

  for (const pw of pluginWidgets) {
    const id = `plugin:${pw.name}`
    const comp = componentFactory(pw.name)
    if (!comp) {
      // 暂未加载的插件: 跳过(下次再尝试)
      continue
    }
    registerWidget({
      id,
      title: pw.display_name,
      component: comp,
      defaultLayout: {
        i: id,
        // 新插件默认放在第3行(0-1行被内置4个widget占用)
        x: 0, y: 12, w: 6, h: 4,
      },
      category: 'plugin',
      source: 'plugin',
    })
    keptIds.add(id)
  }

  // 移除已不存在的插件 widget
  for (const id of existingPluginIds) {
    if (!keptIds.has(id)) {
      unregisterWidget(id)
    }
  }

  return keptIds.size
}
