// ===========================================================================
// 媒体管理 — 轮播图 / 分类Logo
// WordPress 风格 Tab 导航 + 分组表单 + 实时预览
// ===========================================================================
import { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Image as ImageIcon, Upload, Trash2, GripVertical, Eye,
  Link, Type, Calendar, Settings2, Save, RotateCcw, ExternalLink,
  FolderTree, Sparkles, Move,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import api from '@/api/client'

// ---------- 类型定义 ----------
interface CarouselItem {
  id: number
  title: string
  description: string
  image_url: string
  link_url: string
  sort_order: number
  is_active: boolean
  created_at: string
}

interface CategoryLogoItem {
  id: number
  category_id: number | null
  category_name: string
  logo_url: string
  logo_alt: string
  logo_width: number
  logo_height: number
}

// ---------- 轮播图 Tab ----------
const CAROUSEL_TAB_DOCS = 'https://developer.wordpress.org/themes/functionality/custom-headers/'
const CAROUSEL_TAB_EXAMPLE = {
  title: '示例标题',
  description: '这里是轮播图描述文字，可以吸引用户点击',
  image_url: 'https://example.com/banner.jpg',
  link_url: 'https://example.com',
  sort_order: '1',
  is_active: 'true',
}

// ---------- 分类Logo Tab ----------
const LOGO_TAB_DOCS = 'https://developer.wordpress.org/themes/customization/site-logo/'
const LOGO_TAB_EXAMPLE = {
  logo_url: 'https://example.com/category-logo.png',
  logo_alt: '技术分享分类',
  logo_width: '120',
  logo_height: '60',
}

export default function MediaManager() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<'carousel' | 'logos'>('carousel')

  // ========================================================
  // 轮播图管理
  // ========================================================
  const [carousels, setCarousels] = useState<CarouselItem[]>([])
  const [editingCarousel, setEditingCarousel] = useState<CarouselItem | null>(null)
  const [showCarouselForm, setShowCarouselForm] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 查询轮播图列表
  const { data: carouselList, isLoading: carouselLoading } = useQuery({
    queryKey: ['carousels'],
    queryFn: async (): Promise<CarouselItem[]> => {
      // 模拟数据 - 实际调用后端 API
      return [
        { id: 1, title: '欢迎来到Kawaii Blog', description: '记录技术与生活的二次元空间', image_url: '/carousel/1.jpg', link_url: '/about', sort_order: 1, is_active: true, created_at: '2026-08-01' },
        { id: 2, title: '技术分享与二次元文化', description: '从编程到动漫，探索有趣的技术实践', image_url: '/carousel/2.jpg', link_url: '/categories/tech', sort_order: 2, is_active: true, created_at: '2026-08-01' },
      ]
    },
  })

  // 更新轮播图状态
  useEffect(() => {
    if (carouselList) {
      setCarousels(carouselList)
    }
  }, [carouselList])

  // 保存轮播图
  const saveCarousel = useMutation({
    mutationFn: async (item: CarouselItem) => {
      // 实际调用后端 API: api.post('/admin/carousels', item)
      await new Promise(resolve => setTimeout(resolve, 500))
      return item
    },
    onSuccess: (item) => {
      if (editingCarousel) {
        setCarousels(prev => prev.map(c => c.id === item.id ? item : c))
      } else {
        setCarousels(prev => [...prev, { ...item, id: Date.now() }])
      }
      toast.success('轮播图已保存')
      setShowCarouselForm(false)
      setEditingCarousel(null)
      queryClient.invalidateQueries({ queryKey: ['carousels'] })
    },
  })

  // 删除轮播图
  const deleteCarousel = useMutation({
    mutationFn: async (id: number) => {
      // 实际调用: api.delete(`/admin/carousels/${id}`)
      await new Promise(resolve => setTimeout(resolve, 300))
    },
    onSuccess: (_, id) => {
      setCarousels(prev => prev.filter(c => c.id !== id))
      toast.success('轮播图已删除')
      queryClient.invalidateQueries({ queryKey: ['carousels'] })
    },
  })

  // 切换启用状态
  const toggleCarouselActive = (id: number) => {
    const item = carousels.find(c => c.id === id)
    if (item) {
      saveCarousel.mutate({ ...item, is_active: !item.is_active })
    }
  }

  // 打开编辑表单
  const openCarouselForm = (item?: CarouselItem) => {
    setEditingCarousel(item || {
      id: 0, title: '', description: '', image_url: '', link_url: '',
      sort_order: carousels.length + 1, is_active: true, created_at: new Date().toISOString(),
    })
    setShowCarouselForm(true)
  }

  // 处理图片上传
  const handleImageUpload = async (file: File): Promise<string> => {
    // 实际调用: api.upload('/admin/upload', file)
    return URL.createObjectURL(file)
  }

  const onFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file && editingCarousel) {
      const url = await handleImageUpload(file)
      setEditingCarousel({ ...editingCarousel, image_url: url })
    }
  }

  // ========================================================
  // 分类Logo管理
  // ========================================================
  const [logoItems, setLogoItems] = useState<CategoryLogoItem[]>([])
  const [editingLogo, setEditingLogo] = useState<CategoryLogoItem | null>(null)
  const [showLogoForm, setShowLogoForm] = useState(false)

  const { data: logoList, isLoading: logoLoading } = useQuery({
    queryKey: ['category-logos'],
    queryFn: async (): Promise<CategoryLogoItem[]> => {
      return [
        { id: 1, category_id: 1, category_name: '技术分享', logo_url: '/logos/tech.png', logo_alt: '技术分享', logo_width: 120, logo_height: 60 },
        { id: 2, category_id: 2, category_name: '二次元', logo_url: '/logos/anime.png', logo_alt: '二次元', logo_width: 120, logo_height: 60 },
        { id: 3, category_id: 3, category_name: '生活随笔', logo_url: '/logos/life.png', logo_alt: '生活随笔', logo_width: 120, logo_height: 60 },
      ]
    },
  })

  // 更新Logo状态
  useEffect(() => {
    if (logoList) {
      setLogoItems(logoList)
    }
  }, [logoList])

  const saveLogo = useMutation({
    mutationFn: async (item: CategoryLogoItem) => {
      await new Promise(resolve => setTimeout(resolve, 500))
      return item
    },
    onSuccess: (item) => {
      if (editingLogo && editingLogo.id) {
        setLogoItems(prev => prev.map(l => l.id === item.id ? item : l))
      } else {
        setLogoItems(prev => [...prev, { ...item, id: Date.now() }])
      }
      toast.success('Logo已保存')
      setShowLogoForm(false)
      setEditingLogo(null)
    },
  })

  const deleteLogo = useMutation({
    mutationFn: async (id: number) => {
      await new Promise(resolve => setTimeout(resolve, 300))
    },
    onSuccess: (_, id) => {
      setLogoItems(prev => prev.filter(l => l.id !== id))
      toast.success('Logo已删除')
    },
  })

  const openLogoForm = (item?: CategoryLogoItem) => {
    setEditingLogo(item || {
      id: 0, category_id: null, category_name: '', logo_url: '',
      logo_alt: '', logo_width: 120, logo_height: 60,
    })
    setShowLogoForm(true)
  }

  // ========================================================
  // 渲染
  // ========================================================
  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">🖼️ 媒体管理</h1>
          <p className="text-sm text-gray-400 mt-1">管理轮播图、分类Logo等图片资源</p>
        </div>
        <a
          href={activeTab === 'carousel' ? CAROUSEL_TAB_DOCS : LOGO_TAB_DOCS}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-sakura-500 hover:underline flex items-center gap-1"
        >
          <ExternalLink className="w-3 h-3" />
          官方文档
        </a>
      </div>

      {/* ---------- Tab 导航 ---------- */}
      <div className="flex items-center gap-1 border-b border-gray-200">
        <TabButton
          active={activeTab === 'carousel'}
          onClick={() => setActiveTab('carousel')}
          icon={ImageIcon}
          label="轮播图"
          count={carousels.length}
        />
        <TabButton
          active={activeTab === 'logos'}
          onClick={() => setActiveTab('logos')}
          icon={FolderTree}
          label="分类Logo"
          count={logoItems.length}
        />
      </div>

      {/* ---------- 轮播图 Tab 内容 ---------- */}
      {activeTab === 'carousel' && (
        <div className="space-y-4">
          {/* 操作栏 */}
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-500">
              共 <span className="font-semibold text-gray-700">{carousels.length}</span> 个轮播图，
              启用 <span className="font-semibold text-green-600">{carousels.filter(c => c.is_active).length}</span> 个
            </div>
            <button
              onClick={() => openCarouselForm()}
              className="btn-primary flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              添加轮播图
            </button>
          </div>

          {/* 轮播图列表 */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {carouselLoading ? (
              <div className="col-span-full text-center py-12 text-gray-400">加载中...</div>
            ) : carousels.length === 0 ? (
              <div className="col-span-full text-center py-12 text-gray-400">
                <ImageIcon className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                暂无轮播图，点击「添加轮播图」开始
              </div>
            ) : (
              carousels.map((item) => (
                <CarouselCard
                  key={item.id}
                  item={item}
                  onEdit={() => openCarouselForm(item)}
                  onDelete={() => {
                    if (confirm(`确定删除轮播图「${item.title}」吗？`)) {
                      deleteCarousel.mutate(item.id)
                    }
                  }}
                  onToggleActive={() => toggleCarouselActive(item.id)}
                  isPending={deleteCarousel.isPending}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* ---------- 分类Logo Tab 内容 ---------- */}
      {activeTab === 'logos' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-500">
              共 <span className="font-semibold text-gray-700">{logoItems.length}</span> 个分类Logo
            </div>
            <button
              onClick={() => openLogoForm()}
              className="btn-primary flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              添加Logo
            </button>
          </div>

          <div className="card overflow-hidden">
            {logoLoading ? (
              <div className="p-8 text-center text-gray-400">加载中...</div>
            ) : logoItems.length === 0 ? (
              <div className="p-12 text-center text-gray-400">
                <FolderTree className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                暂无分类Logo
              </div>
            ) : (
              <table className="w-full">
                <thead className="bg-sakura-50/50 text-gray-600 text-sm">
                  <tr>
                    <th className="text-left p-4">预览</th>
                    <th className="text-left p-4">分类</th>
                    <th className="text-left p-4">尺寸</th>
                    <th className="text-left p-4">Alt文本</th>
                    <th className="text-center p-4">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {logoItems.map((item) => (
                    <tr key={item.id} className="border-t border-sakura-50 hover:bg-sakura-50/30 transition">
                      <td className="p-4">
                        <div className="w-24 h-12 bg-gray-100 rounded flex items-center justify-center overflow-hidden">
                          {item.logo_url ? (
                            <img src={item.logo_url} alt={item.logo_alt} className="max-w-full max-h-full object-contain" />
                          ) : (
                            <ImageIcon className="w-6 h-6 text-gray-300" />
                          )}
                        </div>
                      </td>
                      <td className="p-4 font-medium text-gray-800">{item.category_name || '未分类'}</td>
                      <td className="p-4 text-gray-500 text-sm">{item.logo_width}×{item.logo_height}</td>
                      <td className="p-4 text-gray-500 text-sm">{item.logo_alt}</td>
                      <td className="p-4 text-center">
                        <div className="inline-flex gap-1">
                          <button
                            onClick={() => openLogoForm(item)}
                            className="p-2 rounded-lg hover:bg-sakura-50 text-gray-400 hover:text-sakura-500 transition"
                            title="编辑"
                          >
                            <Settings2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`确定删除此Logo吗？`)) {
                                deleteLogo.mutate(item.id)
                              }
                            }}
                            className="p-2 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition"
                            title="删除"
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
      )}

      {/* ---------- 轮播图编辑对话框 ---------- */}
      {showCarouselForm && editingCarousel && (
        <CarouselForm
          item={editingCarousel}
          isNew={!editingCarousel.id}
          isPending={saveCarousel.isPending}
          example={CAROUSEL_TAB_EXAMPLE}
          onCancel={() => {
            setShowCarouselForm(false)
            setEditingCarousel(null)
          }}
          onChange={(item) => setEditingCarousel(item)}
          onFileSelect={onFileSelect}
          onSave={() => saveCarousel.mutate(editingCarousel)}
          onFilePick={() => fileInputRef.current?.click()}
          fileInputRef={fileInputRef}
        />
      )}

      {/* ---------- 分类Logo编辑对话框 ---------- */}
      {showLogoForm && editingLogo && (
        <LogoForm
          item={editingLogo}
          isNew={!editingLogo.id}
          isPending={saveLogo.isPending}
          example={LOGO_TAB_EXAMPLE}
          categories={logoItems.map(i => ({ id: i.category_id, name: i.category_name })).filter((v, i, a) => a.findIndex(t => t.name === v.name) === i) as { id: number | null; name: string }[]}
          onCancel={() => {
            setShowLogoForm(false)
            setEditingLogo(null)
          }}
          onChange={(item) => setEditingLogo(item)}
          onSave={() => saveLogo.mutate(editingLogo)}
        />
      )}
    </div>
  )
}

// ========================================================
// Tab 按钮组件
// ========================================================
function TabButton({
  active, onClick, icon: Icon, label, count,
}: {
  active: boolean
  onClick: () => void
  icon: React.ComponentType<{ className?: string }>
  label: string
  count?: number
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition',
        active
          ? 'border-sakura-500 text-sakura-600'
          : 'border-transparent text-gray-500 hover:text-gray-700'
      )}
    >
      <Icon className="w-4 h-4" />
      {label}
      {count !== undefined && (
        <span className={cn(
          'px-1.5 py-0.5 text-xs rounded-full',
          active ? 'bg-sakura-100 text-sakura-600' : 'bg-gray-100 text-gray-500'
        )}>
          {count}
        </span>
      )}
    </button>
  )
}

// ========================================================
// 轮播图卡片组件
// ========================================================
function CarouselCard({
  item, onEdit, onDelete, onToggleActive, isPending,
}: {
  item: CarouselItem
  onEdit: () => void
  onDelete: () => void
  onToggleActive: () => void
  isPending: boolean
}) {
  return (
    <div className="card group overflow-hidden hover:shadow-lg transition-all">
      {/* 图片预览 */}
      <div className="relative aspect-[16/9] bg-gray-100 overflow-hidden">
        {item.image_url ? (
          <img src={item.image_url} alt={item.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-300">
            <ImageIcon className="w-12 h-12" />
          </div>
        )}
        {/* 状态标签 */}
        <div className={cn(
          'absolute top-2 left-2 px-2 py-1 text-xs rounded-full font-medium',
          item.is_active ? 'bg-green-500 text-white' : 'bg-gray-400 text-white'
        )}>
          {item.is_active ? '启用' : '禁用'}
        </div>
        {/* 排序 */}
        <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white/90 flex items-center justify-center text-xs font-bold text-gray-600">
          {item.sort_order}
        </div>
        {/* 操作按钮（悬浮显示） */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center gap-2">
          <button
            onClick={onEdit}
            className="p-2 bg-white rounded-lg hover:bg-gray-100 transition"
            title="编辑"
          >
            <Settings2 className="w-4 h-4 text-gray-700" />
          </button>
          <button
            onClick={onToggleActive}
            className="p-2 bg-white rounded-lg hover:bg-gray-100 transition"
            title={item.is_active ? '禁用' : '启用'}
          >
            <Eye className={cn('w-4 h-4', item.is_active ? 'text-green-600' : 'text-gray-400')} />
          </button>
          <button
            onClick={onDelete}
            disabled={isPending}
            className="p-2 bg-white rounded-lg hover:bg-red-50 transition"
            title="删除"
          >
            <Trash2 className="w-4 h-4 text-red-500" />
          </button>
        </div>
      </div>
      {/* 内容 */}
      <div className="p-3">
        <h3 className="font-medium text-gray-800 truncate">{item.title || '未命名'}</h3>
        <p className="text-xs text-gray-500 mt-1 line-clamp-2">{item.description || '暂无描述'}</p>
      </div>
    </div>
  )
}

// ========================================================
// 轮播图表单对话框（WordPress 风格）
// ========================================================
function CarouselForm({
  item, isNew, isPending, example, onCancel, onChange, onSave, onFileSelect, onFilePick, fileInputRef,
}: {
  item: CarouselItem
  isNew: boolean
  isPending: boolean
  example: typeof CAROUSEL_TAB_EXAMPLE
  onCancel: () => void
  onChange: (item: CarouselItem) => void
  onSave: () => void
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void
  onFilePick: () => void
  fileInputRef: React.RefObject<HTMLInputElement | null>
}) {
  const updateField = (field: keyof CarouselItem, value: any) => {
    onChange({ ...item, [field]: value })
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* 对话框头部 */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-800">
            {isNew ? '添加轮播图' : '编辑轮播图'}
          </h2>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600">
            ✕
          </button>
        </div>

        {/* 示例提示 */}
        <div className="px-6 py-2 bg-blue-50 border-b border-blue-100 text-xs text-blue-600 flex items-center gap-2">
          <Sparkles className="w-3 h-3" />
          <span>示例：标题 = {example.title} · 链接 = {example.link_url}</span>
        </div>

        {/* 表单主体 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 图片上传（主图） */}
          <FormSection title="图片" description="上传或指定轮播图图片URL">
            <div className="space-y-3">
              {/* 预览 */}
              <div className="w-full aspect-[16/9] bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center">
                {item.image_url ? (
                  <img src={item.image_url} alt="预览" className="w-full h-full object-cover" />
                ) : (
                  <div className="text-center text-gray-400">
                    <ImageIcon className="w-12 h-12 mx-auto mb-2" />
                    <p className="text-sm">暂无图片</p>
                  </div>
                )}
              </div>
              {/* 上传按钮 */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onFilePick}
                  className="flex-1 py-2.5 border-2 border-dashed border-gray-200 rounded-lg text-sm text-gray-500 hover:border-sakura-300 hover:text-sakura-500 transition flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  上传图片
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onFileSelect}
                />
              </div>
              {/* URL 输入 */}
              <div className="flex items-center gap-2">
                <Link className="w-4 h-4 text-gray-400" />
                <input
                  value={item.image_url}
                  onChange={(e) => updateField('image_url', e.target.value)}
                  placeholder="或输入图片URL"
                  className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:border-sakura-300 focus:ring-1 focus:ring-sakura-200 outline-none"
                />
              </div>
            </div>
          </FormSection>

          {/* 基本信息 */}
          <FormSection title="基本信息" description="设置轮播图的标题和描述">
            <div className="space-y-4">
              <FormField
                label="标题"
                required
                icon={<Type className="w-4 h-4" />}
              >
                <input
                  value={item.title}
                  onChange={(e) => updateField('title', e.target.value)}
                  placeholder="轮播图标题"
                  className="form-input"
                />
              </FormField>
              <FormField
                label="描述"
                description="显示在轮播图下方的文字（可选）"
              >
                <textarea
                  value={item.description}
                  onChange={(e) => updateField('description', e.target.value)}
                  placeholder="轮播图描述文字"
                  rows={3}
                  className="form-input resize-none"
                />
              </FormField>
            </div>
          </FormSection>

          {/* 链接与排序 */}
          <FormSection title="链接与排序" description="设置点击跳转地址和显示顺序">
            <div className="space-y-4">
              <FormField label="跳转链接" icon={<Link className="w-4 h-4" />}>
                <input
                  value={item.link_url}
                  onChange={(e) => updateField('link_url', e.target.value)}
                  placeholder="https://example.com 或 /path"
                  className="form-input"
                />
              </FormField>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="排序" description="数值越小越靠前">
                  <input
                    type="number"
                    value={item.sort_order}
                    onChange={(e) => updateField('sort_order', parseInt(e.target.value) || 0)}
                    className="form-input"
                  />
                </FormField>
                <FormField label="状态">
                  <label className="flex items-center gap-2 px-3 py-2 border border-gray-200 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.is_active}
                      onChange={(e) => updateField('is_active', e.target.checked)}
                      className="w-4 h-4 text-sakura-500 rounded"
                    />
                    <span className="text-sm text-gray-600">{item.is_active ? '启用' : '禁用'}</span>
                  </label>
                </FormField>
              </div>
            </div>
          </FormSection>
        </div>

        {/* 对话框底部 */}
        <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between bg-gray-50">
          <button
            onClick={onCancel}
            className="btn-secondary flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            取消
          </button>
          <button
            onClick={onSave}
            disabled={isPending}
            className="btn-primary flex items-center gap-2 disabled:opacity-40"
          >
            <Save className="w-4 h-4" />
            {isPending ? '保存中...' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ========================================================
// 分类Logo表单对话框
// ========================================================
function LogoForm({
  item, isNew, isPending, example, categories, onCancel, onChange, onSave,
}: {
  item: CategoryLogoItem
  isNew: boolean
  isPending: boolean
  example: typeof LOGO_TAB_EXAMPLE
  categories: { id: number | null; name: string }[]
  onCancel: () => void
  onChange: (item: CategoryLogoItem) => void
  onSave: () => void
}) {
  const updateField = (field: keyof CategoryLogoItem, value: any) => {
    onChange({ ...item, [field]: value })
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-800">
            {isNew ? '添加分类Logo' : '编辑分类Logo'}
          </h2>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>

        <div className="px-6 py-2 bg-blue-50 border-b border-blue-100 text-xs text-blue-600 flex items-center gap-2">
          <Sparkles className="w-3 h-3" />
          <span>示例：宽度 = {example.logo_width}px · 高度 = {example.logo_height}px</span>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Logo 预览 */}
          <FormSection title="Logo预览">
            <div className="w-full h-24 bg-gray-50 rounded-lg flex items-center justify-center border-2 border-dashed border-gray-200">
              {item.logo_url ? (
                <img src={item.logo_url} alt={item.logo_alt} className="max-w-full max-h-full object-contain" />
              ) : (
                <div className="text-center text-gray-400">
                  <FolderTree className="w-8 h-8 mx-auto mb-1" />
                  <p className="text-sm">暂无Logo</p>
                </div>
              )}
            </div>
          </FormSection>

          {/* 关联分类 */}
          <FormSection title="关联分类" description="选择此Logo所属的分类">
            <FormField label="分类">
              <select
                value={item.category_id || ''}
                onChange={(e) => {
                  const cat = categories.find(c => c.id === Number(e.target.value))
                  updateField('category_id', cat?.id || null)
                  updateField('category_name', cat?.name || '')
                }}
                className="form-input"
              >
                <option value="">-- 请选择分类 --</option>
                {categories.map(c => (
                  <option key={c.id} value={c.id || ''}>{c.name}</option>
                ))}
              </select>
            </FormField>
          </FormSection>

          {/* Logo 信息 */}
          <FormSection title="Logo设置">
            <div className="space-y-4">
              <FormField label="Logo URL" icon={<Link className="w-4 h-4" />}>
                <input
                  value={item.logo_url}
                  onChange={(e) => updateField('logo_url', e.target.value)}
                  placeholder="https://example.com/logo.png"
                  className="form-input"
                />
              </FormField>
              <FormField label="Alt文本" description="图片加载失败时显示的替代文字">
                <input
                  value={item.logo_alt}
                  onChange={(e) => updateField('logo_alt', e.target.value)}
                  placeholder="分类名称"
                  className="form-input"
                />
              </FormField>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="宽度(px)">
                  <input
                    type="number"
                    value={item.logo_width}
                    onChange={(e) => updateField('logo_width', parseInt(e.target.value) || 120)}
                    className="form-input"
                  />
                </FormField>
                <FormField label="高度(px)">
                  <input
                    type="number"
                    value={item.logo_height}
                    onChange={(e) => updateField('logo_height', parseInt(e.target.value) || 60)}
                    className="form-input"
                  />
                </FormField>
              </div>
            </div>
          </FormSection>
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between bg-gray-50">
          <button onClick={onCancel} className="btn-secondary flex items-center gap-2">
            <RotateCcw className="w-4 h-4" />
            取消
          </button>
          <button onClick={onSave} disabled={isPending} className="btn-primary flex items-center gap-2 disabled:opacity-40">
            <Save className="w-4 h-4" />
            {isPending ? '保存中...' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ========================================================
// 通用组件：表单区域
// ========================================================
function FormSection({
  title, description, children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
          <Settings2 className="w-4 h-4 text-sakura-500" />
          {title}
        </h3>
        {description && <p className="text-xs text-gray-400 mt-0.5">{description}</p>}
      </div>
      <div>{children}</div>
    </div>
  )
}

// ========================================================
// 通用组件：表单字段
// ========================================================
function FormField({
  label, required, description, icon, children,
}: {
  label: string
  required?: boolean
  description?: string
  icon?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <label className="text-xs text-gray-500 flex items-center gap-1.5 mb-1.5">
        {icon}
        {label}
        {required && <span className="text-red-500">*</span>}
        {description && <span className="text-gray-400 ml-1">({description})</span>}
      </label>
      {children}
    </div>
  )
}
