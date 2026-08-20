// ===========================================================================
// 块注册中心 — 管理所有可用的块类型
// 类似 WordPress Gutenberg 的块注册机制
// 未来可由插件系统动态注册新块类型
// ===========================================================================
import type { BlockDefinition, BlockType, BlockData } from './types'

// ---------- 注册表(模块级单例) ----------
const registry = new Map<BlockType, BlockDefinition>()

// ---------- 内置块定义 ----------
const BUILTIN_BLOCKS: BlockDefinition[] = [
  {
    type: 'paragraph',
    label: '段落',
    icon: '📝',
    multiple: true,
    createDefault: () => ({ text: '' }),
  },
  {
    type: 'heading',
    label: '标题',
    icon: '🔍',
    multiple: true,
    createDefault: () => ({ text: '', level: 2 }),
  },
  {
    type: 'image',
    label: '图片',
    icon: '🖼️',
    multiple: true,
    createDefault: () => ({ url: '', alt: '', caption: '', width: '100%' }),
  },
  {
    type: 'code',
    label: '代码块',
    icon: '💻',
    multiple: true,
    createDefault: () => ({ language: 'python', code: '' }),
  },
  {
    type: 'quote',
    label: '引用',
    icon: '💬',
    multiple: true,
    createDefault: () => ({ text: '', author: '' }),
  },
  {
    type: 'list',
    label: '列表',
    icon: '📋',
    multiple: true,
    createDefault: () => ({ items: [''], ordered: false }),
  },
  {
    type: 'divider',
    label: '分割线',
    icon: '➖',
    multiple: true,
    createDefault: () => ({}),
  },
  {
    type: 'callout',
    label: '提示框',
    icon: '💡',
    multiple: true,
    createDefault: () => ({ text: '', variant: 'info', title: '' }),
  },
  {
    type: 'table',
    label: '表格',
    icon: '📊',
    multiple: true,
    createDefault: () => ({ headers: ['列1', '列2'], rows: [['', '']] }),
  },
]

// ---------- 注册所有内置块 ----------
BUILTIN_BLOCKS.forEach((def) => registry.set(def.type, def))

// ---------- API ----------
/**
 * 注册一个新块类型(插件可用此方法注入自定义块)
 */
export function registerBlock(def: BlockDefinition): void {
  registry.set(def.type, def)
}

/**
 * 获取所有已注册的块定义(添加菜单用)
 */
export function getRegisteredBlocks(): BlockDefinition[] {
  return Array.from(registry.values())
}

/**
 * 根据 type 获取块定义
 */
export function getBlockDefinition(type: BlockType): BlockDefinition | undefined {
  return registry.get(type)
}

/**
 * 创建指定类型的默认块数据
 */
export function createDefaultBlockData(type: BlockType): BlockData {
  const def = registry.get(type)
  if (!def) {
    throw new Error(`未注册的块类型: ${type}`)
  }
  return def.createDefault()
}

/**
 * 生成唯一块 ID(格式: block-{时间戳}-{随机字符串})
 */
export function generateBlockId(): string {
  return `block-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}