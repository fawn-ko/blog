// ===========================================================================
// 文章管理 — 列表、删除、跳转编辑
// ===========================================================================
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query' // React Query 钩子
import { Link } from 'react-router-dom' // 路由链接组件
import { Edit3, Trash2, Plus, Eye } from 'lucide-react' // 图标组件
import toast from 'react-hot-toast' // Toast 提示
import { getPosts, deletePost, type PostListItem } from '@/api/posts' // 文章 API
import { formatDate, formatNumber } from '@/lib/utils' // 工具函数

export default function PostManager() {
  const queryClient = useQueryClient() // 获取查询客户端,用于缓存管理

  // 查询所有文章(包括草稿),每页50条
  const { data, isLoading } = useQuery({
    queryKey: ['admin-posts'], // 管理端文章列表缓存键
    queryFn: () => getPosts({ page: 1, page_size: 50 }), // 获取文章列表
  })

  // 删除文章(调用 deletePost API)
  const deleteMutation = useMutation({
    mutationFn: deletePost, // 删除指定 ID 的文章
    onSuccess: () => {
      toast.success('删除成功')
      queryClient.invalidateQueries({ queryKey: ['admin-posts'] }) // 刷新列表缓存
    },
  })

  // 删除确认处理
  const handleDelete = (id: number, title: string) => {
    if (confirm(`确定删除「${title}」吗?`)) {
      deleteMutation.mutate(id) // 触发删除 mutation
    }
  }

  const posts = data?.items || [] // 提取文章列表,默认为空数组

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">📝 文章管理</h1>
        <Link to="/admin/posts/new" className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> 新建
        </Link>
      </div>

      {/* ---------- 文章表格 ---------- */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-400">加载中...</div>
        ) : posts.length === 0 ? (
          // 空状态
          <div className="p-8 text-center text-gray-400">
            <div className="text-4xl mb-2">📝</div>
            暂无文章
          </div>
        ) : (
          // 文章列表表格
          <table className="w-full">
            <thead className="bg-sakura-50/50 text-gray-600 text-sm">
              <tr>
                <th className="text-left p-4">标题</th>
                <th className="text-center p-4 hidden md:table-cell">浏览</th>
                <th className="text-center p-4 hidden md:table-cell">日期</th>
                <th className="text-center p-4">操作</th>
              </tr>
            </thead>
            <tbody>
              {/* 遍历渲染每篇文章的表格行 */}
              {posts.map((post: PostListItem) => (
                <tr key={post.id} className="border-t border-sakura-50 hover:bg-sakura-50/30 transition">
                  <td className="p-4">
                    <Link to={`/post/${post.slug}`} className="font-medium text-gray-800 hover:text-sakura-500">
                      {post.title}
                    </Link>
                    {/* 分类标签(条件渲染) */}
                    {post.categories.length > 0 && (
                      <div className="flex gap-1 mt-1">
                        {post.categories.map(c => (
                          <span key={c.id} className="text-xs text-sakura-400">{c.name}</span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-center text-gray-400 hidden md:table-cell">
                    {formatNumber(post.views)}
                  </td>
                  <td className="p-4 text-center text-gray-400 text-sm hidden md:table-cell">
                    {formatDate(post.created_at)}
                  </td>
                  <td className="p-4">
                    <div className="flex items-center justify-center gap-2">
                      {/* 查看:跳转前台详情页 */}
                      <Link to={`/post/${post.slug}`} className="p-2 rounded-lg hover:bg-sakura-50 text-gray-400 hover:text-sky-500 transition">
                        <Eye className="w-4 h-4" />
                      </Link>
                      {/* 编辑:跳转编辑页 */}
                      <Link to={`/admin/posts/${post.id}/edit`} className="p-2 rounded-lg hover:bg-sakura-50 text-gray-400 hover:text-sakura-500 transition">
                        <Edit3 className="w-4 h-4" />
                      </Link>
                      {/* 删除:触发删除 mutation */}
                      <button
                        onClick={() => handleDelete(post.id, post.title)}
                        className="p-2 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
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