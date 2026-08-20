# 插件开发指南

> Anime Blog 的可插拔组件包系统允许第三方在不修改核心代码的前提下，向前端注入自定义组件（仪表盘 widget、侧边栏模块、文章末尾内容等）。

## 目录

- [架构概览](#架构概览)
- [快速开始](#快速开始)
- [插件清单 manifest.json](#插件清单-manifestjson)
- [前端入口开发](#前端入口开发)
- [配置 Schema](#配置-schema)
- [插槽列表](#插槽列表)
- [后端 API](#后端-api)
- [开发工作流](#开发工作流)
- [调试与排查](#调试与排查)
- [最佳实践](#最佳实践)

---

## 架构概览

```
┌─────────────────────────────────────────────────────────┐
│                   管理后台 /admin/plugins                │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐     │
│  │ 已安装列表   │  │ 磁盘发现    │  │ 配置抽屉    │     │
│  └─────────────┘  └─────────────┘  └─────────────┘     │
└──────────┬──────────────────┬──────────────────┬────────┘
           │                  │                  │
           ▼                  ▼                  ▼
   GET /admin/plugins   POST /admin/plugins   PUT /admin/plugins/{id}/config
           │                  │                  │
           ▼                  ▼                  ▼
┌─────────────────────────────────────────────────────────┐
│             后端 plugin_manager 服务                     │
│  扫描磁盘 → 注册 DB → 启停控制 → 配置管理 → 缓存失效    │
└──────────┬──────────────────────────────────────────────┘
           │
           ▼
   GET /plugins/widgets/{slot}  (公开,前端动态加载)
           │
           ▼
┌─────────────────────────────────────────────────────────┐
│             前端 PluginLoader (React.lazy + 错误边界)    │
│  根据 entry_point 动态 import 插件入口 → 渲染到插槽      │
└─────────────────────────────────────────────────────────┘
```

**核心设计原则**：
1. **磁盘即发现**：把插件目录放入 `plugins/` 即可被扫描，重启后端自动注册。
2. **DB 为状态**：启用状态、用户配置存在 DB，磁盘文件只描述能力。
3. **零停机启停**：启用/禁用仅切换 DB 标志，前端 60 秒内拉取到新列表。
4. **错误隔离**：每个插件 widget 被 `ErrorBoundary` 包裹，单个插件崩溃不影响主应用。

---

## 快速开始

最快的方式是复制示例插件：

```bash
# 1. 复制示例插件目录
cp -r plugins/hello-widget plugins/my-widget

# 2. 修改 manifest.json 中的 name/display_name/description
# 3. 修改 frontend/index.tsx 实现你的组件
# 4. 重启后端(开发模式自动扫描注册)
# 5. 进入 管理后台 → 插件管理 → 磁盘发现 → 安装 → 启用
```

---

## 插件清单 manifest.json

每个插件必须有一个 `manifest.json`，描述元信息、入口、配置：

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `name` | string | ✅ | 唯一标识（slug 风格，对应目录名） |
| `display_name` | string | ✅ | 显示名称 |
| `version` | string | | 语义化版本号（默认 `0.1.0`） |
| `description` | string | | 插件描述 |
| `author` | string | | 作者 |
| `homepage` | string | | 主页/仓库地址 |
| `entry_point` | string | | 前端入口相对路径（默认 `frontend/index.tsx`） |
| `backend_entry` | string | | 后端入口相对路径（可选，如 `backend/hooks.py`） |
| `widget_slots` | string[] | | 可挂载的插槽列表 |
| `permissions` | string[] | | 所需权限（预留） |
| `config_schema` | object | | 用户配置表单 schema |
| `default_config` | object | | 默认配置（首次安装时初始化用户配置） |

**示例**：

```json
{
  "name": "weather-widget",
  "display_name": "天气小部件",
  "version": "1.0.0",
  "description": "在仪表盘显示当前天气",
  "author": "Anime Blog Team",
  "entry_point": "frontend/index.tsx",
  "widget_slots": ["dashboard"],
  "config_schema": {
    "city": {
      "type": "string",
      "label": "城市",
      "default": "上海"
    },
    "units": {
      "type": "enum",
      "label": "温度单位",
      "default": "celsius",
      "options": [
        { "value": "celsius", "label": "摄氏度" },
        { "value": "fahrenheit", "label": "华氏度" }
      ]
    }
  },
  "default_config": {
    "city": "上海",
    "units": "celsius"
  }
}
```

---

## 前端入口开发

入口文件默认为 `frontend/index.tsx`，必须**默认导出一个 React 组件**：

```tsx
import { useEffect, useState } from 'react'

interface Props {
  config: Record<string, any>      // 用户配置(已合并默认值)
  data?: any                       // 仪表盘统计数据(仅 dashboard 插槽)
  isLoading?: boolean              // 数据加载中
}

export default function MyWidget({ config, data, isLoading }: Props) {
  return (
    <div className="p-4">
      <h3>城市: {config.city}</h3>
      {/* ... */}
    </div>
  )
}
```

**可用资源**：
- 直接 `import` 项目内任何模块（如 `@/api/client`、`@/lib/utils`），Vite 会自动打包
- 使用 `lucide-react` 图标、`recharts` 图表、`react-hot-toast` 通知等已安装依赖
- 使用项目预设的 Tailwind 类（如 `card`、`btn-primary`、`text-sakura-500`）

**TypeScript 提示**：
建议为 `config` 定义明确的接口类型，并在 `manifest.json` 的 `config_schema` 与接口之间保持同步。

---

## 配置 Schema

`config_schema` 描述了用户可调参数，前端会根据 `type` 字段自动渲染对应表单控件：

### 支持的字段类型

| type | 表单控件 | JSON 示例 |
|------|----------|-----------|
| `string` | 文本输入 | `{"type":"string","label":"名称","default":"默认"}` |
| `number` | 数字输入 | `{"type":"number","label":"数量","default":10}` |
| `boolean` | 开关 | `{"type":"boolean","label":"启用","default":true}` |
| `enum` | 下拉选择 | `{"type":"enum","label":"风格","default":"a","options":[{"value":"a","label":"A"},{"value":"b","label":"B"}]}` |

### 字段属性

每个字段可包含以下属性：

| 属性 | 说明 |
|------|------|
| `label` | 显示名（中文，给用户看） |
| `description` | 详细说明（小字提示） |
| `default` | 默认值（首次安装时写入 `user_config`） |
| `placeholder` | 占位文本（仅 string/number） |
| `options` | 选项列表（仅 enum，每项 `{value, label}`） |

---

## 插槽列表

当前系统内置的插槽（可在 `widget_slots` 中声明）：

| 插槽名 | 渲染位置 | 透传的 props |
|--------|----------|--------------|
| `dashboard` | 管理后台仪表盘网格 | `config`, `data`(AdminStats), `isLoading` |
| `sidebar` | 前台侧边栏（预留） | `config` |
| `post_footer` | 文章详情末尾（预留） | `config`, `post`(PostResponse) |

**预留插槽**：`sidebar` 与 `post_footer` 已在后端 API 支持，前端渲染组件 `<PluginSlot slot="sidebar" />` 即可激活。需要在前台对应位置插入该组件。

### 在前台使用插件插槽

```tsx
import { PluginSlot } from '@/plugins/PluginLoader'

function PostDetail() {
  return (
    <article>
      {/* 文章内容 */}
      <PluginSlot slot="post_footer" extraProps={{ postId: 123 }} />
    </article>
  )
}
```

`extraProps` 会透传给每个插件 widget，插件可自行决定是否使用。

---

## 后端 API

### 管理员接口（需 `admin` 角色）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/admin/plugins` | 列出所有已注册插件 |
| GET | `/api/admin/plugins/discover` | 扫描磁盘，返回发现列表 |
| POST | `/api/admin/plugins` | 安装（注册）插件，body: `{"name":"..."}` |
| GET | `/api/admin/plugins/{id}` | 获取插件详情 |
| PATCH | `/api/admin/plugins/{id}` | 启用/禁用，body: `{"enabled":true}` |
| PUT | `/api/admin/plugins/{id}/config` | 更新用户配置，body: `{"config":{...}}` |
| DELETE | `/api/admin/plugins/{id}` | 卸载（从 DB 移除，不删磁盘） |

### 公开接口（无鉴权）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/plugins/widgets/{slot}` | 获取指定插槽下所有启用插件的 widget 列表 |

**响应示例**（`/api/plugins/widgets/dashboard`）：

```json
[
  {
    "name": "hello-widget",
    "display_name": "问候小部件",
    "version": "1.0.0",
    "entry_point": "frontend/index.tsx",
    "slot": "dashboard",
    "config": {
      "name": "站长",
      "show_time": true,
      "greeting_style": "casual"
    }
  }
]
```

---

## 开发工作流

### 1. 创建插件骨架

```
plugins/
└── my-widget/
    ├── manifest.json
    └── frontend/
        └── index.tsx
```

### 2. 编写清单与组件

参考 [插件清单](#插件清单-manifestjson) 与 [前端入口开发](#前端入口开发) 章节。

### 3. 启动开发环境

```bash
# 后端(开发模式,SQLite+fakeredis,自动建表+自动扫描插件)
cd backend
uvicorn app.main:app --reload --port 8000

# 前端(Vite HMR,修改插件代码即时刷新)
cd frontend
npm run dev
```

后端启动时会自动扫描 `plugins/` 目录，新插件入库（默认未启用）。

### 4. 启用插件

浏览器访问 `http://localhost:5173/admin/plugins`：
1. 切到「磁盘发现」视图 → 看到你的插件
2. 点击「安装」（注册到 DB）
3. 切到「已安装」视图 → 点击「启用」
4. 若有配置项，点击「配置」调整参数

### 5. 验证渲染

进入 `/admin`（仪表盘），你的插件 widget 应出现在网格最下方。可拖拽到任意位置。

### 6. 迭代开发

- 修改 `frontend/index.tsx` → Vite HMR 自动刷新
- 修改 `manifest.json` → 回到「磁盘发现」点「安装」触发升级（保留用户配置）
- 修改 `default_config` → 已安装插件的 `user_config` 不会被覆盖，需手动重置或卸载重装

---

## 调试与排查

### 插件未出现在「磁盘发现」

1. 检查 `plugins/<name>/manifest.json` 是否存在且 JSON 合法
2. 检查 `name` 和 `display_name` 是否填写
3. 查看后端日志：`logger.warning("插件清单解析失败: ...")` 会输出具体错误
4. 确认插件目录名与 `manifest.name` 一致（建议但不强制）

### 启用后仪表盘不显示

1. 打开浏览器 DevTools Network，检查 `GET /api/plugins/widgets/dashboard` 是否返回你的插件
2. 若返回为空：检查 DB 中 `enabled` 是否为 `true`，`widget_slots` 是否包含 `dashboard`
3. 若返回有数据但未渲染：检查控制台是否有错误，可能是入口文件未找到
4. 检查入口文件路径：`/plugins/<name>/frontend/index.tsx`（规范）或 `/src/plugins/installed/<name>/index.tsx`（兼容）

### 插件渲染崩溃

- 错误边界会捕获异常并显示「插件「xxx」崩溃」红色卡片，不影响其他 widget
- 查看 DevTools Console 获取完整堆栈（`[Plugin xxx] 渲染失败:` 前缀）
- 常见原因：
  - `config` 字段未定义导致访问 `config.xxx` 报错 → 加默认值或可选链 `config?.xxx`
  - `data` 为 `undefined` 时访问 `data.summary` → 用 `data?.summary`
  - 默认导出写成了命名导出 → 改为 `export default function ...`

### 配置修改不生效

- 后端有 60 秒 Redis 缓存，修改配置后可能延迟最多 60 秒生效
- 想立即生效：在「插件管理」点「刷新」或重启后端
- 前端 React Query 也有 60 秒刷新间隔，可手动刷新页面

---

## 最佳实践

### 1. 配置的向后兼容

新增配置字段时，给一个合理的 `default` 值。已安装的插件 `user_config` 不会自动获得新字段，前端代码应使用 `config.newField ?? defaultValue` 兜底。

### 2. 错误隔离

不要在组件顶层抛错。所有可能失败的操作（API 调用、JSON 解析）都应 try-catch，并在失败时显示降级 UI。

### 3. 性能考虑

- 避免在渲染期间发请求，用 `useEffect` + `useQuery`
- 重计算用 `useMemo`，避免每次仪表盘刷新都重复计算
- 大列表用虚拟滚动（如 `@tanstack/react-virtual`）

### 4. 安全性

- 插件代码运行在前端，拥有与主应用相同的权限（可调用所有 API）
- 不要在插件中调用未鉴权的第三方接口（CORS 问题）
- 不要硬编码密钥或敏感信息

### 5. 版本管理

- 每次发布新版本递增 `manifest.version`
- 后端启动时会比对 DB 中的版本与磁盘版本，不一致则自动升级（保留 `user_config` 和 `enabled`）
- 重大变更（如配置字段重命名）需在 README 中说明迁移步骤

### 6. 包大小

- 插件代码会被 Vite 单独打包成 chunk，按需加载
- 避免引入过大的依赖（如完整的 moment.js、lodash 全量）
- 优先使用项目已安装的依赖（recharts、lucide-react、dayjs 等）

---

## 后续扩展方向

- **插件市场**：远程仓库支持一键安装（`install_source: "market"`）
- **后端钩子**：`backend_entry` 加载并注册 FastAPI 路由/中间件/事件监听
- **权限模型**：`permissions` 字段细粒度控制插件可调用的 API
- **沙箱隔离**：用 iframe 或 Web Worker 隔离插件代码，防止样式污染和性能影响
- **主题适配**：插件读取当前主题（sakura/dark）并自动切换样式
