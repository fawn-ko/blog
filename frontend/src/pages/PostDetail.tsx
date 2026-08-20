// ===========================================================================
// 文章详情页 — 渲染 HTML 内容、评论区
// ===========================================================================
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query' // React Query 钩子
import { useState } from 'react' // useState 状态钩子
import { useParams, Link } from 'react-router-dom' // 路由参数与链接组件
import { Eye, Heart, Calendar, ArrowLeft, Send } from 'lucide-react' // 图标组件
import toast from 'react-hot-toast' // Toast 提示库
import { getPost, getCategories } from '@/api/posts' // 文章相关 API
import api from '@/api/client' // HTTP 客户端
import { useAuthStore } from '@/store/auth' // 认证状态管理
import { formatDate, formatNumber, sanitizeHtml } from '@/lib/utils' // 工具函数(新增 sanitizeHtml 做前端二次 XSS 防护)

export default function PostDetail() {
  const { slug } = useParams() // 从路由获取文章 slug
  const queryClient = useQueryClient() // 获取查询客户端,用于手动刷新缓存
  const { isAuthenticated } = useAuthStore() // 获取当前登录状态
  const [commentText, setCommentText] = useState('') // 评论输入框文本状态

  // 查询文章详情(根据 slug 获取完整文章信息)
  const { data: post, isLoading } = useQuery({
    queryKey: ['post', slug], // 查询缓存键
    queryFn: () => getPost(slug!), // 请求文章详情,slug 已通过 enabled 保证非空
    enabled: !!slug, // 仅在 slug 存在时才执行查询
  })

  // 发表评论(POST 请求到 /posts/:id/comments)
  const commentMutation = useMutation({
    mutationFn: (content: string) =>
      api.post(`/posts/${post!.id}/comments`, { content }), // 发送评论请求
    onSuccess: () => {
      toast.success('评论成功!') // 成功提示
      setCommentText('') // 清空输入框
      queryClient.invalidateQueries({ queryKey: ['comments', post!.id] }) // 刷新评论列表
    },
    onError: () => {
      toast.error('评论失败,请先登录') // 失败提示
    },
  })

  // 查询评论列表
  const { data: comments = [] } = useQuery({
    queryKey: ['comments', post?.id], // 评论缓存键,依赖文章ID
    queryFn: () => api.get(`/posts/${post!.id}/comments`), // 获取评论列表
    enabled: !!post, // 仅在文章加载完成后才查询
  })

  // 加载中状态
  if (isLoading) {
    return (
      <div className="card p-8 animate-pulse">
        <div className="h-8 bg-sakura-50 rounded w-2/3 mb-4" /> {/* 标题骨架 */}
        <div className="h-4 bg-sakura-50 rounded w-1/3 mb-8" /> {/* 元信息骨架 */}
        <div className="space-y-3">
          {/* 正文骨架:10行占位 */}
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-4 bg-sakura-50 rounded" />
          ))}
        </div>
      </div>
    )
  }

  // 文章不存在(404)
  if (!post) {
    return (
      <div className="text-center py-20">
        <div className="text-6xl mb-4">🔍</div>
        <p className="text-gray-400 mb-4">文章不存在</p>
        <Link to="/" className="btn-primary">返回首页</Link>
      </div>
    )
  }

  return (
    <article className="max-w-3xl mx-auto space-y-6">
      {/* ---------- 返回按钮 ---------- */}
      <Link to="/" className="inline-flex items-center gap-1 text-sakura-500 hover:text-sakura-600 transition">
        <ArrowLeft className="w-4 h-4" /> 返回首页
      </Link>

      {/* ---------- 文章头部 ---------- */}
      <header className="card p-8">
        {/* 分类标签(条件渲染:有分类时显示) */}
        {post.categories.length > 0 && (
          <div className="flex gap-2 mb-3">
            {/* 遍历渲染分类链接 */}
            {post.categories.map(cat => (
              <Link key={cat.id} to={`/category/${cat.slug}`} className="badge hover:bg-sakura-100">
                {cat.name}
              </Link>
            ))}
          </div>
        )}

        {/* 文章标题 */}
        <h1 className="text-3xl font-bold text-gray-800 mb-4">{post.title}</h1>

        {/* 元信息:创建时间、阅读量、点赞数 */}
        <div className="flex items-center gap-4 text-sm text-gray-400 pb-4 border-b border-sakura-50">
          <span className="flex items-center gap-1">
            <Calendar className="w-4 h-4" /> {formatDate(post.created_at)}
          </span>
          <span className="flex items-center gap-1">
            <Eye className="w-4 h-4" /> {formatNumber(post.views)} 阅读
          </span>
          <span className="flex items-center gap-1">
            <Heart className="w-4 h-4" /> {formatNumber(post.likes)} 点赞
          </span>
        </div>

        {/* 标签(条件渲染:有标签时显示) */}
        {post.tags.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {/* 遍历渲染标签链接 */}
            {post.tags.map(tag => (
              <Link key={tag.id} to={`/tag/${tag.slug}`} className="text-sm text-sky-500 hover:underline">
                #{tag.name}
              </Link>
            ))}
          </div>
        )}
      </header>

      {/* ---------- 文章正文(HTML 内容) ---------- */}
      <div
        className="card p-8 prose-anime max-w-none block-content" // 应用文章样式类
        // 【安全加固:二次 XSS 净化】后端已用 bleach 净化,前端再用 sanitizeHtml 白名单过滤双层防御
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.content_html) }}
      />

      {/* ---------- 块编辑器内联样式(支持9种内容块的CSS排版) ---------- */}
      <style>{`
        .block-content p { margin: 0.75em 0; line-height: 1.8; }
        .block-content h1 { font-size: 1.75rem; font-weight: 700; margin: 1em 0 0.5em; }
        .block-content h2 { font-size: 1.4rem; font-weight: 700; margin: 1em 0 0.5em; }
        .block-content h3 { font-size: 1.2rem; font-weight: 600; margin: 0.8em 0 0.4em; }
        .block-content img { max-width: 100%; border-radius: 8px; margin: 1em 0; }
        .block-content figcaption { text-align: center; font-size: 0.875rem; color: #9ca3af; margin-top: 0.5em; }
        .block-content pre { background: #1e293b; color: #e2e8f0; padding: 1rem; border-radius: 8px; overflow-x: auto; margin: 1em 0; }
        .block-content code { font-family: 'Fira Code', monospace; font-size: 0.875rem; }
        .block-content .inline-code { background: #f1f5f9; padding: 0.125em 0.375em; border-radius: 4px; font-size: 0.875em; color: #db2777; }
        .block-content blockquote { border-left: 4px solid #ec4899; padding-left: 1rem; margin: 1em 0; color: #6b7280; font-style: italic; }
        .block-content ul, .block-content ol { padding-left: 1.5em; margin: 0.75em 0; line-height: 1.8; }
        .block-content li { margin: 0.25em 0; }
        .block-content hr { border: none; border-top: 2px solid #e5e7eb; margin: 1.5em 0; }
        .block-content table { width: 100%; border-collapse: collapse; margin: 1em 0; }
        .block-content th, .block-content td { border: 1px solid #e5e7eb; padding: 0.5em 0.75em; text-align: left; }
        .block-content th { background: #fdf2f8; font-weight: 600; }
        .block-content a { color: #ec4899; text-decoration: underline; }
        .block-content strong { font-weight: 700; }
        .block-content em { font-style: italic; }
        .block-content figure { margin: 1em 0; }
        .block-content .block-callout { padding: 0.75rem 1rem; border-radius: 8px; margin: 1em 0; }
        .block-content .block-callout-title { font-weight: 600; margin-bottom: 0.25em; }
        .block-content .block-callout-body { line-height: 1.6; }
      `}</style>

      {/* ---------- 评论区 ---------- */}
      <section className="card p-8">
        <h3 className="text-xl font-bold text-gray-800 mb-6">
          💬 评论 {comments.length > 0 && `(${comments.length})`}
        </h3>

        {/* 评论输入区(条件渲染:已登录显示输入框,未登录显示登录提示) */}
        {isAuthenticated ? (
          <div className="mb-6">
            <textarea
              value={commentText} // 评论内容绑定状态
              onChange={(e) => setCommentText(e.target.value)} // 输入事件更新状态
              placeholder="写下你的评论..."
              className="input-anime min-h-[100px] resize-none mb-2"
            />
            <button
              onClick={() => commentText.trim() && commentMutation.mutate(commentText)} // 点击发表:非空时触发提交
              disabled={!commentText.trim() || commentMutation.isPending} // 空内容或提交中时禁用
              className="btn-primary flex items-center gap-2"
            >
              <Send className="w-4 h-4" /> 发表评论
            </button>
          </div>
        ) : (
          // 未登录提示
          <div className="bg-sakura-50/50 rounded-xl p-4 text-center text-gray-500 mb-6">
            <Link to="/login" className="text-sakura-500 hover:underline">登录</Link> 后参与评论
          </div>
        )}

        {/* 评论列表 */}
        <div className="space-y-4">
          {/* 遍历渲染每条评论 */}
          {comments.map((comment: any) => (
            <div key={comment.id} className="bg-sakura-50/30 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                {/* 用户头像(取昵称首字母) */}
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-sakura-400 to-sakura-500
                                flex items-center justify-center text-white text-sm">
                  {comment.user?.nickname?.[0] || '?'}
                </div>
                <span className="font-medium text-gray-700">
                  {comment.user?.nickname || '匿名用户'}
                </span>
                <span className="text-xs text-gray-400">
                  {formatDate(comment.created_at)}
                </span>
              </div>
              <p className="text-gray-600 text-sm pl-10">{comment.content}</p>

              {/* 子回复(条件渲染:有回复时显示嵌套列表) */}
              {comment.replies?.length > 0 && (
                <div className="pl-10 mt-3 space-y-3 border-l-2 border-sakura-100">
                  {comment.replies.map((reply: any) => (
                    <div key={reply.id} className="bg-white/60 rounded-lg p-3">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-gray-700 text-sm">
                          {reply.user?.nickname || '匿名'}
                        </span>
                        <span className="text-xs text-gray-400">
                          {formatDate(reply.created_at)}
                        </span>
                      </div>
                      <p className="text-gray-600 text-sm">{reply.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </article>
  )
}