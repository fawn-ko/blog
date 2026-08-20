// ===========================================================================
// 分类管理 — 列表/新建/删除
// 后端 POST /categories 用查询参数(非JSON body),需用 params 传递
// ===========================================================================
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, FolderTree } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '@/api/client'
import { getCategories, type Category } from '@/api/posts'

// ---------- API: 创建分类(查询参数形式) ----------
async function createCategory(name: string, description?: string): Promise<Category> {
  return api.post('/categories', null, { params: { name, description } })
}

// ---------- API: 删除分类 ----------
async function deleteCategory(id: number): Promise<void> {
  await api.delete(`/categories/${id}`)
}

export default function CategoryManager() {
  const queryClient = useQueryClient()
  // 新建表单状态
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')

  // ---------- 查询分类列表 ----------
  const { data: categories = [], isLoading } = useQuery({
    queryKey: ['categories'],
    queryFn: getCategories,
  })

  // ---------- 创建分类 ----------
  const createMutation = useMutation({
    mutationFn: ({ name, description }: { name: string; description?: string }) =>
      createCategory(name, description),
    onSuccess: () => {
      toast.success('分类已创建')
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      setNewName('')
      setNewDesc('')
    },
  })

  // ---------- 删除分类 ----------
  const deleteMutation = useMutation({
    mutationFn: deleteCategory,
    onSuccess: () => {
      toast.success('分类已删除')
      queryClient.invalidateQueries({ queryKey: ['categories'] })
    },
  })

  // ---------- 提交新建 ----------
  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) {
      toast.error('分类名称不能为空')
      return
    }
    createMutation.mutate({ name: newName.trim(), description: newDesc.trim() || undefined })
  }

  // ---------- 删除 ----------
  const handleDelete = (id: number, name: string) => {
    if (confirm(`确定删除分类「${name}」吗?关联文章的分类关联将被解除`)) {
      deleteMutation.mutate(id)
    }
  }

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div>
        <h1 className="text-2xl font-bold text-gray-800">🌳 分类管理</h1>
        <p className="text-sm text-gray-400 mt-1">管理文章分类 · 删除分类会解除与文章的关联</p>
      </div>

      {/* ---------- 新建分类表单 ---------- */}
      <form onSubmit={handleCreate} className="card p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-40">
          <label className="text-xs text-gray-400 block mb-1">分类名称 *</label>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="如:技术分享"
            className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
          />
        </div>
        <div className="flex-1 min-w-40">
          <label className="text-xs text-gray-400 block mb-1">描述(可选)</label>
          <input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="分类描述"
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

      {/* ---------- 分类列表 ---------- */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-400">加载中...</div>
        ) : categories.length === 0 ? (
          <div className="p-8 text-center text-gray-400">
            <FolderTree className="w-12 h-12 mx-auto mb-2 text-gray-300" />
            暂无分类
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-sakura-50/50 text-gray-600 text-sm">
              <tr>
                <th className="text-left p-4">名称</th>
                <th className="text-left p-4 hidden md:table-cell">标识(slug)</th>
                <th className="text-left p-4 hidden md:table-cell">描述</th>
                <th className="text-center p-4">操作</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat.id} className="border-t border-sakura-50 hover:bg-sakura-50/30 transition">
                  <td className="p-4 font-medium text-gray-800">{cat.name}</td>
                  <td className="p-4 text-gray-400 text-sm font-mono hidden md:table-cell">{cat.slug}</td>
                  <td className="p-4 text-gray-500 text-sm hidden md:table-cell">
                    {/* Category 类型可能没有 description,用可选链 */}
                    {(cat as Category & { description?: string }).description ?? '-'}
                  </td>
                  <td className="p-4 text-center">
                    <button
                      onClick={() => handleDelete(cat.id, cat.name)}
                      className="p-2 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition inline-flex"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
