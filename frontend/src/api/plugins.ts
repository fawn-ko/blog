// ===========================================================================
// 插件 API — 管理员操作(列表/安装/启停/配置/卸载/发现) + 公开 widget 查询
// 沿用 api/client 的 axios 实例(自动携带 JWT + 401 自动刷新)
// ===========================================================================
import api from './client'                                      // HTTP 客户端实例

// ---------- 插件信息(管理后台列表/详情用) ----------
export interface PluginInfo {
  id: number                                                     // 插件 ID
  name: string                                                   // 插件唯一标识
  display_name: string                                           // 显示名称
  version: string                                                // 版本号
  description: string | null                                     // 描述
  author: string | null                                          // 作者
  homepage: string | null                                        // 主页 URL
  entry_point: string                                            // 前端入口文件路径
  backend_entry: string | null                                   // 后端入口文件路径
  widget_slots: string[]                                         // 支持的 widget 插槽
  permissions: string[]                                          // 所需权限
  config_schema: Record<string, any>                             // 配置 Schema(JSON Schema)
  default_config: Record<string, any>                            // 默认配置
  user_config: Record<string, any>                               // 当前用户配置
  enabled: boolean                                               // 是否启用
  install_source: string                                         // 安装来源
  installed_at: string                                           // 安装时间
  updated_at: string                                             // 更新时间
  installed_by: number | null                                    // 安装者 ID
}

// ---------- 磁盘发现项(管理后台"安装"页用) ----------
export interface DiscoveredPlugin {
  name: string                                                   // 插件标识
  display_name: string                                           // 显示名称
  version: string                                                // 版本号
  description: string | null                                     // 描述
  author: string | null                                          // 作者
  registered: boolean                                            // 是否已注册到 DB
  enabled: boolean                                               // 是否已启用
}

// ---------- 前端动态加载 widget 用(公开 API) ----------
export interface PluginWidget {
  name: string                                                   // 插件标识
  display_name: string                                           // 显示名称
  version: string                                                // 版本号
  entry_point: string                                            // 前端入口文件路径
  slot: string                                                   // 所属插槽
  config: Record<string, any>                                    // 插件配置
}

// ---------- 安装请求 ----------
export interface PluginInstallRequest {
  name: string                                                   // 要安装的插件名
}

// ---------- 更新请求(启用/禁用) ----------
export interface PluginUpdateRequest {
  enabled?: boolean                                              // 启用/禁用
}

// ==================== 管理员 API ====================

/** 列出所有已注册插件 — GET /api/admin/plugins */
export async function listPlugins(): Promise<PluginInfo[]> {
  return api.get('/admin/plugins')
}

/** 扫描磁盘,返回发现列表(含未注册项) — GET /api/admin/plugins/discover */
export async function discoverPlugins(): Promise<DiscoveredPlugin[]> {
  return api.get('/admin/plugins/discover')
}

/** 安装(注册)插件到 DB — POST /api/admin/plugins */
export async function installPlugin(body: PluginInstallRequest): Promise<PluginInfo> {
  return api.post('/admin/plugins', body)
}

/** 获取插件详情 — GET /api/admin/plugins/:id */
export async function getPlugin(id: number): Promise<PluginInfo> {
  return api.get(`/admin/plugins/${id}`)
}

/** 启用/禁用插件 — PATCH /api/admin/plugins/:id */
export async function updatePlugin(id: number, body: PluginUpdateRequest): Promise<PluginInfo> {
  return api.patch(`/admin/plugins/${id}`, body)
}

/** 更新插件用户配置 — PUT /api/admin/plugins/:id/config */
export async function updatePluginConfig(id: number, config: Record<string, any>): Promise<PluginInfo> {
  return api.put(`/admin/plugins/${id}/config`, { config })
}

/** 卸载插件(从 DB 移除,不删除磁盘文件) — DELETE /api/admin/plugins/:id */
export async function uninstallPlugin(id: number): Promise<void> {
  await api.delete(`/admin/plugins/${id}`)
}

// ==================== 公开 API ====================

/** 获取指定插槽下所有启用插件的 widget 列表 — GET /api/plugins/widgets/:slot */
export async function getSlotWidgets(slot: string): Promise<PluginWidget[]> {
  return api.get(`/plugins/widgets/${slot}`)
}