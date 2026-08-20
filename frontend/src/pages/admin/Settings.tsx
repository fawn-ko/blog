// ===========================================================================
// 站点设置 — WordPress风格 Tab 导航 + 分组设置项
// ===========================================================================
import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Save, RotateCcw, ExternalLink, FileText,
  Settings as SettingsIcon, PenLine, BookOpen, MessageSquare, Image,
  Shield, Search, Mail, Wrench,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import { getSettings, updateSettings } from '@/api/admin'

type TabKey = 'general' | 'writing' | 'reading' | 'discussion' | 'media' | 'privacy' | 'seo' | 'email' | 'advanced'

const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'general', label: '常规', icon: SettingsIcon },
  { key: 'writing', label: '写作', icon: PenLine },
  { key: 'reading', label: '阅读', icon: BookOpen },
  { key: 'discussion', label: '讨论', icon: MessageSquare },
  { key: 'media', label: '媒体', icon: Image },
  { key: 'privacy', label: '隐私', icon: Shield },
  { key: 'seo', label: 'SEO', icon: Search },
  { key: 'email', label: '邮件', icon: Mail },
  { key: 'advanced', label: '高级', icon: Wrench },
]

const TAB_DOCS: Record<TabKey, string> = {
  general: 'https://docs.example.com/settings/general',
  writing: 'https://docs.example.com/settings/writing',
  reading: 'https://docs.example.com/settings/reading',
  discussion: 'https://docs.example.com/settings/discussion',
  media: 'https://docs.example.com/settings/media',
  privacy: 'https://docs.example.com/settings/privacy',
  seo: 'https://docs.example.com/settings/seo',
  email: 'https://docs.example.com/settings/email',
  advanced: 'https://docs.example.com/settings/advanced',
}

const TAB_EXAMPLES: Record<TabKey, Record<string, string>> = {
  general: {
    site_name: '我的博客',
    site_description: '一个关于技术和生活的博客',
    site_keywords: '博客,技术,前端,React',
    admin_email: 'admin@example.com',
    timezone: 'Asia/Shanghai',
    language: 'zh-CN',
  },
  writing: {
    default_category: '1',
    default_post_format: 'standard',
    allowed_html_tags: '<p>,<br>,<strong>,<em>,<a>,<img>,<ul>,<ol>,<li>',
  },
  reading: {
    posts_per_page: '10',
    show_excerpt: 'true',
    feed_output: 'summary',
  },
  discussion: {
    allow_comments: 'true',
    require_registration: 'false',
    comment_moderation: '0',
    comment_blacklist: 'spam,test',
  },
  media: {
    max_upload_size: '10',
    auto_thumbnail: 'true',
    allowed_file_types: 'jpg,jpeg,png,gif,webp,pdf,zip',
  },
  privacy: {
    site_visibility: 'public',
    search_engine_visible: 'true',
    force_https: 'true',
  },
  seo: {
    meta_title: '我的博客 - 技术与生活',
    meta_description: '一个分享技术、生活和思考的个人博客',
    meta_keywords: '博客,技术,前端,React,TypeScript',
    og_title: '我的博客',
    og_description: '分享技术与生活',
    twitter_card: 'summary_large_image',
  },
  email: {
    smtp_host: 'smtp.qq.com',
    smtp_port: '465',
    smtp_username: 'noreply@example.com',
    smtp_password: 'your-smtp-password',
    smtp_from: 'noreply@example.com',
  },
  advanced: {
    custom_css: 'body { font-family: sans-serif; }',
    custom_js: 'console.log("Hello");',
    maintenance_mode: 'false',
  },
}

export default function Settings() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<TabKey>('general')
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [hasChanges, setHasChanges] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: getSettings,
  })

  useEffect(() => {
    if (data) {
      setSettings(data)
      setHasChanges(false)
    }
  }, [data])

  const saveMutation = useMutation({
    mutationFn: (obj: Record<string, string>) => updateSettings(obj),
    onSuccess: () => {
      toast.success('设置已保存,缓存已失效')
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] })
      setHasChanges(false)
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || '保存失败'),
  })

  const updateSetting = (key: string, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }))
    setHasChanges(true)
  }

  const loadExample = () => {
    const example = TAB_EXAMPLES[activeTab]
    setSettings((prev) => ({ ...prev, ...example }))
    setHasChanges(true)
    toast.success('已载入配置示例')
  }

  const handleSave = () => {
    saveMutation.mutate(settings)
  }

  const handleReset = () => {
    if (data) {
      setSettings(data)
      setHasChanges(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* 页头 */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">⚙️ 站点设置</h1>
          <p className="text-sm text-gray-400 mt-1">WordPress 风格配置面板 · 保存后即时生效</p>
        </div>
      </div>

      {/* Tab 导航 */}
      <div className="flex items-center gap-1 bg-white border border-gray-100 rounded-lg p-1 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={cn(
              'px-4 py-2 rounded-md text-sm flex items-center gap-2 transition whitespace-nowrap',
              activeTab === tab.key
                ? 'bg-sakura-500 text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-50'
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* 配置内容 */}
      {isLoading ? (
        <div className="card p-8 text-center text-gray-400">加载中...</div>
      ) : (
        <div className="card p-6">
          {/* 配置头部操作 */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              {(() => {
                const TabIcon = TABS.find((t) => t.key === activeTab)?.icon ?? SettingsIcon
                return <TabIcon className="w-5 h-5 text-sakura-500" />
              })()}
              <h2 className="font-bold text-gray-800">
                {TABS.find((t) => t.key === activeTab)?.label}设置
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={loadExample}
                className="text-xs text-sakura-500 hover:underline flex items-center gap-1"
              >
                <FileText className="w-3 h-3" /> 配置示例
              </button>
              <a
                href={TAB_DOCS[activeTab]}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-sakura-500 hover:underline flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" /> 官方文档
              </a>
            </div>
          </div>

          {/* Tab 内容 */}
          <TabContent tab={activeTab} settings={settings} updateSetting={updateSetting} />

          {/* 保存区 */}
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
                <RotateCcw className="w-4 h-4" /> 重置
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
      )}
    </div>
  )
}

// ---------- Tab 内容组件 ----------
function TabContent({
  tab,
  settings,
  updateSetting,
}: {
  tab: TabKey
  settings: Record<string, string>
  updateSetting: (key: string, value: string) => void
}) {
  switch (tab) {
    case 'general':
      return <GeneralTab settings={settings} updateSetting={updateSetting} />
    case 'writing':
      return <WritingTab settings={settings} updateSetting={updateSetting} />
    case 'reading':
      return <ReadingTab settings={settings} updateSetting={updateSetting} />
    case 'discussion':
      return <DiscussionTab settings={settings} updateSetting={updateSetting} />
    case 'media':
      return <MediaTab settings={settings} updateSetting={updateSetting} />
    case 'privacy':
      return <PrivacyTab settings={settings} updateSetting={updateSetting} />
    case 'seo':
      return <SEOTab settings={settings} updateSetting={updateSetting} />
    case 'email':
      return <EmailTab settings={settings} updateSetting={updateSetting} />
    case 'advanced':
      return <AdvancedTab settings={settings} updateSetting={updateSetting} />
  }
}

// ---------- 通用表单组件 ----------
function SettingRow({
  label,
  description,
  children,
}: {
  label: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-start gap-4 py-4 border-b border-gray-50 last:border-0">
      <div className="md:w-64 shrink-0">
        <label className="text-sm font-medium text-gray-800">{label}</label>
        {description && <p className="text-xs text-gray-500 mt-1">{description}</p>}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  )
}

function TextInput({
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full md:max-w-md px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200 font-mono"
    />
  )
}

function Textarea({
  value,
  onChange,
  placeholder,
  rows = 3,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      className="w-full px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200 font-mono resize-none"
    />
  )
}

function Select({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full md:max-w-md px-3 py-2 bg-sakura-50/50 rounded-lg text-sm outline-none focus:ring-2 focus:ring-sakura-200"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}

function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <label className="flex items-center gap-2 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 rounded"
      />
      <span className="text-sm text-gray-600">{label}</span>
    </label>
  )
}

// ---------- 各 Tab 实现 ----------
function GeneralTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="站点标题" description="显示在浏览器标签和页眉">
        <TextInput value={settings.site_name ?? ''} onChange={(v) => updateSetting('site_name', v)} placeholder="站点名称" />
      </SettingRow>
      <SettingRow label="副标题/描述" description="简短描述,用于SEO和页眉">
        <TextInput value={settings.site_description ?? ''} onChange={(v) => updateSetting('site_description', v)} placeholder="站点描述" />
      </SettingRow>
      <SettingRow label="关键词" description="逗号分隔的SEO关键词">
        <TextInput value={settings.site_keywords ?? ''} onChange={(v) => updateSetting('site_keywords', v)} placeholder="博客,技术" />
      </SettingRow>
      <SettingRow label="管理员邮箱" description="接收系统通知的邮箱">
        <TextInput value={settings.admin_email ?? ''} onChange={(v) => updateSetting('admin_email', v)} placeholder="admin@example.com" type="email" />
      </SettingRow>
      <SettingRow label="时区" description="影响日志和文章时间显示">
        <Select
          value={settings.timezone ?? 'Asia/Shanghai'}
          onChange={(v) => updateSetting('timezone', v)}
          options={[
            { value: 'Asia/Shanghai', label: '(UTC+8) 北京/上海' },
            { value: 'Asia/Tokyo', label: '(UTC+9) 东京' },
            { value: 'America/New_York', label: '(UTC-5) 纽约' },
            { value: 'Europe/London', label: '(UTC+0) 伦敦' },
            { value: 'UTC', label: 'UTC' },
          ]}
        />
      </SettingRow>
      <SettingRow label="站点语言" description="前台显示语言">
        <Select
          value={settings.language ?? 'zh-CN'}
          onChange={(v) => updateSetting('language', v)}
          options={[
            { value: 'zh-CN', label: '简体中文' },
            { value: 'zh-TW', label: '繁体中文' },
            { value: 'en-US', label: 'English' },
            { value: 'ja-JP', label: '日本語' },
          ]}
        />
      </SettingRow>
    </div>
  )
}

function WritingTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="默认分类" description="新文章的默认分类">
        <Select
          value={settings.default_category ?? '1'}
          onChange={(v) => updateSetting('default_category', v)}
          options={[
            { value: '1', label: '默认分类' },
            { value: '2', label: '技术' },
            { value: '3', label: '生活' },
          ]}
        />
      </SettingRow>
      <SettingRow label="默认文章格式" description="标准/侧边栏/相册等">
        <Select
          value={settings.default_post_format ?? 'standard'}
          onChange={(v) => updateSetting('default_post_format', v)}
          options={[
            { value: 'standard', label: '标准' },
            { value: 'aside', label: '侧边栏' },
            { value: 'gallery', label: '相册' },
            { value: 'link', label: '链接' },
            { value: 'quote', label: '引用' },
          ]}
        />
      </SettingRow>
      <SettingRow label="允许的 HTML 标签" description="评论中允许使用的HTML标签">
        <Textarea value={settings.allowed_html_tags ?? ''} onChange={(v) => updateSetting('allowed_html_tags', v)} placeholder="<p>,<br>,<strong>" />
      </SettingRow>
    </div>
  )
}

function ReadingTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="每页文章数" description="列表页显示的文章数量">
        <TextInput value={settings.posts_per_page ?? '10'} onChange={(v) => updateSetting('posts_per_page', v)} placeholder="10" type="number" />
      </SettingRow>
      <SettingRow label="列表显示摘要" description="文章列表显示摘要而非全文">
        <Checkbox
          checked={settings.show_excerpt === 'true'}
          onChange={(v) => updateSetting('show_excerpt', String(v))}
          label="在文章列表中显示摘要"
        />
      </SettingRow>
      <SettingRow label="Feed 输出" description="RSS订阅输出方式">
        <Select
          value={settings.feed_output ?? 'summary'}
          onChange={(v) => updateSetting('feed_output', v)}
          options={[
            { value: 'summary', label: '摘要' },
            { value: 'full', label: '全文' },
          ]}
        />
      </SettingRow>
    </div>
  )
}

function DiscussionTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="允许评论" description="是否允许访客发表评论">
        <Checkbox
          checked={settings.allow_comments !== 'false'}
          onChange={(v) => updateSetting('allow_comments', String(v))}
          label="允许文章接收评论"
        />
      </SettingRow>
      <SettingRow label="必须注册" description="访客必须注册并登录才能评论">
        <Checkbox
          checked={settings.require_registration === 'true'}
          onChange={(v) => updateSetting('require_registration', String(v))}
          label="评论者必须注册"
        />
      </SettingRow>
      <SettingRow label="评论审核" description="评论发布前必须人工审核">
        <Checkbox
          checked={settings.comment_moderation === '1'}
          onChange={(v) => updateSetting('comment_moderation', v ? '1' : '0')}
          label="评论必须审核后显示"
        />
      </SettingRow>
      <SettingRow label="评论黑名单" description="包含这些词的评论将被标记为垃圾评论">
        <Textarea value={settings.comment_blacklist ?? ''} onChange={(v) => updateSetting('comment_blacklist', v)} placeholder="垃圾词,每行一个" />
      </SettingRow>
    </div>
  )
}

function MediaTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="上传大小限制 (MB)" description="单个文件的最大上传大小">
        <TextInput value={settings.max_upload_size ?? '10'} onChange={(v) => updateSetting('max_upload_size', v)} placeholder="10" type="number" />
      </SettingRow>
      <SettingRow label="自动生成缩略图" description="上传图片时自动生成缩略图">
        <Checkbox
          checked={settings.auto_thumbnail !== 'false'}
          onChange={(v) => updateSetting('auto_thumbnail', String(v))}
          label="自动生成多种尺寸的缩略图"
        />
      </SettingRow>
      <SettingRow label="允许的文件类型" description="逗号分隔的允许上传的文件扩展名">
        <TextInput value={settings.allowed_file_types ?? ''} onChange={(v) => updateSetting('allowed_file_types', v)} placeholder="jpg,jpeg,png,gif,webp" />
      </SettingRow>
    </div>
  )
}

function PrivacyTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="站点可见性" description="控制站点对访客的可见性">
        <Select
          value={settings.site_visibility ?? 'public'}
          onChange={(v) => updateSetting('site_visibility', v)}
          options={[
            { value: 'public', label: '公开 - 所有人可见' },
            { value: 'registered', label: '仅注册用户' },
            { value: 'private', label: '私密 - 仅管理员' },
          ]}
        />
      </SettingRow>
      <SettingRow label="搜索引擎可见性" description="允许搜索引擎索引本站">
        <Checkbox
          checked={settings.search_engine_visible !== 'false'}
          onChange={(v) => updateSetting('search_engine_visible', String(v))}
          label="允许搜索引擎索引本站"
        />
      </SettingRow>
      <SettingRow label="强制 HTTPS" description="所有请求自动重定向到HTTPS">
        <Checkbox
          checked={settings.force_https === 'true'}
          onChange={(v) => updateSetting('force_https', String(v))}
          label="强制 HTTPS 连接"
        />
      </SettingRow>
    </div>
  )
}

function SEOTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="Meta 标题" description="浏览器标签和搜索结果标题">
        <TextInput value={settings.meta_title ?? ''} onChange={(v) => updateSetting('meta_title', v)} placeholder="站点标题" />
      </SettingRow>
      <SettingRow label="Meta 描述" description="搜索引擎显示的描述文本">
        <Textarea value={settings.meta_description ?? ''} onChange={(v) => updateSetting('meta_description', v)} placeholder="站点描述" />
      </SettingRow>
      <SettingRow label="Meta 关键词" description="逗号分隔的关键词">
        <TextInput value={settings.meta_keywords ?? ''} onChange={(v) => updateSetting('meta_keywords', v)} placeholder="博客,技术" />
      </SettingRow>
      <SettingRow label="Open Graph 标题" description="社交分享时显示的标题">
        <TextInput value={settings.og_title ?? ''} onChange={(v) => updateSetting('og_title', v)} placeholder="OG 标题" />
      </SettingRow>
      <SettingRow label="Open Graph 描述" description="社交分享时显示的描述">
        <TextInput value={settings.og_description ?? ''} onChange={(v) => updateSetting('og_description', v)} placeholder="OG 描述" />
      </SettingRow>
      <SettingRow label="Twitter Card" description="Twitter卡片类型">
        <Select
          value={settings.twitter_card ?? 'summary_large_image'}
          onChange={(v) => updateSetting('twitter_card', v)}
          options={[
            { value: 'summary', label: '摘要卡' },
            { value: 'summary_large_image', label: '摘要+大图' },
            { value: 'app', label: '应用卡' },
            { value: 'player', label: '播放器卡' },
          ]}
        />
      </SettingRow>
    </div>
  )
}

function EmailTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="SMTP 主机" description="SMTP 服务器地址">
        <TextInput value={settings.smtp_host ?? ''} onChange={(v) => updateSetting('smtp_host', v)} placeholder="smtp.example.com" />
      </SettingRow>
      <SettingRow label="SMTP 端口" description="SMTP 服务器端口">
        <TextInput value={settings.smtp_port ?? '465'} onChange={(v) => updateSetting('smtp_port', v)} placeholder="465" type="number" />
      </SettingRow>
      <SettingRow label="SMTP 用户名" description="SMTP 认证用户名">
        <TextInput value={settings.smtp_username ?? ''} onChange={(v) => updateSetting('smtp_username', v)} placeholder="noreply@example.com" />
      </SettingRow>
      <SettingRow label="SMTP 密码" description="SMTP 认证密码">
        <TextInput value={settings.smtp_password ?? ''} onChange={(v) => updateSetting('smtp_password', v)} placeholder="SMTP 密码" type="password" />
      </SettingRow>
      <SettingRow label="发件人地址" description="邮件显示的发件人地址">
        <TextInput value={settings.smtp_from ?? ''} onChange={(v) => updateSetting('smtp_from', v)} placeholder="noreply@example.com" type="email" />
      </SettingRow>
    </div>
  )
}

function AdvancedTab({ settings, updateSetting }: { settings: Record<string, string>; updateSetting: (k: string, v: string) => void }) {
  return (
    <div>
      <SettingRow label="自定义 CSS" description="添加到前台的自定义CSS样式">
        <Textarea value={settings.custom_css ?? ''} onChange={(v) => updateSetting('custom_css', v)} placeholder="body { ... }" rows={5} />
      </SettingRow>
      <SettingRow label="自定义 JS" description="添加到前台的自定义JavaScript">
        <Textarea value={settings.custom_js ?? ''} onChange={(v) => updateSetting('custom_js', v)} placeholder="console.log(...)" rows={5} />
      </SettingRow>
      <SettingRow label="维护模式" description="开启后前台仅管理员可见">
        <Checkbox
          checked={settings.maintenance_mode === 'true'}
          onChange={(v) => updateSetting('maintenance_mode', String(v))}
          label="启用维护模式"
        />
      </SettingRow>
      <SettingRow label="删除所有数据" description="⚠️ 危险操作,将清空所有数据">
        <button
          onClick={() => {
            if (confirm('⚠️ 确认要删除所有数据吗?此操作不可恢复!')) {
              alert('数据删除功能需要在后端实现')
            }
          }}
          className="px-4 py-2 rounded-lg bg-red-50 text-red-500 text-sm hover:bg-red-100"
        >
          🗑️ 删除所有数据
        </button>
      </SettingRow>
    </div>
  )
}
