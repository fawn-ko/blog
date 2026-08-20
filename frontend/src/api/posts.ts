// ===========================================================================
// 文章 API — 列表/详情/创建/更新/删除
// ===========================================================================
import api from './client'                                      // HTTP 客户端实例

// ---------- 类型定义 ----------
export interface PostListItem {
  id: number                                                    // 文章 ID
  title: string                                                  // 标题
  slug: string                                                   // URL 友好标识
  summary: string | null                                         // 摘要
  cover: string | null                                           // 封面图 URL
  views: number                                                  // 浏览量
  likes: number                                                  // 点赞数
  author_id: number                                              // 作者 ID
  created_at: string                                             // 创建时间
  categories: Category[]                                         // 所属分类
  tags: Tag[]                                                    // 所属标签
}

export interface PostDetail extends PostListItem {
  content: string                                                // 内容(JSON 块序列化字符串)
  content_html: string | null                                    // 渲染后的 HTML
  status: string                                                // 状态(draft/published)
  is_pinned: boolean                                            // 是否置顶
  updated_at: string                                             // 更新时间
}

export interface PaginatedPosts {
  items: PostListItem[]                                         // 文章列表
  total: number                                                  // 总数
  page: number                                                   // 当前页
  page_size: number                                             // 每页数量
  total_pages: number                                           // 总页数
}

export interface Category {
  id: number                                                    // 分类 ID
  name: string                                                  // 分类名
  slug: string                                                   // URL 标识
}

export interface Tag {
  id: number                                                    // 标签 ID
  name: string                                                  // 标签名
  slug: string                                                   // URL 标识
}

export interface PostCreateParams {
  title: string                                                  // 标题
  slug?: string                                                   // URL 标识(可选,自动生成)
  summary?: string                                               // 摘要
  content: string                                                // 内容(JSON 块)
  cover?: string                                                 // 封面图
  status: 'draft' | 'published'                                 // 状态
  category_ids?: number[]                                        // 分类 ID 列表
  tag_ids?: number[]                                             // 标签 ID 列表
}

// ---------- 查询参数 ----------
export interface PostQuery {
  page?: number                                                  // 页码
  page_size?: number                                            // 每页数量
  category?: string                                              // 分类 slug
  tag?: string                                                   // 标签 slug
  keyword?: string                                              // 搜索关键词
}

// ---------- API 方法 ----------

/** 获取文章列表(分页) — GET /api/posts */
export async function getPosts(query: PostQuery = {}): Promise<PaginatedPosts> {
  return api.get('/posts', { params: query })
}

/** 获取文章详情 — GET /api/posts/:slug */
export async function getPost(slug: string): Promise<PostDetail> {
  return api.get(`/posts/${slug}`)
}

/** 按 ID 获取文章完整数据(编辑器加载用) — GET /api/admin/posts/:id */
export async function getPostById(id: number): Promise<PostDetail> {
  return api.get(`/admin/posts/${id}`)
}

/** 创建文章(管理员) — POST /api/posts */
export async function createPost(params: PostCreateParams): Promise<PostDetail> {
  return api.post('/posts', params)
}

/** 更新文章(管理员) — PUT /api/posts/:id */
export async function updatePost(id: number, params: Partial<PostCreateParams>): Promise<PostDetail> {
  return api.put(`/posts/${id}`, params)
}

/** 删除文章(管理员) — DELETE /api/posts/:id */
export async function deletePost(id: number): Promise<void> {
  await api.delete(`/posts/${id}`)
}

/** 获取分类列表 — GET /api/categories */
export async function getCategories(): Promise<Category[]> {
  return api.get('/categories')
}

/** 获取标签列表 — GET /api/tags */
export async function getTags(): Promise<Tag[]> {
  return api.get('/tags')
}

/** 上传图片 — POST /api/upload/image,使用 multipart/form-data */
export async function uploadImage(file: File) {
  const formData = new FormData()
  formData.append('file', file)                                  // 添加文件字段
  return api.post('/upload/image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}