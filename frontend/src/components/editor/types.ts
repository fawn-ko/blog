// ===========================================================================
// 块编辑器类型定义 — WordPress 风格的块编辑器
// 每个块是一个独立的内容单元(段落/标题/图片/代码/引用/列表/分割线/提示框)
// 块数据序列化为 JSON 存入 Post.content 字段,渲染为 HTML 存入 content_html
// ===========================================================================

// ---------- 块类型枚举 ----------
export type BlockType =
  | 'paragraph'   // 段落
  | 'heading'     // 标题
  | 'image'       // 图片
  | 'code'        // 代码块
  | 'quote'       // 引用
  | 'list'        // 列表(有序/无序)
  | 'divider'     // 分割线
  | 'callout'     // 提示框
  | 'table'       // 表格

// ---------- 提示框变体 ----------
export type CalloutVariant = 'info' | 'warning' | 'success' | 'error'

// ---------- 块数据接口(联合类型,每种块有独立的数据结构) ----------
export interface ParagraphData {
  text: string                     // 段落文本(支持简单 Markdown: **粗体** *斜体* `代码`)
}

export interface HeadingData {
  text: string                     // 标题文本
  level: 1 | 2 | 3                 // 标题级别(H1/H2/H3)
}

export interface ImageData {
  url: string                      // 图片 URL
  alt: string                      // 替代文本(无障碍)
  caption?: string                 // 图片说明(可选)
  width?: string                   // 宽度(如 "100%"/"500px")
}

export interface CodeData {
  language: string                 // 代码语言(如 python/javascript)
  code: string                     // 代码内容
}

export interface QuoteData {
  text: string                     // 引用文本
  author?: string                  // 出处(可选)
}

export interface ListData {
  items: string[]                  // 列表项
  ordered: boolean                 // true=有序列表 false=无序列表
}

export interface DividerData {}

export interface CalloutData {
  text: string                     // 提示内容
  variant: CalloutVariant          // 变体: info/warning/success/error
  title?: string                   // 标题(可选)
}

export interface TableData {
  headers: string[]                // 表头
  rows: string[][]                 // 数据行(每行是一个数组)
}

// ---------- 块数据联合类型 ----------
export type BlockData =
  | ParagraphData
  | HeadingData
  | ImageData
  | CodeData
  | QuoteData
  | ListData
  | DividerData
  | CalloutData
  | TableData

// ---------- 块接口 ----------
export interface Block<T extends BlockData = BlockData> {
  /** 唯一标识(前端生成,用于 React key 和拖拽) */
  id: string
  /** 块类型 */
  type: BlockType
  /** 块数据 */
  data: T
}

// ---------- 块定义(注册中心用) ----------
export interface BlockDefinition {
  /** 块类型 */
  type: BlockType
  /** 显示名称(添加菜单中展示) */
  label: string
  /** 图标(emoji 或组件) */
  icon: string
  /** 创建默认块数据 */
  createDefault: () => BlockData
  /** 块是否可在内容中出现多次(divider 可以,其他都可以) */
  multiple: boolean
}