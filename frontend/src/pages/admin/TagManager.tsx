// ===========================================================================
// 标签管理 — 列表/新建/删除
// 后端 POST /tags 用查询参数(非JSON body),需用 params 传递
// ===========================================================================
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, Tag as TagIcon } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '@/api/client'
import { getTags, type Tag } from '@/api/posts'

// ---------- API: 创建标签(查询参数形式) ----------
async function createTag(name: string): Promise<Tag> {
  return api.post('/tags', null, { params: { name } })
}

// ---------- API: 删除标签 ----------
async function deleteTag(id: number): Promise<void> {
  await api.delete(`/tags/${id}`)
}

export default function TagManager() {
  const queryClient = useQueryClient()
  // 新建标签名称
  const [newName, setNewName] = useState('')

  // ---------- 查询标签列表 ----------
  const { data: tags = [], isLoading } = useQuery({
    queryKey: ['tags'],
    queryFn: getTags,
  })

  // ---------- 创建标签 ----------
  const createMutation = useMutation({
    mutationFn: (name: string) => createTag(name),
    onSuccess: () => {
      toast.success('标签已创建')
      queryClient.invalidateQueries({ queryKey: ['tags'] })
      setNewName('')
    },
  })

  // ---------- 删除标签 ----------
  const deleteMutation = useMutation({
    mutationFn: deleteTag,
    onSuccess: () => {
      toast.success('标签已删除')
      queryClient.invalidateQueries({ queryKey: ['tags'] })
    },
  })

  // ---------- 提交新建 ----------
  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) {
      toast.error('标签名称不能为空')
      return
    }
    createMutation.mutate(newName.trim())
  }

  // ---------- 删除 ----------
  const handleDelete = (id: number, name: string) => {
    if (confirm(`确定删除标签「${name}」吗?`)) {
      deleteMutation.mutate(id)
    }
  }

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div>
        <h1 className="text-2xl font-bold text-gray-800">🏷️ 标签管理</h1>
        <p className="text-sm text-gray-400 mt-1">管理文章标签 · 标签用于文章归类与搜索</p>
      </div>

      {/* ---------- 新建标签表单 ---------- */}
      <form onSubmit={handleCreate} className="card p-4 flex items-end gap-3">
        <div className="flex-1">
          <label className="text-xs text-gray-400 block mb-1">标签名称 *</label>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="如:React"
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
          />
        </div>
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="btn-primary flex items-center gap-2 disabled:opacity-40"
        >
          <Plus className="w-4 h-4" /> {createMutation.isPending ? '创建中...' : '新建'}
        </button>
      </form>

      {/* ---------- 标签列表(卡片网格) ---------- */}
      <div className="card p-6">
        {isLoading ? (
          <div className="text-center text-gray-400 py-8">加载中...</div>
        ) : tags.length === 0 ? (
          <div className="text-center text-gray-400 py-8">
            <TagIcon className="w-12 h-12 mx-auto mb-2 text-gray-300" />
            暂无标签
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <div
                key={tag.id}
                className="group flex items-center gap-2 px-3 py-1.5 bg-sakura-50/50 rounded-full text-sm hover:bg-sakura-100 transition"
              >
                <span className="text-sakura-600">{tag.name}</span>
                <span className="text-xs text-gray-400 font-mono">{tag.slug}</span>
                <button
                  onClick={() => handleDelete(tag.id, tag.name)}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded-full hover:bg-red-100 text-gray-400 hover:text-red-500 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
