// ===========================================================================
// 块编辑器主组件 — WordPress Gutenberg 风格的可视化块编辑器
// 功能:
//   - 块的增删改查 + 拖拽排序(HTML5 Drag & Drop)
//   - 编辑/预览模式切换
//   - 块添加菜单(从注册中心获取所有可用块类型)
//   - 图片上传支持(通过 onUploadImage 回调)
// ===========================================================================
import { useState, useRef, useCallback } from 'react'             // React hooks
import { Eye, Edit3, Plus, X } from 'lucide-react'              // 图标组件
import type { Block, BlockData, BlockType } from './types'       // 类型定义
import {
  getRegisteredBlocks, generateBlockId, createDefaultBlockData, // 注册中心 API
} from './blockRegistry'
import BlockRenderer from './BlockRenderer'                     // 块渲染器

// ---------- Props ----------
interface BlockEditorProps {
  blocks: Block[]                                                // 块数组(受控组件)
  onChange: (blocks: Block[]) => void                            // 块变更回调
  onUploadImage?: (file: File) => Promise<string>                // 图片上传回调(返回图片URL)
}

// 块编辑器主组件
export default function BlockEditor({ blocks, onChange, onUploadImage }: BlockEditorProps) {
  // ---------- 状态 ----------
  const [isEditing, setIsEditing] = useState(true)              // 编辑/预览模式
  const [showAddMenu, setShowAddMenu] = useState<number | null>(null) // 显示添加菜单的位置
  const [dragIndex, setDragIndex] = useState<number | null>(null)      // 正在拖拽的块索引
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null) // 拖拽悬停的块索引
  const dragCounter = useRef(0)                                  // 拖拽计数器(用于样式切换)

  const registeredBlocks = getRegisteredBlocks()                // 获取所有已注册的块类型

  // ---------- 更新块数据(按 id 定位并更新 data) ----------
  const updateBlock = useCallback((id: string, data: BlockData) => {
    onChange(blocks.map((b) => (b.id === id ? { ...b, data } : b)))
  }, [blocks, onChange])

  // ---------- 删除块 ----------
  const deleteBlock = useCallback((id: string) => {
    onChange(blocks.filter((b) => b.id !== id))
  }, [blocks, onChange])

  // ---------- 上移块(与上一个交换位置) ----------
  const moveBlockUp = useCallback((id: string) => {
    const index = blocks.findIndex((b) => b.id === id)
    if (index <= 0) return
    const newBlocks = [...blocks]
    ;[newBlocks[index - 1], newBlocks[index]] = [newBlocks[index], newBlocks[index - 1]]
    onChange(newBlocks)
  }, [blocks, onChange])

  // ---------- 下移块(与下一个交换位置) ----------
  const moveBlockDown = useCallback((id: string) => {
    const index = blocks.findIndex((b) => b.id === id)
    if (index < 0 || index >= blocks.length - 1) return
    const newBlocks = [...blocks]
    ;[newBlocks[index], newBlocks[index + 1]] = [newBlocks[index + 1], newBlocks[index]]
    onChange(newBlocks)
  }, [blocks, onChange])

  // ---------- 复制块(在原位置后插入副本) ----------
  const duplicateBlock = useCallback((id: string) => {
    const index = blocks.findIndex((b) => b.id === id)
    if (index < 0) return
    const newBlock: Block = {
      ...blocks[index],
      id: generateBlockId(),                                     // 生成新 ID
      data: { ...blocks[index].data },                          // 深拷贝数据
    }
    const newBlocks = [...blocks]
    newBlocks.splice(index + 1, 0, newBlock)
    onChange(newBlocks)
  }, [blocks, onChange])

  // ---------- 添加块(在指定位置插入新块) ----------
  const addBlock = useCallback((type: BlockType, atIndex?: number) => {
    const newBlock: Block = {
      id: generateBlockId(),
      type,
      data: createDefaultBlockData(type),                       // 创建默认数据
    }
    if (atIndex === undefined || atIndex < 0 || atIndex >= blocks.length) {
      onChange([...blocks, newBlock])                           // 追加到末尾
    } else {
      const newBlocks = [...blocks]
      newBlocks.splice(atIndex + 1, 0, newBlock)                // 在指定位置后插入
      onChange(newBlocks)
    }
    setShowAddMenu(null)
  }, [blocks, onChange])

  // ---------- 拖拽排序 ----------
  const handleDragStart = (index: number) => {
    setDragIndex(index)
  }
  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    setDragOverIndex(index)
  }
  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault()
    if (dragIndex === null || dragIndex === dropIndex) {
      setDragIndex(null)
      setDragOverIndex(null)
      return
    }
    const newBlocks = [...blocks]
    const [moved] = newBlocks.splice(dragIndex, 1)              // 移除拖拽元素
    newBlocks.splice(dropIndex, 0, moved)                        // 在目标位置插入
    onChange(newBlocks)
    setDragIndex(null)
    setDragOverIndex(null)
  }
  const handleDragEnd = () => {
    setDragIndex(null)
    setDragOverIndex(null)
  }

  // ==================== 渲染 ====================
  return (
    <div className="block-editor">
      {/* ---------- 工具栏: 编辑/预览模式切换 ---------- */}
      <div className="flex items-center justify-between mb-4 p-3 bg-sakura-50/50 rounded-lg">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsEditing(true)}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm transition ${isEditing ? 'bg-sakura-500 text-white' : 'text-gray-500 hover:bg-white'}`}
          >
            <Edit3 className="w-4 h-4" /> 编辑
          </button>
          <button
            onClick={() => setIsEditing(false)}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm transition ${!isEditing ? 'bg-sakura-500 text-white' : 'text-gray-500 hover:bg-white'}`}
          >
            <Eye className="w-4 h-4" /> 预览
          </button>
        </div>
        <span className="text-xs text-gray-400">
          {isEditing ? '💡 拖拽块左侧手柄可重新排序 · 支持行内 Markdown(**粗体** *斜体* `代码`)' : '预览模式: 显示最终效果'}
        </span>
      </div>

      {/* ---------- 块列表 ---------- */}
      <div className="space-y-2">
        {blocks.length === 0 && isEditing && (
          <div className="text-center py-12 text-gray-400">
            <div className="text-4xl mb-2">📝</div>
            <p>点击下方按钮添加第一个内容块</p>
          </div>
        )}

        {blocks.map((block, index) => (
          <div key={block.id}>
            {/* 块容器(可拖拽) */}
            <div
              draggable={isEditing}
              onDragStart={() => handleDragStart(index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDrop={(e) => handleDrop(e, index)}
              onDragEnd={handleDragEnd}
              className={`transition-all ${
                dragIndex === index ? 'opacity-40' : ''
              } ${
                dragOverIndex === index && dragIndex !== null && dragIndex !== index
                  ? 'border-t-2 border-sakura-400'
                  : ''
              }`}
            >
              <BlockRenderer
                block={block}
                isEditing={isEditing}
                onChange={(data) => updateBlock(block.id, data)}
                onDelete={() => deleteBlock(block.id)}
                onMoveUp={() => moveBlockUp(block.id)}
                onMoveDown={() => moveBlockDown(block.id)}
                onDuplicate={() => duplicateBlock(block.id)}
                onUploadImage={onUploadImage}
              />
            </div>

            {/* 块间添加按钮(编辑模式) */}
            {isEditing && (
              <div className="relative h-6 flex items-center justify-center group">
                <button
                  onClick={() => setShowAddMenu(showAddMenu === index ? null : index)}
                  className="w-8 h-8 rounded-full bg-sakura-50 text-sakura-400 hover:bg-sakura-100 hover:text-sakura-500
                             flex items-center justify-center opacity-0 group-hover:opacity-100 transition shadow-sm"
                  title="添加块"
                >
                  {showAddMenu === index ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                </button>

                {/* 添加菜单: 显示所有可用块类型 */}
                {showAddMenu === index && (
                  <div className="absolute z-30 top-full mt-1 left-1/2 -translate-x-1/2 w-64 card p-2 shadow-lg">
                    <div className="grid grid-cols-3 gap-1">
                      {registeredBlocks.map((def) => (
                        <button
                          key={def.type}
                          onClick={() => addBlock(def.type, index)}
                          className="flex flex-col items-center gap-1 p-2 rounded-lg hover:bg-sakura-50 transition text-center"
                        >
                          <span className="text-xl">{def.icon}</span>
                          <span className="text-xs text-gray-600">{def.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* ---------- 底部添加按钮(编辑模式) ---------- */}
      {isEditing && (
        <div className="mt-4 flex justify-center">
          {showAddMenu === -1 ? (
            <div className="w-64 card p-2 shadow-lg">
              <div className="grid grid-cols-3 gap-1">
                {registeredBlocks.map((def) => (
                  <button
                    key={def.type}
                    onClick={() => addBlock(def.type)}
                    className="flex flex-col items-center gap-1 p-2 rounded-lg hover:bg-sakura-50 transition text-center"
                  >
                    <span className="text-xl">{def.icon}</span>
                    <span className="text-xs text-gray-600">{def.label}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={() => setShowAddMenu(null)}
                className="w-full mt-1 text-xs text-gray-400 hover:text-gray-600"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowAddMenu(-1)}
              className="flex items-center gap-2 px-4 py-2 bg-sakura-50 text-sakura-500 rounded-lg hover:bg-sakura-100 transition"
            >
              <Plus className="w-4 h-4" /> 添加内容块
            </button>
          )}
        </div>
      )}

      {/* ---------- 预览模式样式(内联 CSS) ---------- */}
      {!isEditing && (
        <style>{`
          .block-preview p { margin: 0.75em 0; line-height: 1.8; }
          .block-preview h1 { font-size: 1.75rem; font-weight: 700; margin: 1em 0 0.5em; }
          .block-preview h2 { font-size: 1.4rem; font-weight: 700; margin: 1em 0 0.5em; }
          .block-preview h3 { font-size: 1.2rem; font-weight: 600; margin: 0.8em 0 0.4em; }
          .block-preview img { max-width: 100%; border-radius: 8px; margin: 1em 0; }
          .block-preview figcaption { text-align: center; font-size: 0.875rem; color: #9ca3af; margin-top: 0.5em; }
          .block-preview pre { background: #1e293b; color: #e2e8f0; padding: 1rem; border-radius: 8px; overflow-x: auto; margin: 1em 0; }
          .block-preview code { font-family: 'Fira Code', monospace; font-size: 0.875rem; }
          .block-preview .inline-code { background: #f1f5f9; padding: 0.125em 0.375em; border-radius: 4px; font-size: 0.875em; }
          .block-preview blockquote { border-left: 4px solid #ec4899; padding-left: 1rem; margin: 1em 0; color: #6b7280; font-style: italic; }
          .block-preview ul, .block-preview ol { padding-left: 1.5em; margin: 0.75em 0; line-height: 1.8; }
          .block-preview li { margin: 0.25em 0; }
          .block-preview hr { border: none; border-top: 2px solid #e5e7eb; margin: 1.5em 0; }
          .block-preview table { width: 100%; border-collapse: collapse; margin: 1em 0; }
          .block-preview th, .block-preview td { border: 1px solid #e5e7eb; padding: 0.5em 0.75em; text-align: left; }
          .block-preview th { background: #fdf2f8; font-weight: 600; }
          .block-preview a { color: #ec4899; text-decoration: underline; }
          .block-preview strong { font-weight: 700; }
          .block-preview em { font-style: italic; }
          .block-preview .block-callout { padding: 0.75rem 1rem; border-radius: 8px; margin: 1em 0; }
          .block-preview .block-callout-title { font-weight: 600; margin-bottom: 0.25em; }
          .block-preview .block-callout-body { line-height: 1.6; }
        `}</style>
      )}
    </div>
  )
}