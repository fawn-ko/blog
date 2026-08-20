// ===========================================================================
// 块序列化工具 — Block[] ↔ JSON ↔ HTML 双向转换
// 存储格式: Post.content 存 JSON 字符串, Post.content_html 存渲染后的 HTML
// 向后兼容: 如果 content 不以 [ 开头, 视为旧 Markdown, 自动转为单个段落块
// ===========================================================================
import type { Block, BlockData, ParagraphData, HeadingData, ImageData, CodeData,
  QuoteData, ListData, CalloutData, TableData, DividerData } from '@/components/editor/types'
import { generateBlockId, createDefaultBlockData } from '@/components/editor/blockRegistry'

// ---------- HTML 转义(防 XSS) ----------
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')                                      // & → &amp;
    .replace(/</g, '&lt;')                                       // < → &lt;
    .replace(/>/g, '&gt;')                                       // > → &gt;
    .replace(/"/g, '&quot;')                                     // " → &quot;
    .replace(/'/g, '&#39;')                                       // ' → &#39;
}

// ---------- 简单行内 Markdown 渲染 ----------
// 支持: **粗体** *斜体* `代码` [链接](url)
function renderInlineMarkdown(text: string): string {
  let result = escapeHtml(text)                                  // 先转义 HTML
  // 行内代码 `code`(先处理,避免被其他规则干扰)
  result = result.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
  // 粗体 **text**
  result = result.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  // 斜体 *text*(不匹配 ** 已消耗的情况)
  result = result.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>')
  // 链接 [text](url)
  result = result.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
  )
  return result
}

// ==================== 单块 → HTML 渲染 ====================

// 段落 → HTML
function paragraphToHtml(data: ParagraphData): string {
  if (!data.text.trim()) return ''
  return `<p class="block-paragraph">${renderInlineMarkdown(data.text)}</p>`
}

// 标题 → HTML
function headingToHtml(data: HeadingData): string {
  const tag = `h${data.level}`
  return `<${tag} class="block-heading block-heading-${data.level}">${renderInlineMarkdown(data.text)}</${tag}>`
}

// 图片 → HTML
function imageToHtml(data: ImageData): string {
  if (!data.url) return ''
  const widthStyle = data.width ? ` style="width:${data.width}"` : ''
  const caption = data.caption
    ? `<figcaption class="block-image-caption">${escapeHtml(data.caption)}</figcaption>`
    : ''
  return `<figure class="block-image"><img src="${escapeHtml(data.url)}" alt="${escapeHtml(data.alt)}"${widthStyle} />${caption}</figure>`
}

// 代码块 → HTML
function codeToHtml(data: CodeData): string {
  return `<pre class="block-code"><code class="language-${escapeHtml(data.language)}">${escapeHtml(data.code)}</code></pre>`
}

// 引用 → HTML
function quoteToHtml(data: QuoteData): string {
  const author = data.author
    ? `<cite class="block-quote-author">— ${escapeHtml(data.author)}</cite>`
    : ''
  return `<blockquote class="block-quote"><p>${renderInlineMarkdown(data.text)}</p>${author}</blockquote>`
}

// 列表 → HTML
function listToHtml(data: ListData): string {
  const tag = data.ordered ? 'ol' : 'ul'
  const items = data.items
    .map((item) => `<li>${renderInlineMarkdown(item)}</li>`)
    .join('')
  return `<${tag} class="block-list">${items}</${tag}>`
}

// 分割线 → HTML
function dividerToHtml(_data: DividerData): string {
  return '<hr class="block-divider" />'
}

// ---------- 提示框变体样式映射 ----------
const CALLOUT_STYLES: Record<string, { bg: string; border: string; icon: string }> = {
  info:    { bg: '#eff6ff', border: '#3b82f6', icon: 'ℹ️' },     // 信息: 蓝色
  warning: { bg: '#fffbeb', border: '#f59e0b', icon: '⚠️' },     // 警告: 黄色
  success: { bg: '#f0fdf4', border: '#22c55e', icon: '✅' },     // 成功: 绿色
  error:   { bg: '#fef2f2', border: '#ef4444', icon: '❌' },     // 错误: 红色
}

// 提示框 → HTML
function calloutToHtml(data: CalloutData): string {
  const style = CALLOUT_STYLES[data.variant] ?? CALLOUT_STYLES.info
  const title = data.title
    ? `<div class="block-callout-title">${escapeHtml(data.title)}</div>`
    : ''
  return `<div class="block-callout" style="background:${style.bg};border-left:4px solid ${style.border}">${title}<div class="block-callout-body">${renderInlineMarkdown(data.text)}</div></div>`
}

// 表格 → HTML
function tableToHtml(data: TableData): string {
  const headerCells = data.headers
    .map((h) => `<th>${escapeHtml(h)}</th>`)
    .join('')
  const bodyRows = data.rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
    .join('')
  return `<table class="block-table"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>`
}

// ---------- 块渲染分发 ----------
export function blockToHtml(block: Block): string {
  switch (block.type) {
    case 'paragraph': return paragraphToHtml(block.data as ParagraphData)
    case 'heading':   return headingToHtml(block.data as HeadingData)
    case 'image':     return imageToHtml(block.data as ImageData)
    case 'code':      return codeToHtml(block.data as CodeData)
    case 'quote':     return quoteToHtml(block.data as QuoteData)
    case 'list':      return listToHtml(block.data as ListData)
    case 'divider':   return dividerToHtml(block.data as DividerData)
    case 'callout':   return calloutToHtml(block.data as CalloutData)
    case 'table':     return tableToHtml(block.data as TableData)
    default:          return ''
  }
}

// ==================== Block[] ↔ JSON ====================

/**
 * 将块数组序列化为 JSON 字符串(存入 Post.content)
 */
export function blocksToJson(blocks: Block[]): string {
  return JSON.stringify(blocks)
}

/**
 * 将 JSON 字符串解析为块数组
 * 向后兼容: 如果不是 JSON 数组,视为旧 Markdown 并转为段落块
 */
export function jsonToBlocks(json: string): Block[] {
  // 尝试解析 JSON
  if (json.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(json)
      if (Array.isArray(parsed)) {
        return parsed as Block[]
      }
    } catch {
      // JSON 解析失败,降级为 Markdown
    }
  }

  // 旧 Markdown 内容: 按行分割,每段转为段落块
  return markdownToBlocks(json)
}

// ==================== Markdown → Blocks (向后兼容) ====================

/**
 * 将旧版 Markdown 内容转换为块数组
 * 规则:
 *   - # / ## / ### → 标题块
 *   - ```...``` → 代码块
 *   - > ... → 引用块
 *   - --- → 分割线
 *   - 1. / - / * 开头 → 列表块(连续的合并)
 *   - 其余 → 段落块
 */
export function markdownToBlocks(markdown: string): Block[] {
  const lines = markdown.split('\n')                             // 按行分割
  const blocks: Block[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // 空行跳过
    if (!line.trim()) {
      i++
      continue
    }

    // 代码块 ```...```
    if (line.trim().startsWith('```')) {
      const language = line.trim().slice(3).trim() || 'text'
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      i++                                                        // 跳过结束的 ```
      blocks.push({
        id: generateBlockId(),
        type: 'code',
        data: { language, code: codeLines.join('\n') } as BlockData,
      })
      continue
    }

    // 标题 # / ## / ###
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3
      blocks.push({
        id: generateBlockId(),
        type: 'heading',
        data: { text: headingMatch[2], level } as BlockData,
      })
      i++
      continue
    }

    // 分割线 ---
    if (line.trim() === '---' || line.trim() === '***') {
      blocks.push({
        id: generateBlockId(),
        type: 'divider',
        data: {} as BlockData,
      })
      i++
      continue
    }

    // 引用 > ...
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().slice(1).trim())
        i++
      }
      blocks.push({
        id: generateBlockId(),
        type: 'quote',
        data: { text: quoteLines.join(' '), author: '' } as BlockData,
      })
      continue
    }

    // 列表 - / * / 1.
    const listMatch = line.match(/^[-*]\s+(.+)$/)
    const orderedMatch = line.match(/^\d+\.\s+(.+)$/)
    if (listMatch || orderedMatch) {
      const items: string[] = []
      const ordered = !!orderedMatch
      while (i < lines.length) {
        const lm = lines[i].match(/^[-*]\s+(.+)$/)
        const om = lines[i].match(/^\d+\.\s+(.+)$/)
        if (ordered && om) {
          items.push(om[1])
          i++
        } else if (!ordered && lm) {
          items.push(lm[1])
          i++
        } else {
          break
        }
      }
      blocks.push({
        id: generateBlockId(),
        type: 'list',
        data: { items, ordered } as BlockData,
      })
      continue
    }

    // 段落(连续非空行合并)
    const paraLines: string[] = []
    while (i < lines.length && lines[i].trim() &&
           !lines[i].trim().startsWith('#') &&
           !lines[i].trim().startsWith('```') &&
           !lines[i].trim().startsWith('>') &&
           !lines[i].trim().match(/^[-*]\s+/) &&
           !lines[i].trim().match(/^\d+\.\s+/) &&
           lines[i].trim() !== '---') {
      paraLines.push(lines[i])
      i++
    }
    blocks.push({
      id: generateBlockId(),
      type: 'paragraph',
      data: { text: paraLines.join('\n') } as BlockData,
    })
  }

  // 如果没有解析出任何块,创建一个空段落
  if (blocks.length === 0) {
    blocks.push({
      id: generateBlockId(),
      type: 'paragraph',
      data: createDefaultBlockData('paragraph'),
    })
  }

  return blocks
}

// ==================== Block[] → HTML ====================

/**
 * 将块数组渲染为完整 HTML(存入 Post.content_html)
 */
export function blocksToHtml(blocks: Block[]): string {
  return blocks.map(blockToHtml).filter(Boolean).join('\n')
}