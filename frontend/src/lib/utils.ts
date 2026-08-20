// ===========================================================================
// 工具函数 — 通用辅助方法
// ===========================================================================
import { clsx, type ClassValue } from 'clsx'                    // 类名合并库
import { twMerge } from 'tailwind-merge'                       // Tailwind 类去重

/**
 * 合并 TailwindCSS 类名(去重 + 条件判断)
 * 常用于动态 className 拼接
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * 格式化日期为 "YYYY年MM月DD日"
 */
export function formatDate(dateStr: string): string {
  const date = new Date(dateStr)
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',                                            // 年份: 2024
    month: 'long',                                              // 月份: 1月
    day: 'numeric',                                             // 日期: 15日
  })
}

/**
 * 相对时间(如"3小时前")
 */
export function timeAgo(dateStr: string): string {
  const date = new Date(dateStr)
  const now = Date.now()
  const diff = now - date.getTime()                             // 时间差(毫秒)
  const minutes = Math.floor(diff / 60000)                      // 分钟
  const hours = Math.floor(diff / 3600000)                     // 小时
  const days = Math.floor(diff / 86400000)                     // 天

  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes}分钟前`
  if (hours < 24) return `${hours}小时前`
  if (days < 30) return `${days}天前`
  return formatDate(dateStr)                                    // 超过30天显示完整日期
}

/**
 * 格式化数字(如 1234 → 1.2k, 12345 → 1.2w)
 */
export function formatNumber(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1) + 'w'           // 万
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k'             // 千
  return String(n)
}

// ===========================================================================
// 【安全加固:XSS 二次净化】轻量级 HTML 净化(前端双保险,与后端 bleach 策略对齐)
// 不引入 dompurify 新依赖,使用浏览器原生 DOMParser 做白名单过滤。
// ===========================================================================

/** HTML 标签白名单(与后端 bleach 保持一致) */
const SANITIZE_ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'em', 'b', 'i', 'u', 's', 'sub', 'sup',
  'a', 'img', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'span', 'div',
])

/** 全局允许的属性(禁止 style,防 CSS 表达式注入) */
const SANITIZE_GLOBAL_ATTRS = new Set(['class', 'id'])

/** 特定标签允许的属性 */
const SANITIZE_TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'title', 'rel']),
  img: new Set(['src', 'alt', 'title', 'width', 'height']),
}

/** a[href] 允许的协议白名单 */
const SAFE_HREF_PROTOCOLS = new Set([
  'http:', 'https:', 'mailto:', '#', '',
])

/** img[src] 允许的协议白名单 */
const SAFE_SRC_PROTOCOLS = new Set([
  'http:', 'https:', 'data:', '',
])

/**
 * 判断 URL 是否为安全协议(用于 a.href / img.src 的二次过滤)
 */
function isSafeUrl(value: string, allowed: Set<string>): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true // 空值不算非法
  if (trimmed.startsWith('#')) return allowed.has('#')
  // 使用 <a> 元素作为 URL 解析器(浏览器原生,避免自己写正则)
  const a = document.createElement('a')
  a.href = trimmed
  const proto = a.protocol.toLowerCase()
  if (allowed.has(proto)) {
    // 禁止 javascript: / vbscript: / data:text/html 伪装
    if (proto === 'data:' && !/^data:image\//i.test(trimmed)) return false
    return true
  }
  // 相对路径 / 锚点
  return /^(?:\/|#|\?|\.{1,2}\/)/.test(trimmed)
}

/**
 * 递归净化 DOM 节点: 仅保留白名单标签与属性,去除 on* 事件、style、危险 URL。
 */
function sanitizeNode(src: Node, dst: Node) {
  for (let i = 0; i < src.childNodes.length; i++) {
    const node = src.childNodes[i]

    // (1) 文本节点: 直接保留(不解析成 HTML,天然安全)
    if (node.nodeType === Node.TEXT_NODE) {
      dst.appendChild(document.createTextNode(node.textContent ?? ''))
      continue
    }

    // (2) 元素节点: 仅处理白名单标签
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element
      const tag = el.tagName.toLowerCase()
      if (!SANITIZE_ALLOWED_TAGS.has(tag)) {
        // 标签非法: 跳过标签本身,但递归保留其子节点内容(类似 bleach.strip=True 的语义)
        sanitizeNode(node, dst)
        continue
      }
      // 创建新的安全元素(原元素可能带危险属性,无法就地干净清除)
      const safeEl = document.createElement(tag)

      // 属性: 白名单内才复制
      const allowedAttrs = new Set<string>([
        ...SANITIZE_GLOBAL_ATTRS,
        ...(SANITIZE_TAG_ATTRS[tag] ?? []),
      ])
      for (let ai = 0; ai < el.attributes.length; ai++) {
        const attr = el.attributes[ai]
        const name = attr.name.toLowerCase()
        // 防御: on* 事件 / style / 内联脚本 一律剥离
        if (name.startsWith('on') || name === 'style') continue
        if (!allowedAttrs.has(name)) continue
        let val = attr.value
        // 针对 a[href] 做协议校验
        if (tag === 'a' && name === 'href') {
          if (!isSafeUrl(val, SAFE_HREF_PROTOCOLS)) continue
          // 强制 rel="noopener noreferrer nofollow"(防反向 tab 篡改 + 爬虫权重)
          safeEl.setAttribute('rel', 'noopener noreferrer nofollow')
          // 禁止 target(防 tabnabbing)
        }
        // 针对 img[src] 做协议校验
        else if (tag === 'img' && name === 'src') {
          if (!isSafeUrl(val, SAFE_SRC_PROTOCOLS)) continue
        }
        safeEl.setAttribute(name, val)
      }

      // 递归处理子节点
      sanitizeNode(el, safeEl)
      dst.appendChild(safeEl)
      continue
    }

    // 其他节点(注释、CDATA、Processing Instruction 等)一律丢弃
  }
}

/**
 * 前端 HTML 净化函数(双保险,后端已经用 bleach 净化过)。
 *
 * 防护点:
 *   - 禁止 script / iframe / object / embed / link / meta / style 等危险标签
 *   - 禁止所有 on* 事件处理器、禁止 style 内联属性(防 CSS 注入)
 *   - a[href] / img[src] 协议白名单 + a 强制 rel,禁止 target
 *
 *  与后端 bleach 策略形成"深度防御"双层,即使后端被绕过,前端也能拦截。
 */
export function sanitizeHtml(dirty: string | undefined | null): string {
  if (dirty == null) return ''
  const raw = String(dirty)
  if (!raw) return ''
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(`<div id="__sanitize_root__">${raw}</div>`, 'text/html')
    const root = doc.getElementById('__sanitize_root__')
    if (!root) return ''
    const safeRoot = document.createElement('div')
    sanitizeNode(root, safeRoot)
    return safeRoot.innerHTML
  } catch (_e) {
    // 解析失败: 返回空字符串(拒绝服务,保守安全策略)
    return ''
  }
}