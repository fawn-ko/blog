// ===========================================================================
// 文章编辑器 — 块编辑器版(WordPress Gutenberg 风格)
// 功能: 块式可视化编辑 + 编辑/预览切换 + 图片上传 + 分类标签
// 向后兼容: 加载旧文章时自动将 Markdown 转为块
// ===========================================================================
import { useState, useEffect, useCallback } from 'react' // React 核心钩子
import { useNavigate, useParams } from 'react-router-dom' // 路由跳转与参数
import { Save, Image as ImageIcon } from 'lucide-react' // 图标组件
import toast from 'react-hot-toast' // Toast 提示
import { createPost, updatePost, getPostById, getCategories, getTags, uploadImage,
         type Category, type Tag } from '@/api/posts' // 文章相关 API
import BlockEditor from '@/components/editor/BlockEditor' // 块编辑器组件
import type { Block } from '@/components/editor/types' // 块类型定义
import { jsonToBlocks, blocksToJson, blocksToHtml } from '@/utils/blockSerializer' // 块序列化工具
import { generateBlockId, createDefaultBlockData } from '@/components/editor/blockRegistry' // 块注册表工具

export default function PostEditor() {
  const navigate = useNavigate() // 路由跳转函数
  const { id } = useParams()  // 路由参数:有 id 为编辑模式,无 id 为新建模式

  // ---------- 表单状态 ----------
  const [form, setForm] = useState({ // 文章表单数据
    title: '', // 标题
    slug: '', // URL 标识
    summary: '', // 摘要
    cover: '', // 封面图 URL
    status: 'draft' as 'draft' | 'published', // 状态:草稿/已发布
  })
  // ---------- 块数组(编辑器核心数据) ----------
  const [blocks, setBlocks] = useState<Block[]>([ // 初始化为一个空段落块
    { id: generateBlockId(), type: 'paragraph', data: createDefaultBlockData('paragraph') },
  ])
  // ---------- 分类标签状态 ----------
  const [categories, setCategories] = useState<Category[]>([]) // 全部分类列表
  const [tags, setTags] = useState<Tag[]>([]) // 全部标签列表
  const [selectedCats, setSelectedCats] = useState<number[]>([]) // 已选分类 ID 数组
  const [selectedTags, setSelectedTags] = useState<number[]>([]) // 已选标签 ID 数组
  // ---------- 加载/保存状态 ----------
  const [loading, setLoading] = useState(false) // 加载状态
  const [loaded, setLoaded] = useState(!id)  // 新建模式无需加载,直接标记为已加载

  // ---------- 初始化加载分类和标签列表 ----------
  useEffect(() => {
    Promise.all([getCategories(), getTags()]).then(([cats, tgs]) => {
      setCategories(cats)
      setTags(tgs)
    })
  }, [])

  // ---------- 编辑模式:按 ID 加载文章详情 ----------
  useEffect(() => {
    if (!id) return // 新建模式跳过
    setLoading(true)
    getPostById(Number(id)) // 根据 ID 获取文章详情
      .then((post) => {
        setForm({ // 填充表单数据
          title: post.title,
          slug: post.slug,
          summary: post.summary ?? '',
          cover: post.cover ?? '',
          status: post.status as 'draft' | 'published',
        })
        // 将文章内容(JSON)转为块数组(自动兼容旧 Markdown)
        setBlocks(jsonToBlocks(post.content))
        // 加载分类标签关联
        setSelectedCats(post.categories.map((c) => c.id))
        setSelectedTags(post.tags.map((t) => t.id))
      })
      .catch(() => {
        toast.error('加载文章失败')
      })
      .finally(() => {
        setLoading(false)
        setLoaded(true)
      })
  }, [id])

  // ---------- 图片上传回调(返回 URL 给块编辑器使用) ----------
  const handleUploadImage = useCallback(async (file: File): Promise<string> => {
    try {
      const res = await uploadImage(file) // 调用图片上传 API
      toast.success('图片上传成功')
      return res.url // 返回图片 URL
    } catch {
      toast.error('上传失败')
      throw new Error('upload failed')
    }
  }, [])

  // ---------- 保存文章(支持草稿/发布两种状态) ----------
  const handleSave = async (status?: 'draft' | 'published') => {
    if (!form.title) {
      toast.error('标题不能为空')
      return
    }
    // 内容为空校验:只有一个空段落块时视为空
    if (blocks.length === 0 || (blocks.length === 1 && blocks[0].type === 'paragraph' && !(blocks[0].data as { text: string }).text)) {
      toast.error('内容不能为空')
      return
    }
    setLoading(true)
    try {
      // 序列化块为 JSON 格式(content 字段)
      const contentJson = blocksToJson(blocks)
      // 构造保存数据
      const payload = {
        ...form,
        content: contentJson, // 块序列化后的 JSON
        status: status || form.status, // 使用传入的状态或表单当前状态
        category_ids: selectedCats, // 分类 ID 数组
        tag_ids: selectedTags, // 标签 ID 数组
      }
      if (id) {
        // 编辑模式:调用更新接口
        await updatePost(Number(id), payload)
        toast.success('更新成功!')
      } else {
        // 新建模式:调用创建接口
        await createPost(payload)
        toast.success('发布成功!')
      }
      navigate('/admin/posts') // 保存后跳转回文章列表
    } catch {
      toast.error('保存失败')
    } finally {
      setLoading(false)
    }
  }

  // ---------- 加载中占位 ----------
  if (!loaded || (id && loading && !form.title)) {
    return <div className="text-center py-20 text-gray-400">加载中...</div>
  }

  return (
    <div className="space-y-4">
      {/* ---------- 工具栏 ---------- */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">
          {id ? '✏️ 编辑文章' : '✨ 新建文章'}
        </h1>
        <div className="flex items-center gap-2">
          {/* 存草稿按钮 */}
          <button
            onClick={() => handleSave('draft')}
            disabled={loading}
            className="btn-outline !py-1.5 text-sm"
          >
            存草稿
          </button>
          {/* 发布按钮 */}
          <button
            onClick={() => handleSave('published')}
            disabled={loading}
            className="btn-primary !py-1.5 text-sm flex items-center gap-1"
          >
            <Save className="w-4 h-4" /> {loading ? '保存中...' : '发布'}
          </button>
        </div>
      </div>

      {/* ---------- 标题输入 ---------- */}
      <input
        type="text"
        value={form.title} // 绑定标题
        onChange={(e) => setForm({ ...form, title: e.target.value })}
        placeholder="文章标题..."
        className="input-anime text-xl font-bold"
      />

      {/* ---------- slug + 封面 ---------- */}
      <div className="grid md:grid-cols-2 gap-4">
        {/* URL 标识输入 */}
        <input
          type="text"
          value={form.slug} // 绑定 slug
          onChange={(e) => setForm({ ...form, slug: e.target.value })}
          placeholder="URL标识(留空自动生成)"
          className="input-anime"
        />
        {/* 封面图 URL 输入 */}
        <input
          type="text"
          value={form.cover} // 绑定封面 URL
          onChange={(e) => setForm({ ...form, cover: e.target.value })}
          placeholder="封面图URL"
          className="input-anime"
        />
      </div>

      {/* ---------- 摘要输入 ---------- */}
      <input
        type="text"
        value={form.summary} // 绑定摘要
        onChange={(e) => setForm({ ...form, summary: e.target.value })}
        placeholder="文章摘要(可选)"
        className="input-anime"
      />

      {/* ---------- 分类与标签选择 ---------- */}
      <div className="card p-4 space-y-3">
        {/* 分类多选按钮 */}
        <div>
          <label className="text-sm text-gray-600 block mb-2">分类</label>
          <div className="flex flex-wrap gap-2">
            {/* 遍历渲染分类按钮 */}
            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => {
                  // 切换分类选中状态(已选则移除,未选则添加)
                  setSelectedCats(prev =>
                    prev.includes(cat.id) ? prev.filter(c => c !== cat.id) : [...prev, cat.id]
                  )
                }}
                className={`badge cursor-pointer transition ${
                  selectedCats.includes(cat.id) ? '!bg-sakura-500 !text-white' : ''
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
        {/* 标签多选按钮 */}
        <div>
          <label className="text-sm text-gray-600 block mb-2">标签</label>
          <div className="flex flex-wrap gap-2">
            {/* 遍历渲染标签按钮 */}
            {tags.map(tag => (
              <button
                key={tag.id}
                onClick={() => {
                  // 切换标签选中状态
                  setSelectedTags(prev =>
                    prev.includes(tag.id) ? prev.filter(t => t !== tag.id) : [...prev, tag.id]
                  )
                }}
                className={`text-sm px-3 py-1 rounded-full transition ${
                  selectedTags.includes(tag.id)
                    ? 'bg-sky-500 text-white'
                    : 'bg-sky-50 text-sky-600'
                }`}
              >
                #{tag.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ---------- 块编辑器 ---------- */}
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-4 text-sm text-gray-400">
          <ImageIcon className="w-4 h-4" />
          <span>块编辑器 · 支持 9 种内容块 · 拖拽排序 · 编辑/预览切换</span>
        </div>
        {/* 块编辑器主组件(传入 blocks 数据、变更回调、图片上传回调) */}
        <BlockEditor
          blocks={blocks}
          onChange={setBlocks}
          onUploadImage={handleUploadImage}
        />
      </div>
    </div>
  )
}