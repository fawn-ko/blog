// ===========================================================================
// 块渲染器 — 统一渲染所有块类型(编辑模式 + 预览模式)
// 编辑模式: 显示可编辑的表单控件
// 预览模式: 显示最终渲染效果(与前台一致)
// ===========================================================================
import { useState } from 'react'                                // 状态 hook
import { Plus, Trash2, GripVertical, ChevronUp, ChevronDown, Copy } from 'lucide-react' // 图标
import type { Block, BlockData, ParagraphData, HeadingData, ImageData,
  CodeData, QuoteData, ListData, CalloutData, TableData } from './types'
import { blockToHtml } from '@/utils/blockSerializer'            // 块→HTML 转换
import { sanitizeHtml } from '@/lib/utils'                         // 前端二次 XSS 净化(防块内容注入)

// ---------- Props ----------
interface BlockRendererProps {
  block: Block                                                  // 块数据
  isEditing: boolean                                            // true=编辑模式 false=预览模式
  onChange: (data: BlockData) => void                           // 数据变更回调
  onDelete: () => void                                          // 删除块
  onMoveUp: () => void                                          // 上移
  onMoveDown: () => void                                        // 下移
  onDuplicate: () => void                                       // 复制
  onUploadImage?: (file: File) => Promise<string>                // 图片上传回调
}

// ---------- 提示框变体配置 ----------
const CALLOUT_VARIANTS = [
  { value: 'info',    label: '信息', color: 'bg-blue-50 border-blue-400',   icon: 'ℹ️' },
  { value: 'warning', label: '警告', color: 'bg-amber-50 border-amber-400', icon: '⚠️' },
  { value: 'success', label: '成功', color: 'bg-green-50 border-green-400', icon: '✅' },
  { value: 'error',   label: '错误', color: 'bg-red-50 border-red-400',     icon: '❌' },
] as const

// 块渲染器主组件
export default function BlockRenderer({
  block, isEditing, onChange, onDelete, onMoveUp, onMoveDown, onDuplicate, onUploadImage,
}: BlockRendererProps) {
  // ---------- 渲染块工具栏(编辑模式) ----------
  const renderToolbar = () => (
    <div className="flex items-center gap-1 mb-2 opacity-0 group-hover:opacity-100 transition">
      <span className="cursor-grab text-gray-300 hover:text-gray-500" title="拖拽排序">
        <GripVertical className="w-4 h-4" />                     {/* 拖拽手柄 */}
      </span>
      <button onClick={onMoveUp} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600" title="上移">
        <ChevronUp className="w-3.5 h-3.5" />
      </button>
      <button onClick={onMoveDown} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600" title="下移">
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <button onClick={onDuplicate} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600" title="复制">
        <Copy className="w-3.5 h-3.5" />
      </button>
      <button onClick={onDelete} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500" title="删除">
        <Trash2 className="w-3.5 h-3.5" />
      </button>
      <span className="text-xs text-gray-300 ml-1">{blockLabel(block.type)}</span>
    </div>
  )

  // ---------- 预览模式: 直接渲染 HTML ----------
  if (!isEditing) {
    return (
      <div
        className="block-preview"
        // 【安全加固:二次 XSS 净化】编辑器预览也必须过 sanitizeHtml,防止块内容构造恶意 payload
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(blockToHtml(block)) }}
      />
    )
  }

  // ---------- 编辑模式: 按块类型渲染表单 ----------
  return (
    <div className="group relative p-3 rounded-lg border border-transparent hover:border-sakura-100 hover:bg-sakura-50/20 transition">
      {renderToolbar()}
      {renderEditForm()}
    </div>
  )

  // ---------- 按块类型渲染编辑表单 ----------
  function renderEditForm() {
    switch (block.type) {
      case 'paragraph':  return <ParagraphEdit data={block.data as ParagraphData} onChange={onChange} />
      case 'heading':    return <HeadingEdit data={block.data as HeadingData} onChange={onChange} />
      case 'image':      return <ImageEdit data={block.data as ImageData} onChange={onChange} onUpload={onUploadImage} />
      case 'code':       return <CodeEdit data={block.data as CodeData} onChange={onChange} />
      case 'quote':      return <QuoteEdit data={block.data as QuoteData} onChange={onChange} />
      case 'list':       return <ListEdit data={block.data as ListData} onChange={onChange} />
      case 'divider':    return <DividerEdit />
      case 'callout':    return <CalloutEdit data={block.data as CalloutData} onChange={onChange} />
      case 'table':      return <TableEdit data={block.data as TableData} onChange={onChange} />
      default:           return <p className="text-red-500 text-sm">未知块类型: {block.type}</p>
    }
  }
}

// ==================== 各块编辑子组件 ====================

// ---------- 通用输入样式 ----------
const inputClass = 'w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200 focus:border-transparent transition'
const textareaClass = inputClass + ' font-mono resize-y'

// ---------- 段落编辑 ----------
function ParagraphEdit({ data, onChange }: { data: ParagraphData; onChange: (d: BlockData) => void }) {
  return (
    <textarea
      value={data.text}
      onChange={(e) => onChange({ ...data, text: e.target.value })}
      placeholder="输入段落内容... 支持 **粗体** *斜体* `代码` [链接](url)"
      className={textareaClass + ' min-h-[80px]'}
      rows={3}
    />
  )
}

// ---------- 标题编辑 ----------
function HeadingEdit({ data, onChange }: { data: HeadingData; onChange: (d: BlockData) => void }) {
  return (
    <div className="flex items-start gap-2">
      <select
        value={data.level}
        onChange={(e) => onChange({ ...data, level: Number(e.target.value) as 1 | 2 | 3 })}
        className="px-2 py-2 bg-white border border-gray-200 rounded-lg text-sm outline-none"
      >
        <option value={1}>H1</option>
        <option value={2}>H2</option>
        <option value={3}>H3</option>
      </select>
      <input
        type="text"
        value={data.text}
        onChange={(e) => onChange({ ...data, text: e.target.value })}
        placeholder="标题文本"
        className={inputClass + ' font-bold'}
        style={{ fontSize: data.level === 1 ? '1.5rem' : data.level === 2 ? '1.25rem' : '1.1rem' }}
      />
    </div>
  )
}

// ---------- 图片编辑 ----------
function ImageEdit({ data, onChange, onUpload }: {
  data: ImageData; onChange: (d: BlockData) => void; onUpload?: (file: File) => Promise<string>
}) {
  const [uploading, setUploading] = useState(false)

  const handleUpload = async (file: File) => {
    if (!onUpload) return
    setUploading(true)
    try {
      const url = await onUpload(file)
      onChange({ ...data, url })
    } catch {
      // 上传失败静默
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-2">
      {/* 图片预览 */}
      {data.url && (
        <img src={data.url} alt={data.alt} className="max-h-48 rounded-lg mx-auto" style={{ width: data.width }} />
      )}
      {/* URL 输入 + 上传按钮 */}
      <div className="flex gap-2">
        <input
          type="text"
          value={data.url}
          onChange={(e) => onChange({ ...data, url: e.target.value })}
          placeholder="图片URL"
          className={inputClass}
        />
        {onUpload && (
          <label className="px-3 py-2 bg-sakura-50 text-sakura-500 rounded-lg text-sm cursor-pointer hover:bg-sakura-100 transition whitespace-nowrap">
            {uploading ? '上传中...' : '上传'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
            />
          </label>
        )}
      </div>
      {/* 替代文本 + 说明 */}
      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          value={data.alt}
          onChange={(e) => onChange({ ...data, alt: e.target.value })}
          placeholder="替代文本(无障碍)"
          className={inputClass}
        />
        <input
          type="text"
          value={data.caption ?? ''}
          onChange={(e) => onChange({ ...data, caption: e.target.value })}
          placeholder="图片说明(可选)"
          className={inputClass}
        />
      </div>
    </div>
  )
}

// ---------- 代码块编辑 ----------
function CodeEdit({ data, onChange }: { data: CodeData; onChange: (d: BlockData) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-400">语言:</span>
        <select
          value={data.language}
          onChange={(e) => onChange({ ...data, language: e.target.value })}
          className="px-2 py-1 bg-white border border-gray-200 rounded text-sm outline-none"
        >
          {['python', 'javascript', 'typescript', 'java', 'go', 'rust', 'bash', 'sql', 'html', 'css', 'json', 'yaml', 'text'].map(lang => (
            <option key={lang} value={lang}>{lang}</option>
          ))}
        </select>
      </div>
      <textarea
        value={data.code}
        onChange={(e) => onChange({ ...data, code: e.target.value })}
        placeholder="输入代码..."
        className={textareaClass + ' min-h-[120px] bg-gray-900 text-gray-100'}
        rows={6}
      />
    </div>
  )
}

// ---------- 引用编辑 ----------
function QuoteEdit({ data, onChange }: { data: QuoteData; onChange: (d: BlockData) => void }) {
  return (
    <div className="space-y-2 border-l-4 border-sakura-300 pl-4">
      <textarea
        value={data.text}
        onChange={(e) => onChange({ ...data, text: e.target.value })}
        placeholder="引用内容..."
        className={inputClass + ' min-h-[60px]'}
        rows={2}
      />
      <input
        type="text"
        value={data.author ?? ''}
        onChange={(e) => onChange({ ...data, author: e.target.value })}
        placeholder="出处(可选)"
        className={inputClass}
      />
    </div>
  )
}

// ---------- 列表编辑 ----------
function ListEdit({ data, onChange }: { data: ListData; onChange: (d: BlockData) => void }) {
  const updateItem = (index: number, value: string) => {
    const items = [...data.items]
    items[index] = value
    onChange({ ...data, items })
  }
  const addItem = () => onChange({ ...data, items: [...data.items, ''] })
  const removeItem = (index: number) => {
    const items = data.items.filter((_, i) => i !== index)
    onChange({ ...data, items: items.length ? items : [''] })
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange({ ...data, ordered: !data.ordered })}
          className={`px-3 py-1 rounded-lg text-sm transition ${data.ordered ? 'bg-sakura-100 text-sakura-600' : 'bg-gray-100 text-gray-500'}`}
        >
          {data.ordered ? '有序列表' : '无序列表'}
        </button>
      </div>
      {data.items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="text-gray-400 text-sm w-5">{data.ordered ? `${i + 1}.` : '•'}</span>
          <input
            type="text"
            value={item}
            onChange={(e) => updateItem(i, e.target.value)}
            placeholder={`列表项 ${i + 1}`}
            className={inputClass}
          />
          <button onClick={() => removeItem(i)} className="p-1 text-gray-300 hover:text-red-500">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
      <button onClick={addItem} className="flex items-center gap-1 text-sm text-sakura-500 hover:text-sakura-600">
        <Plus className="w-4 h-4" /> 添加项
      </button>
    </div>
  )
}

// ---------- 分割线编辑 ----------
function DividerEdit() {
  return (
    <div className="py-4">
      <hr className="border-t-2 border-gray-200" />
    </div>
  )
}

// ---------- 提示框编辑 ----------
function CalloutEdit({ data, onChange }: { data: CalloutData; onChange: (d: BlockData) => void }) {
  const currentVariant = CALLOUT_VARIANTS.find(v => v.value === data.variant) ?? CALLOUT_VARIANTS[0]
  return (
    <div className={`space-y-2 p-3 rounded-lg border-l-4 ${currentVariant.color}`}>
      <div className="flex items-center gap-2">
        {CALLOUT_VARIANTS.map(v => (
          <button
            key={v.value}
            onClick={() => onChange({ ...data, variant: v.value })}
            className={`px-2 py-1 rounded text-xs transition ${data.variant === v.value ? 'bg-white shadow-sm' : 'opacity-50 hover:opacity-100'}`}
          >
            {v.icon} {v.label}
          </button>
        ))}
      </div>
      <input
        type="text"
        value={data.title ?? ''}
        onChange={(e) => onChange({ ...data, title: e.target.value })}
        placeholder="标题(可选)"
        className={inputClass}
      />
      <textarea
        value={data.text}
        onChange={(e) => onChange({ ...data, text: e.target.value })}
        placeholder="提示内容..."
        className={inputClass + ' min-h-[60px]'}
        rows={2}
      />
    </div>
  )
}

// ---------- 表格编辑 ----------
function TableEdit({ data, onChange }: { data: TableData; onChange: (d: BlockData) => void }) {
  const updateHeader = (i: number, value: string) => {
    const headers = [...data.headers]
    headers[i] = value
    onChange({ ...data, headers })
  }
  const updateCell = (rowIdx: number, colIdx: number, value: string) => {
    const rows = data.rows.map(r => [...r])
    rows[rowIdx][colIdx] = value
    onChange({ ...data, rows })
  }
  const addRow = () => onChange({ ...data, rows: [...data.rows, data.headers.map(() => '')] })
  const addCol = () => onChange({ ...data, headers: [...data.headers, ''], rows: data.rows.map(r => [...r, '']) })
  const removeRow = (i: number) => onChange({ ...data, rows: data.rows.filter((_, idx) => idx !== i) })
  const removeCol = (i: number) => onChange({ ...data, headers: data.headers.filter((_, idx) => idx !== i), rows: data.rows.map(r => r.filter((_, idx) => idx !== i)) })

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr>
            {data.headers.map((h, i) => (
              <th key={i} className="border border-gray-200 p-1">
                <div className="flex items-center gap-1">
                  <input value={h} onChange={(e) => updateHeader(i, e.target.value)} className="w-full px-1 py-0.5 bg-sakura-50 rounded text-xs outline-none" />
                  <button onClick={() => removeCol(i)} className="text-gray-300 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci} className="border border-gray-200 p-1">
                  <input value={cell} onChange={(e) => updateCell(ri, ci, e.target.value)} className="w-full px-1 py-0.5 bg-white rounded text-xs outline-none" />
                </td>
              ))}
              <td className="border-0 p-1">
                <button onClick={() => removeRow(ri)} className="text-gray-300 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex gap-2 mt-2">
        <button onClick={addRow} className="flex items-center gap-1 text-xs text-sakura-500"><Plus className="w-3 h-3" /> 添加行</button>
        <button onClick={addCol} className="flex items-center gap-1 text-xs text-sakura-500"><Plus className="w-3 h-3" /> 添加列</button>
      </div>
    </div>
  )
}

// ---------- 块类型中文标签 ----------
function blockLabel(type: string): string {
  const labels: Record<string, string> = {
    paragraph: '段落', heading: '标题', image: '图片', code: '代码',
    quote: '引用', list: '列表', divider: '分割线', callout: '提示框', table: '表格',
  }
  return labels[type] ?? type
}