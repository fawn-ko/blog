// ===========================================================================
// 光标与看板娘(随鼠标)管理 — WordPress 风格
//   1) 两个分组:鼠标光标(箭头) + 看板娘(伴随形象)
//   2) 支持上传自己的图片(GIF/WebP/PNG/JPG,含动态图)
//   3) 实时预览区:看光标位置 + 看板娘位置
//   4) 配置示例 + 官方文档链接(每分组都有)
//   5) 单击保存按钮批量写库
// ===========================================================================
import { useEffect, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  MousePointer, Upload, Save, RotateCcw, ExternalLink, FileText,
  Sparkles, Eye, Trash2, RefreshCw, MessageCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import {
  getCursorMascotAdminConfig,
  updateCursorMascotAdminConfig,
  type CursorMascotConfig,
} from '@/api/admin'
import { uploadImage } from '@/api/posts'

// ---------- 分组元信息 ----------
type GroupKey = 'cursor' | 'mascot'

const GROUP_META: Record<GroupKey, {
  title: string
  icon: React.ComponentType<{ className?: string }>
  docs: string
  desc: string
  example: Record<string, string>
}> = {
  cursor: {
    title: '鼠标光标(箭头)',
    icon: MousePointer,
    docs: 'https://developer.mozilla.org/zh-CN/docs/Web/CSS/cursor',
    desc: '配置前台鼠标箭头的样式,支持上传自定义图片(包含动态图)。',
    example: {
      cursor_enabled: 'true',
      cursor_image_url: '/uploads/cursor/miku-arrow.gif',
      cursor_size: '32',
      cursor_offset_x: '4',
      cursor_offset_y: '2',
      cursor_hide_native: 'true',
    },
  },
  mascot: {
    title: '伴随形象(看板娘)',
    icon: Sparkles,
    docs: 'https://zhuanlan.zhihu.com/p/439258906',
    desc: '配置跟随鼠标的二次元形象,支持静态/动态图,可选点击对话气泡。',
    example: {
      mascot_enabled: 'true',
      mascot_image_url: '/uploads/mascot/miku-256.gif',
      mascot_size: '64',
      mascot_offset_x: '12',
      mascot_offset_y: '10',
      mascot_remove_white_bg: 'true',
      mascot_follow_lag: '0',
      mascot_dialog_enabled: 'true',
      mascot_dialog_text: '(´▽`ʃ♡ƪ) 主人要点什么呢?',
      mascot_dialog_duration: '2200',
    },
  },
}

// ---------- 默认值(用于"恢复默认") ----------
const DEFAULTS: CursorMascotConfig = {
  cursor_enabled: 'true',
  cursor_image_url: '/miku-cursor.jpg',          // 默认初音未来立绘
  cursor_size: '32',
  cursor_offset_x: '0',
  cursor_offset_y: '0',
  cursor_hide_native: 'true',
  mascot_enabled: 'true',
  mascot_image_url: '/uploads/miku-cursor.jpg',          // 默认初音未来立绘
  mascot_size: '96',
  mascot_offset_x: '12',
  mascot_offset_y: '10',
  mascot_remove_white_bg: 'true',
  mascot_follow_lag: '0',
  mascot_dialog_enabled: 'true',
  mascot_dialog_text: '(´▽`ʃ♡ƪ) 主人要点什么呢?',
  mascot_dialog_duration: '2200',
}

// ---------- 组件 ----------
export default function CursorMascotManager() {
  const queryClient = useQueryClient()
  const [activeGroup, setActiveGroup] = useState<GroupKey>('cursor')
  const [form, setForm] = useState<CursorMascotConfig>(DEFAULTS)
  const [original, setOriginal] = useState<CursorMascotConfig>(DEFAULTS)
  const [hasChanges, setHasChanges] = useState(false)
  const [uploading, setUploading] = useState<'cursor' | 'mascot' | null>(null)
  const cursorFileRef = useRef<HTMLInputElement>(null)
  const mascotFileRef = useRef<HTMLInputElement>(null)

  // ----- 拉取配置 -----
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-cursor-mascot'],
    queryFn: getCursorMascotAdminConfig,
  })

  useEffect(() => {
    if (data) {
      setForm(data)
      setOriginal(data)
      setHasChanges(false)
    }
  }, [data])

  // ----- 保存 -----
  const saveMutation = useMutation({
    mutationFn: (cfg: Partial<CursorMascotConfig>) => updateCursorMascotAdminConfig(cfg),
    onSuccess: (next) => {
      toast.success('配置已保存,前台立即生效(刷新页面查看)')
      setForm(next)
      setOriginal(next)
      setHasChanges(false)
      queryClient.invalidateQueries({ queryKey: ['admin-cursor-mascot'] })
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  // ----- 字段更新 -----
  const setField = <K extends keyof CursorMascotConfig>(k: K, v: CursorMascotConfig[K]) => {
    setForm((prev) => ({ ...prev, [k]: v }))
    setHasChanges(true)
  }

  // ----- 上传图片(同时支持静态/动态) -----
  const handleUpload = async (file: File, target: 'cursor' | 'mascot') => {
    if (!file) return
    if (!/^image\/(png|jpe?g|gif|webp)$/i.test(file.type)) {
      toast.error('仅支持 PNG/JPG/GIF/WebP 格式')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('图片大小不能超过 10MB')
      return
    }
    setUploading(target)
    try {
      const res = await uploadImage(file) as { url: string; thumbnail_url?: string }
      const url = res.url || res.thumbnail_url
      if (!url) {
        toast.error('上传失败:未返回 URL')
        return
      }
      if (target === 'cursor') {
        setField('cursor_image_url', url)
        toast.success('光标图片上传成功,请点击保存')
      } else {
        setField('mascot_image_url', url)
        toast.success('看板娘图片上传成功,请点击保存')
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || '上传失败')
    } finally {
      setUploading(null)
    }
  }

  // ----- 载入示例 -----
  const loadExample = () => {
    const ex = GROUP_META[activeGroup].example
    setForm((prev) => ({ ...prev, ...ex }))
    setHasChanges(true)
    toast.success('已载入' + GROUP_META[activeGroup].title + '配置示例')
  }

  // ----- 重置(放弃改动) -----
  const handleReset = () => {
    setForm(original)
    setHasChanges(false)
  }

  // ----- 恢复默认(清空为内置默认值) -----
  const restoreDefaults = () => {
    if (!confirm('确认恢复光标与看板娘的全部配置为默认值?')) return
    setForm(DEFAULTS)
    setHasChanges(true)
    toast.success('已恢复为默认值,请点击保存')
  }

  // ----- 清空图片 URL(保留其他配置) -----
  const clearImage = (target: 'cursor' | 'mascot') => {
    if (target === 'cursor') setField('cursor_image_url', '')
    else setField('mascot_image_url', '')
  }

  // ----- 保存按钮 -----
  const handleSave = () => {
    const changed: Record<string, string> = {}
    for (const key of Object.keys(form) as (keyof CursorMascotConfig)[]) {
      if (form[key] !== original[key]) {
        changed[key] = form[key]
      }
    }
    if (Object.keys(changed).length === 0) {
      toast.error('没有需要保存的修改')
      return
    }
    saveMutation.mutate(changed)
  }

  return (
    <div className="space-y-6">
      {/* ---------- 页头 ---------- */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">🖱️ 光标与看板娘</h1>
          <p className="text-sm text-gray-400 mt-1">WordPress 风格配置面板 · 保存后前台立即生效</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => refetch()}
            className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-1 hover:bg-gray-50"
          >
            <RefreshCw className="w-4 h-4" /> 刷新
          </button>
          <button
            onClick={restoreDefaults}
            className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-1 hover:bg-gray-50 text-amber-600"
          >
            <RotateCcw className="w-4 h-4" /> 恢复默认
          </button>
        </div>
      </div>

      {/* ---------- 分组切换 ---------- */}
      <div className="flex items-center gap-1 bg-white border border-gray-100 rounded-lg p-1 w-fit">
        {(Object.keys(GROUP_META) as GroupKey[]).map((k) => {
          const Icon = GROUP_META[k].icon
          return (
            <button
              key={k}
              onClick={() => setActiveGroup(k)}
              className={cn(
                'px-4 py-2 rounded-md text-sm flex items-center gap-2 transition',
                activeGroup === k
                  ? 'bg-sakura-500 text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-50',
              )}
            >
              <Icon className="w-4 h-4" />
              {GROUP_META[k].title}
            </button>
          )
        })}
      </div>

      {isLoading ? (
        <div className="card p-8 text-center text-gray-400">加载中...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ---------- 左侧:配置表单 ---------- */}
          <div className="lg:col-span-2 card p-6">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                {(() => {
                  const Icon = GROUP_META[activeGroup].icon
                  return <Icon className="w-5 h-5 text-sakura-500" />
                })()}
                <div>
                  <h2 className="font-bold text-gray-800">{GROUP_META[activeGroup].title}</h2>
                  <p className="text-xs text-gray-500 mt-0.5">{GROUP_META[activeGroup].desc}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={loadExample}
                  className="text-xs text-sakura-500 hover:underline flex items-center gap-1"
                >
                  <FileText className="w-3 h-3" /> 配置示例
                </button>
                <a
                  href={GROUP_META[activeGroup].docs}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-sakura-500 hover:underline flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" /> 官方文档
                </a>
              </div>
            </div>

            {activeGroup === 'cursor' ? (
              <CursorForm
                form={form}
                setField={setField}
                uploading={uploading === 'cursor'}
                onPickFile={() => cursorFileRef.current?.click()}
                onClear={() => clearImage('cursor')}
                onUpload={handleUpload}
                fileRef={cursorFileRef}
              />
            ) : (
              <MascotForm
                form={form}
                setField={setField}
                uploading={uploading === 'mascot'}
                onPickFile={() => mascotFileRef.current?.click()}
                onClear={() => clearImage('mascot')}
                onUpload={handleUpload}
                fileRef={mascotFileRef}
              />
            )}

            {/* ---------- 保存区 ---------- */}
            <div className="flex items-center justify-between mt-8 pt-6 border-t border-gray-100">
              <div className="text-xs text-gray-400">
                {hasChanges ? '有未保存的更改' : '所有更改已保存'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleReset}
                  disabled={!hasChanges}
                  className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm flex items-center gap-2 disabled:opacity-40"
                >
                  <RotateCcw className="w-4 h-4" /> 撤销
                </button>
                <button
                  onClick={handleSave}
                  disabled={!hasChanges || saveMutation.isPending}
                  className="px-4 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  {saveMutation.isPending ? '保存中...' : '保存设置'}
                </button>
              </div>
            </div>
          </div>

          {/* ---------- 右侧:实时预览 ---------- */}
          <div className="card p-6">
            <div className="flex items-center gap-2 mb-4">
              <Eye className="w-5 h-5 text-sakura-500" />
              <h2 className="font-bold text-gray-800">实时预览</h2>
            </div>
            <PreviewCanvas form={form} />
            <p className="text-xs text-gray-400 mt-4 leading-relaxed">
              · 上传的图(PNG/JPG)会自动去白底,保留角色内部白色高光<br />
              · 动态图(GIF/WebP)直接使用,不破坏动画<br />
              · 保存后刷新前台页面即可看到效果
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================
// 光标配置表单
// ============================================================
function CursorForm({
  form, setField, uploading, onPickFile, onClear, onUpload, fileRef,
}: {
  form: CursorMascotConfig
  setField: <K extends keyof CursorMascotConfig>(k: K, v: CursorMascotConfig[K]) => void
  uploading: boolean
  onPickFile: () => void
  onClear: () => void
  onUpload: (f: File, t: 'cursor' | 'mascot') => void
  fileRef: React.RefObject<HTMLInputElement | null>
}) {
  return (
    <div className="space-y-0">
      <Row label="启用自定义光标" desc="关闭后使用系统默认箭头">
        <Switch
          checked={form.cursor_enabled === 'true'}
          onChange={(v) => setField('cursor_enabled', v ? 'true' : 'false')}
          label="启用"
        />
      </Row>

      <Row label="光标图片" desc="支持 PNG/JPG/GIF/WebP,推荐 32x32 ~ 64x64">
        <div className="space-y-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onUpload(f, 'cursor')
              e.target.value = ''
            }}
          />
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={form.cursor_image_url}
              onChange={(e) => setField('cursor_image_url', e.target.value)}
              placeholder="/uploads/cursor/my-cursor.gif 或留空使用系统默认"
              className="flex-1 px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200 font-mono"
            />
            <button
              onClick={onPickFile}
              disabled={uploading}
              className="px-3 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              {uploading ? '上传中...' : '上传'}
            </button>
            {form.cursor_image_url && (
              <button
                onClick={onClear}
                className="px-3 py-2 rounded-lg bg-red-50 text-red-500 text-sm hover:bg-red-100 flex items-center gap-1"
                title="清空图片 URL"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
          {form.cursor_image_url && (
            <img
              src={form.cursor_image_url}
              alt="光标预览"
              className="w-12 h-12 object-contain bg-gray-50 rounded border border-gray-200 p-1"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
            />
          )}
        </div>
      </Row>

      <Row label="显示尺寸(像素)" desc="光标在屏幕上显示的边长,范围 16-128">
        <NumberInput
          value={form.cursor_size}
          onChange={(v) => setField('cursor_size', v)}
          min={16}
          max={128}
          step={2}
        />
      </Row>

      <Row label="热点 X 偏移" desc="图片内点击『有效点』在 X 方向的偏移(通常指箭头尖)">
        <NumberInput
          value={form.cursor_offset_x}
          onChange={(v) => setField('cursor_offset_x', v)}
          min={-64}
          max={64}
          step={1}
        />
      </Row>

      <Row label="热点 Y 偏移" desc="图片内点击『有效点』在 Y 方向的偏移(通常指箭头尖)">
        <NumberInput
          value={form.cursor_offset_y}
          onChange={(v) => setField('cursor_offset_y', v)}
          min={-64}
          max={64}
          step={1}
        />
      </Row>

      <Row label="隐藏系统光标" desc="启用自定义光标时是否同时隐藏系统箭头">
        <Switch
          checked={form.cursor_hide_native === 'true'}
          onChange={(v) => setField('cursor_hide_native', v ? 'true' : 'false')}
          label="隐藏系统箭头"
        />
      </Row>
    </div>
  )
}

// ============================================================
// 看板娘配置表单
// ============================================================
function MascotForm({
  form, setField, uploading, onPickFile, onClear, onUpload, fileRef,
}: {
  form: CursorMascotConfig
  setField: <K extends keyof CursorMascotConfig>(k: K, v: CursorMascotConfig[K]) => void
  uploading: boolean
  onPickFile: () => void
  onClear: () => void
  onUpload: (f: File, t: 'cursor' | 'mascot') => void
  fileRef: React.RefObject<HTMLInputElement | null>
}) {
  return (
    <div className="space-y-0">
      <Row label="启用看板娘" desc="关闭后不显示任何伴随形象">
        <Switch
          checked={form.mascot_enabled === 'true'}
          onChange={(v) => setField('mascot_enabled', v ? 'true' : 'false')}
          label="启用"
        />
      </Row>

      <Row label="看板娘图片" desc="支持 PNG/JPG/GIF/WebP(动态图),推荐正方形 128~256">
        <div className="space-y-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onUpload(f, 'mascot')
              e.target.value = ''
            }}
          />
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={form.mascot_image_url}
              onChange={(e) => setField('mascot_image_url', e.target.value)}
              placeholder="/uploads/mascot/your-mascot.gif"
              className="flex-1 px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200 font-mono"
            />
            <button
              onClick={onPickFile}
              disabled={uploading}
              className="px-3 py-2 rounded-lg bg-sakura-500 text-white text-sm hover:bg-sakura-600 disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              {uploading ? '上传中...' : '上传'}
            </button>
            {form.mascot_image_url && (
              <button
                onClick={onClear}
                className="px-3 py-2 rounded-lg bg-red-50 text-red-500 text-sm hover:bg-red-100 flex items-center gap-1"
                title="清空图片 URL"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
          {form.mascot_image_url && (
            <img
              src={form.mascot_image_url}
              alt="看板娘预览"
              className="w-24 h-24 object-contain bg-gray-50 rounded border border-gray-200 p-1"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
            />
          )}
        </div>
      </Row>

      <Row label="显示尺寸(像素)" desc="看板娘在屏幕上的边长,范围 32-256">
        <NumberInput
          value={form.mascot_size}
          onChange={(v) => setField('mascot_size', v)}
          min={32}
          max={256}
          step={4}
        />
      </Row>

      <Row label="X 偏移" desc="看板娘相对鼠标 X 方向的偏移(正数向右)">
        <NumberInput
          value={form.mascot_offset_x}
          onChange={(v) => setField('mascot_offset_x', v)}
          min={-128}
          max={256}
          step={1}
        />
      </Row>

      <Row label="Y 偏移" desc="看板娘相对鼠标 Y 方向的偏移(正数向下)">
        <NumberInput
          value={form.mascot_offset_y}
          onChange={(v) => setField('mascot_offset_y', v)}
          min={-128}
          max={256}
          step={1}
        />
      </Row>

      <Row label="去除白底" desc="静态图自动去白底(动态图无效),保留角色内部白色高光">
        <Switch
          checked={form.mascot_remove_white_bg === 'true'}
          onChange={(v) => setField('mascot_remove_white_bg', v ? 'true' : 'false')}
          label="去除白底"
        />
      </Row>

      <Row label="跟随延迟" desc="0=零延迟 1:1 跟随,数值越大越有『惯性』摆尾效果(0~12)">
        <NumberInput
          value={form.mascot_follow_lag}
          onChange={(v) => setField('mascot_follow_lag', v)}
          min={0}
          max={12}
          step={1}
        />
      </Row>

      <Row label="点击对话气泡" desc="点击时在看板娘上方弹出气泡">
        <Switch
          checked={form.mascot_dialog_enabled === 'true'}
          onChange={(v) => setField('mascot_dialog_enabled', v ? 'true' : 'false')}
          label="启用"
        />
      </Row>

      <Row label="对话文本" desc="点击时气泡显示的内容(支持 emoji)">
        <textarea
          value={form.mascot_dialog_text}
          onChange={(e) => setField('mascot_dialog_text', e.target.value)}
          rows={2}
          placeholder="(´▽`ʃ♡ƪ) 主人要点什么呢?"
          className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200 resize-none"
        />
      </Row>

      <Row label="气泡显示时长" desc="气泡弹出后保留的毫秒数(400~10000)">
        <NumberInput
          value={form.mascot_dialog_duration}
          onChange={(v) => setField('mascot_dialog_duration', v)}
          min={400}
          max={10000}
          step={100}
        />
      </Row>
    </div>
  )
}

// ============================================================
// 实时预览(光标 + 看板娘跟随鼠标在右侧预览框内移动)
// ============================================================
function PreviewCanvas({ form }: { form: CursorMascotConfig }) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const cursorRef = useRef<HTMLDivElement | null>(null)
  const mascotRef = useRef<HTMLDivElement | null>(null)
  const [imgError, setImgError] = useState<{ cursor: boolean; mascot: boolean }>({ cursor: false, mascot: false })

  useEffect(() => {
    setImgError({ cursor: false, mascot: false })
  }, [form.cursor_image_url, form.mascot_image_url])

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const handleMove = (e: MouseEvent) => {
      const rect = box.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      const cursorSize = Number(form.cursor_size) || 32
      const mascotSize = Number(form.mascot_size) || 64
      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate(${x - (Number(form.cursor_offset_x) || 0)}px, ${y - (Number(form.cursor_offset_y) || 0)}px)`
      }
      if (mascotRef.current) {
        mascotRef.current.style.transform = `translate(${x + (Number(form.mascot_offset_x) || 0)}px, ${y + (Number(form.mascot_offset_y) || 0)}px)`
      }
      void cursorSize; void mascotSize
    }
    const handleLeave = () => {
      if (cursorRef.current) cursorRef.current.style.opacity = '0'
      if (mascotRef.current) mascotRef.current.style.opacity = '0'
    }
    const handleEnter = () => {
      if (cursorRef.current) cursorRef.current.style.opacity = '1'
      if (mascotRef.current) mascotRef.current.style.opacity = '1'
    }
    box.addEventListener('mousemove', handleMove)
    box.addEventListener('mouseleave', handleLeave)
    box.addEventListener('mouseenter', handleEnter)
    return () => {
      box.removeEventListener('mousemove', handleMove)
      box.removeEventListener('mouseleave', handleLeave)
      box.removeEventListener('mouseenter', handleEnter)
    }
  }, [form])

  const cursorSize = Number(form.cursor_size) || 32
  const mascotSize = Number(form.mascot_size) || 64
  const showCursor = form.cursor_enabled === 'true' && form.cursor_image_url && !imgError.cursor
  const showMascot = form.mascot_enabled === 'true' && form.mascot_image_url && !imgError.mascot

  return (
    <div
      ref={boxRef}
      className="relative w-full h-72 rounded-lg overflow-hidden border-2 border-dashed border-gray-200 cursor-crosshair"
      style={{
        background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #4c1d95 100%)',
      }}
    >
      {/* 提示文字 */}
      <div className="absolute top-3 left-3 text-xs text-white/60 pointer-events-none">
        把鼠标移到这里预览效果
      </div>
      {!showCursor && !showMascot && (
        <div className="absolute inset-0 flex items-center justify-center text-white/40 text-sm">
          上传图片后,这里将显示预览
        </div>
      )}

      {/* 模拟鼠标光标(系统箭头) */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none text-white/30 text-xs">
        预览区
      </div>

      {/* 自定义光标预览 */}
      {showCursor && (
        <div
          ref={cursorRef}
          className="absolute top-0 left-0 pointer-events-none"
          style={{ transition: 'transform 60ms linear', opacity: 0 }}
        >
          <img
            src={form.cursor_image_url}
            alt="cursor"
            onError={() => setImgError((s) => ({ ...s, cursor: true }))}
            style={{
              width: cursorSize,
              height: cursorSize,
              display: 'block',
              filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.4))',
            }}
          />
        </div>
      )}

      {/* 看板娘预览 */}
      {showMascot && (
        <div
          ref={mascotRef}
          className="absolute top-0 left-0 pointer-events-none"
          style={{ transition: 'transform 60ms linear', opacity: 0 }}
        >
          <img
            src={form.mascot_image_url}
            alt="mascot"
            onError={() => setImgError((s) => ({ ...s, mascot: true }))}
            style={{
              width: mascotSize,
              height: mascotSize,
              display: 'block',
              filter: 'drop-shadow(2px 4px 8px rgba(0,0,0,0.5))',
            }}
          />
          {form.mascot_dialog_enabled === 'true' && (
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 -translate-y-full bg-white/95 text-gray-700 text-xs px-2 py-1 rounded-md border border-pink-200 whitespace-nowrap shadow-md">
              <MessageCircle className="inline w-3 h-3 mr-1 text-pink-400" />
              {form.mascot_dialog_text || '(空)'}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ============================================================
// 通用 UI 组件
// ============================================================
function Row({
  label, desc, children,
}: { label: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-start gap-4 py-4 border-b border-gray-50 last:border-0">
      <div className="md:w-48 shrink-0">
        <label className="text-sm font-medium text-gray-800">{label}</label>
        {desc && <p className="text-xs text-gray-500 mt-1 leading-relaxed">{desc}</p>}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  )
}

function Switch({
  checked, onChange, label,
}: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex items-center gap-3 cursor-pointer select-none">
      <span
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 items-center rounded-full transition',
          checked ? 'bg-sakura-500' : 'bg-gray-300',
        )}
      >
        <span
          className={cn(
            'inline-block h-4 w-4 transform rounded-full bg-white transition',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </span>
      <span className="text-sm text-gray-700">{label}</span>
    </label>
  )
}

function NumberInput({
  value, onChange, min, max, step,
}: { value: string; onChange: (v: string) => void; min: number; max: number; step: number }) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        min={min}
        max={max}
        step={step}
        className="w-32 px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200 font-mono"
      />
      <input
        type="range"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        min={min}
        max={max}
        step={step}
        className="flex-1 max-w-xs accent-sakura-500"
      />
    </div>
  )
}
