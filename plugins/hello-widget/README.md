# Hello Widget —— 示例插件

> 演示如何开发一个挂载到管理后台仪表盘的可插拔组件包。

## 功能

- 在仪表盘网格中显示一张问候卡片
- 支持 3 种问候风格（轻松 / 正式 / 二次元）
- 支持实时显示当前时间
- 使用仪表盘透传的统计数据展示站点速览
- 配置可在「插件管理 → 配置」中可视化编辑

## 目录结构

```
plugins/hello-widget/
├── manifest.json          # 插件清单(必需)
├── frontend/
│   └── index.tsx          # 前端入口(必需,默认导出 React 组件)
└── README.md              # 插件说明
```

## 安装与启用

1. **自动发现**：将本目录放在项目根 `plugins/` 下，后端启动时会自动扫描并注册到数据库（默认未启用）。
2. **手动安装**：进入「管理后台 → 插件管理 → 磁盘发现」点击「安装」。
3. **启用**：在「已安装」视图点击「启用」按钮。
4. **配置**：点击「配置」按钮可调整称呼、问候风格、是否显示时间。

启用后刷新仪表盘，问候卡片会出现在可视化网格最下方（可拖拽到任意位置）。

## 接收的 Props

```typescript
interface Props {
  config: {                // 用户配置(已合并默认值)
    name: string
    show_time: boolean
    greeting_style: 'casual' | 'formal' | 'anime'
  }
  data?: AdminStats        // 仪表盘统计数据(仅 dashboard 插槽)
  isLoading?: boolean      // 数据加载中标记
}
```

## 配置 Schema 说明

`manifest.json` 的 `config_schema` 字段描述了用户可调参数，前端会根据 `type` 自动渲染表单：

| type     | 表单控件 | 说明 |
|----------|----------|------|
| string   | 文本输入 | 普通字符串 |
| number   | 数字输入 | 数值类型 |
| boolean  | 开关     | 布尔值 |
| enum     | 下拉选择 | 需提供 `options: [{value, label}]` |

每个字段可包含：`label`（显示名）、`description`（说明）、`default`（默认值）、`placeholder`（占位文本）。

## 修改与热更新

- 修改 `frontend/index.tsx` 后，Vite HMR 会自动刷新仪表盘中的插件组件。
- 修改 `manifest.json` 后，需在「插件管理 → 磁盘发现」重新点击「安装」（会触发版本升级，保留用户配置）。

## 扩展思路

- 添加更多插槽：在 `widget_slots` 中加入 `sidebar`、`post_footer` 等，并实现对应插槽的渲染逻辑。
- 引入第三方库：直接 `import` 即可，Vite 会自动打包。
- 调用后端 API：用 `import api from '@/api/client'` 复用已配置的 axios 实例（自动携带 JWT）。

## 许可证

MIT
