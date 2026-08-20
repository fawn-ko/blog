// ===========================================================================
// 首页 — 轮播图 + 文章列表(分页、分类筛选、搜索)
// ===========================================================================
import { useQuery } from '@tanstack/react-query' // 引入 React Query 数据请求钩子
import { useState } from 'react' // 引入 useState 状态管理钩子
import { Link, useParams, useSearchParams } from 'react-router-dom' // 引入路由组件与参数钩子
import { Eye, Heart, Calendar, ChevronLeft, ChevronRight } from 'lucide-react' // 引入图标组件
import { getPosts, type PostListItem } from '@/api/posts' // 引入文章 API 接口与类型
import { formatDate, formatNumber, cn } from '@/lib/utils' // 引入工具函数
import Carousel, { type CarouselSlide } from '@/components/common/Carousel' // 引入轮播图组件

// ---------- 首页轮播图配置(使用文字生成图片 URL) ----------
const HOME_SLIDES: CarouselSlide[] = [
  {
    image: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=anime%20style%20blog%20banner%20cherry%20blossom%20pink%20sakura%20petals%20falling%20sky%20blue%20soft%20pastel&image_size=landscape_16_9', // 轮播图1:樱花欢迎图
    title: '🌸 欢迎来到 Kawaii Blog', // 轮播图1标题
    description: '记录技术与生活的二次元空间 · 分享你的热爱', // 轮播图1描述
    link: '/category/all', // 轮播图1跳转链接
    cta: '开始阅读', // 轮播图1按钮文案
  },
  {
    image: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=anime%20girl%20reading%20book%20sci-fi%20lab%20coat%20purple%20pink%20hair%20steinsgate%20style&image_size=landscape_16_9', // 轮播图2:技术分享图
    title: '🚀 技术分享与二次元文化', // 轮播图2标题
    description: '从编程到动漫 · 探索有趣的技术实践与生活感悟', // 轮播图2描述
    link: '/category/technology', // 轮播图2跳转链接
    cta: '技术分类', // 轮播图2按钮文案
  },
]

export default function Home() {
  const { slug: categorySlug } = useParams() // 从路由获取分类 slug 参数
  const [searchParams] = useSearchParams() // 获取 URL 查询参数
  const keyword = searchParams.get('keyword') || '' // 从 URL 提取搜索关键词
  const [page, setPage] = useState(1) // 当前页码状态,初始为第1页

  // 查询文章列表(带分页、分类、搜索参数)
  const { data, isLoading } = useQuery({
    queryKey: ['posts', page, categorySlug, keyword], // 查询缓存键,用于自动去重与刷新
    queryFn: () => getPosts({ // 执行文章列表请求
      page, // 当前页码
      page_size: 9, // 每页显示9篇文章
      category: categorySlug && categorySlug !== 'all' ? categorySlug : undefined, // 分类筛选(排除"all"和空值)
      keyword: keyword || undefined, // 关键词搜索
    }),
  })

  const posts = data?.items || [] // 从响应中提取文章列表,默认为空数组
  const totalPages = data?.total_pages || 1 // 获取总页数,默认为1

  return (
    <div className="space-y-8">
      {/* ---------- 轮播图 ---------- */}
      {/* 条件渲染:仅在无关键词搜索且未指定分类(或分类为all)时显示轮播图 */}
      {!keyword && (!categorySlug || categorySlug === 'all') && (
        <Carousel slides={HOME_SLIDES} interval={4500} height="h-60 md:h-80 lg:h-96" />
      )}

      {/* ---------- 页面标题 ---------- */}
      <div className="text-center py-4 animate-fade-in">
        {/* 根据当前上下文(搜索/分类/默认)动态显示标题 */}
        <h1 className="text-3xl md:text-4xl font-cute text-sakura-500 mb-2">
          {keyword ? `🔍 搜索: ${keyword}` : categorySlug && categorySlug !== 'all' ? `📚 分类: ${categorySlug}` : '🌸 最新文章'}
        </h1>
        <p className="text-slate-300 text-sm">
          {keyword ? '共找到相关文章' : '记录技术与生活的二次元空间'}
        </p>
      </div>

      {/* ---------- 文章卡片网格 ---------- */}
      {/* 加载状态:显示骨架屏 */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* 遍历生成6个骨架卡片占位 */}
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="card p-4 animate-pulse">
              <div className="h-36 bg-sakura-50 rounded-xl mb-3" /> {/* 骨架封面区 */}
              <div className="h-4 bg-sakura-50 rounded w-3/4 mb-2" /> {/* 骨架标题区 */}
              <div className="h-3 bg-sakura-50 rounded w-full mb-1" /> {/* 骨架摘要行1 */}
              <div className="h-3 bg-sakura-50 rounded w-2/3" /> {/* 骨架摘要行2 */}
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        // 空状态:无文章时显示
        <div className="text-center py-20">
          <div className="text-6xl mb-4">🍂</div>
          <p className="text-slate-400">暂无文章</p>
        </div>
      ) : (
        // 文章列表:网格布局,响应式1~3列
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* 遍历渲染每篇文章的卡片 */}
          {posts.map((post: PostListItem) => (
            <Link
              key={post.id} // 使用文章ID作为列表key
              to={`/post/${post.slug}`} // 点击跳转文章详情页
              className="card overflow-hidden group hover:shadow-glow transition-all duration-300 hover:-translate-y-1" // 卡片样式:悬停上浮+发光
            >
              {/* 封面图区域(条件渲染:有封面显示图片,无封面显示占位) */}
              {post.cover ? (
                <div className="h-36 sm:h-44 overflow-hidden bg-sakura-50">
                  <img
                    src={post.cover} // 封面图地址
                    alt={post.title} // 无障碍替代文本
                    loading="lazy" // 懒加载优化
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" // 悬停放大效果
                  />
                </div>
              ) : (
                // 无封面时的渐变背景占位
                <div className="h-36 sm:h-44 bg-gradient-to-br from-sakura-100 to-sky-400/30 flex items-center justify-center text-5xl">
                  📝
                </div>
              )}

              {/* 内容区 */}
              <div className="p-4">
                {/* 分类标签(条件渲染:有分类时显示) */}
                {post.categories.length > 0 && (
                  <div className="flex gap-2 mb-2 flex-wrap">
                    {post.categories.slice(0, 3).map(cat => (
                      <span key={cat.id} className="badge">{cat.name}</span>
                    ))}
                  </div>
                )}

                {/* 文章标题(两行省略) */}
                <h2 className="text-base sm:text-lg font-bold text-gray-800 group-hover:text-sakura-500 transition mb-2 line-clamp-2">
                  {post.title}
                </h2>

                {/* 摘要(条件渲染:有摘要时显示,两行省略) */}
                {post.summary && (
                  <p className="text-xs sm:text-sm text-gray-500 line-clamp-2 mb-3">{post.summary}</p>
                )}

                {/* 标签(条件渲染:有标签时显示) */}
                {post.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-3">
                    {post.tags.slice(0, 3).map(tag => (
                      <span key={tag.id} className="text-xs text-sky-500">#{tag.name}</span>
                    ))}
                  </div>
                )}

                {/* 底部统计信息:日期、浏览量、点赞数 */}
                <div className="flex items-center justify-between text-xs text-gray-400 pt-2 border-t border-sakura-50">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> {formatDate(post.created_at)} {/* 格式化创建日期 */}
                  </span>
                  <div className="flex items-center gap-2 sm:gap-3">
                    <span className="flex items-center gap-1">
                      <Eye className="w-3 h-3" /> {formatNumber(post.views)} {/* 格式化浏览量 */}
                    </span>
                    <span className="flex items-center gap-1">
                      <Heart className="w-3 h-3" /> {formatNumber(post.likes)} {/* 格式化点赞数 */}
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* ---------- 分页 ---------- */}
      {/* 条件渲染:总页数大于1时才显示分页 */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-4">
          {/* 上一页按钮 */}
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))} // 点击页码减1,最小为1
            disabled={page === 1} // 第1页时禁用
            className="p-2 rounded-full hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent transition"
          >
            <ChevronLeft className="w-5 h-5 text-sakura-400" />
          </button>

          {/* 页码按钮(遍历生成所有页码) */}
          {Array.from({ length: totalPages }).map((_, i) => (
            <button
              key={i}
              onClick={() => setPage(i + 1)} // 点击跳转到对应页
              className={cn(
                'w-9 h-9 rounded-full font-medium transition text-sm',
                page === i + 1
                  ? 'bg-sakura-500 text-white shadow-glow' // 当前页高亮
                  : 'hover:bg-white/10 text-slate-300' // 其他页默认样式
              )}
            >
              {i + 1}
            </button>
          ))}

          {/* 下一页按钮 */}
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))} // 点击页码加1,最大为总页数
            disabled={page === totalPages} // 最后一页时禁用
            className="p-2 rounded-full hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent transition"
          >
            <ChevronRight className="w-5 h-5 text-sakura-400" />
          </button>
        </div>
      )}
    </div>
  )
}