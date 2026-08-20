"""
插件路由 — Anime Blog

文件功能描述:
    本模块提供两套插件路由:
    1. admin_router(prefix=/admin/plugins):管理员操作,全部需 get_current_admin
       - GET    /admin/plugins                列出所有已注册插件
       - GET    /admin/plugins/discover       扫描磁盘插件目录,返回发现列表
       - POST   /admin/plugins                安装/升级插件(按 name 从磁盘注册到 DB)
       - GET    /admin/plugins/{id}           获取插件详情
       - PATCH  /admin/plugins/{id}           更新插件(启用/禁用)
       - PUT    /admin/plugins/{id}/config    更新插件用户配置
       - DELETE /admin/plugins/{id}           卸载插件(从 DB 移除,不删磁盘文件)
    2. public_router(prefix=/plugins):前端公开查询,无鉴权
       - GET    /plugins/widgets/{slot}       获取指定插槽下启用插件的 widget 列表

依赖关系:
    - import app.api.deps.get_current_admin 管理员权限依赖
    - import app.models.user.User 用户数据模型
    - import app.schemas.plugin(PluginResponse/PluginInstallRequest/PluginUpdateRequest/
      PluginConfigUpdate/DiscoveredPlugin/PluginWidgetResponse)插件 Schema
    - import app.services.plugin_manager(插件管理服务:list_plugins_from_db/get_plugin_by_id/
      get_plugin_by_name/register_plugin/set_plugin_enabled/update_plugin_config/unregister_plugin/
      list_discovered_plugins/discover_plugins_from_disk/get_enabled_widgets_for_slot)
    - import app.utils.pagination(calc_offset/calc_total_pages)分页工具
    - admin_router 与 public_router 由 main.py 挂载到 /api 前缀下

架构作用:
    表现层:接收 HTTP 请求 → 调用 plugin_manager 服务 → 返回 JSON。
    管理员路由负责插件生命周期管理(发现/安装/启停/配置/卸载),
    公开路由仅暴露已启用插件的 widget 渲染信息,供前端动态加载。
"""
from fastapi import APIRouter, Depends, HTTPException, Path, status  # 路由、依赖、异常、路径参数、状态码
from loguru import logger  # 结构化日志

from app.api.deps import get_current_admin  # 管理员权限依赖
from app.models.user import User  # 用户数据模型
from app.schemas.plugin import (  # 插件相关 Schema
    PluginResponse,  # 插件响应
    PluginInstallRequest,  # 安装请求
    PluginUpdateRequest,  # 更新请求
    PluginConfigUpdate,  # 配置更新
    DiscoveredPlugin,  # 已发现插件
    PluginWidgetResponse,  # 插件 widget 响应
)
from app.services.plugin_manager import (  # 插件管理服务
    list_plugins_from_db,  # 从 DB 列出插件
    get_plugin_by_id,  # 按 ID 获取插件
    get_plugin_by_name,  # 按名称获取插件
    register_plugin,  # 注册插件(含升级分支)
    set_plugin_enabled,  # 启用/禁用插件
    update_plugin_config,  # 更新插件配置
    unregister_plugin,  # 卸载插件
    list_discovered_plugins,  # 列出磁盘已发现插件
    discover_plugins_from_disk,  # 扫描磁盘插件清单
    get_enabled_widgets_for_slot,  # 获取插槽下启用的 widget
)
from app.utils.pagination import calc_offset, calc_total_pages  # 分页工具


# ---------- 管理员路由(全部需 get_current_admin) ----------
admin_router = APIRouter(prefix="/admin/plugins", tags=["管理后台-插件"])  # 管理员插件路由


@admin_router.get("", response_model=list[PluginResponse])
async def admin_list_plugins(
    current_user: User = Depends(get_current_admin),  # 当前管理员
):
    """列出所有已注册插件"""
    plugins = await list_plugins_from_db(only_enabled=False)  # 查询全部插件(含禁用)
    logger.info("admin_list_plugins: operator={} count={}", current_user.username, len(plugins))  # 记录日志
    return plugins  # 返回插件列表


@admin_router.get("/discover", response_model=list[DiscoveredPlugin])
async def admin_discover_plugins(
    current_user: User = Depends(get_current_admin),  # 当前管理员
):
    """扫描磁盘插件目录,返回发现列表(含未注册项)"""
    discovered = await list_discovered_plugins()  # 扫描磁盘获取已发现插件
    logger.info(
        "admin_discover_plugins: operator={} total={} registered={}",  # 记录日志
        current_user.username,
        len(discovered),
        sum(1 for d in discovered if d.registered),  # 统计已注册数量
    )
    return discovered  # 返回发现列表


@admin_router.post("", response_model=PluginResponse, status_code=status.HTTP_201_CREATED)
async def admin_install_plugin(
    body: PluginInstallRequest,  # 安装请求数据
    current_user: User = Depends(get_current_admin),  # 当前管理员
):
    """
    安装插件(按 name 从磁盘注册到 DB)
    :raises 404: 磁盘未找到该插件
    :raises 409: 插件已注册(用升级接口)
    """
    # 扫描磁盘查找匹配的清单
    manifests = discover_plugins_from_disk()  # 扫描磁盘获取所有清单
    manifest = next((m for m in manifests if m.name == body.name), None)  # 查找匹配名称的清单
    if not manifest:
        logger.warning("admin_install_plugin 插件不存在: name={} operator={}", body.name, current_user.username)  # 记录警告
        raise HTTPException(status_code=404, detail=f"未在磁盘找到插件: {body.name}")  # 抛出 404

    # 已注册则视为升级(走 register_plugin 的更新分支)
    existing = await get_plugin_by_name(body.name)  # 查询是否已注册
    plugin = await register_plugin(manifest, current_user.id)  # 注册或升级插件
    logger.info(
        "admin_install_plugin {}: {} operator={}",  # 记录日志
        "升级" if existing else "安装", body.name, current_user.username,
    )
    return plugin  # 返回插件信息


@admin_router.get("/{plugin_id}", response_model=PluginResponse)
async def admin_get_plugin(
    plugin_id: int,  # 插件 ID
    current_user: User = Depends(get_current_admin),  # 当前管理员
):
    """获取插件详情"""
    plugin = await get_plugin_by_id(plugin_id)  # 按 ID 查询插件
    if not plugin:
        raise HTTPException(status_code=404, detail="插件不存在")  # 抛出 404
    return plugin  # 返回插件详情


@admin_router.patch("/{plugin_id}", response_model=PluginResponse)
async def admin_update_plugin(
    plugin_id: int,  # 插件 ID
    body: PluginUpdateRequest,  # 更新数据
    current_user: User = Depends(get_current_admin),  # 当前管理员
):
    """更新插件(目前仅支持启用/禁用)"""
    try:
        plugin = await set_plugin_enabled(plugin_id, body.enabled if body.enabled is not None else False)  # 设置启用状态
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))  # 插件不存在抛出 404
    logger.info(
        "admin_update_plugin: id={} enabled={} operator={}",  # 记录日志
        plugin_id, plugin.enabled, current_user.username,
    )
    return plugin  # 返回更新后的插件


@admin_router.put("/{plugin_id}/config", response_model=PluginResponse)
async def admin_update_plugin_config(
    plugin_id: int,  # 插件 ID
    body: PluginConfigUpdate,  # 配置更新数据
    current_user: User = Depends(get_current_admin),  # 当前管理员
):
    """更新插件用户配置"""
    try:
        plugin = await update_plugin_config(plugin_id, body.config)  # 更新插件配置
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))  # 插件不存在抛出 404
    logger.info(
        "admin_update_plugin_config: id={} name={} operator={}",  # 记录日志
        plugin_id, plugin.name, current_user.username,
    )
    return plugin  # 返回更新后的插件


@admin_router.delete("/{plugin_id}", status_code=status.HTTP_204_NO_CONTENT)
async def admin_uninstall_plugin(
    plugin_id: int,  # 插件 ID
    current_user: User = Depends(get_current_admin),  # 当前管理员
):
    """卸载插件(从 DB 移除,不删除磁盘文件)"""
    try:
        name = await unregister_plugin(plugin_id)  # 卸载插件并获取名称
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))  # 插件不存在抛出 404
    logger.info("admin_uninstall_plugin: id={} name={} operator={}", plugin_id, name, current_user.username)  # 记录日志


# ---------- 公开路由(无鉴权,前端动态加载用) ----------
public_router = APIRouter(prefix="/plugins", tags=["插件"])  # 公开插件路由


@public_router.get("/widgets/{slot}", response_model=list[PluginWidgetResponse])
async def public_get_widgets(
    slot: str = Path(..., description="插槽名: dashboard/sidebar/post_footer 等"),  # 插槽路径参数
):
    """
    获取指定插槽下所有启用插件的 widget 列表(前端动态加载入口)
    无鉴权: 仅返回已启用插件的渲染所需信息,不含敏感配置
    """
    widgets = await get_enabled_widgets_for_slot(slot)  # 获取插槽下启用的 widget
    return widgets  # 返回 widget 列表
