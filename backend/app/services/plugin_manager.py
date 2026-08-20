"""
插件管理服务 — Anime Blog
负责磁盘插件发现、DB 注册、配置管理、启停控制、前端 widget 查询
所有插件物理目录位于项目根 plugins/<name>/(通过 PLUGINS_DIR 配置)
"""
import json  # JSON 序列化与反序列化
import os  # 操作系统接口
from pathlib import Path  # 路径处理
from typing import Optional  # 可选类型标注

from sqlalchemy import select  # SQL 查询构造
from loguru import logger  # 结构化日志记录

from app.config import settings  # 应用配置
from app.database import MasterSessionLocal, SlaveSessionLocal  # 主从数据库会话
from app.models.plugin import Plugin  # 插件数据模型
from app.redis_client import get_redis  # Redis 客户端
from app.schemas.plugin import PluginManifest, DiscoveredPlugin  # 插件 Schema


# ---------- 常量 ----------
# 插件磁盘根目录(项目根/plugins/)
PLUGINS_DIR = Path(getattr(settings, "PLUGINS_DIR", None) or Path(__file__).resolve().parents[3] / "plugins")  # 插件根目录路径
# Redis 缓存键
ENABLED_PLUGINS_CACHE_KEY = "plugins:enabled:all"   # 全量启用插件列表缓存键
WIDGETS_CACHE_KEY_PREFIX = "plugins:widgets:slot:"  # 按插槽分组的 widget 列表缓存键前缀
CACHE_TTL = 60  # 60秒缓存(插件变更时手动失效)


# ---------- 磁盘扫描 ----------
def _parse_manifest(plugin_dir: Path) -> Optional[PluginManifest]:
    """读取并校验插件 manifest.json,失败返回 None"""
    manifest_path = plugin_dir / "manifest.json"  # 拼接清单文件路径
    if not manifest_path.is_file():
        # 缺少清单文件: 跳过(目录可能是临时文件或非插件目录)
        return None
    try:
        with open(manifest_path, "r", encoding="utf-8") as f:  # 以 UTF-8 读取清单文件
            data = json.load(f)  # 解析 JSON 内容
        # 必填字段校验
        if not data.get("name") or not data.get("display_name"):
            logger.warning("插件清单缺少必填字段: {}", manifest_path)  # 记录警告
            return None
        return PluginManifest(**data)  # 构造并返回 PluginManifest 对象
    except (json.JSONDecodeError, ValueError) as e:
        logger.warning("插件清单解析失败: {} err={}", manifest_path, e)  # 记录警告
        return None


def discover_plugins_from_disk() -> list[PluginManifest]:
    """扫描 PLUGINS_DIR 下所有合法插件目录,返回清单列表"""
    if not PLUGINS_DIR.is_dir():
        # 插件目录不存在: 视为空(允许无插件运行)
        return []
    manifests = []  # 存储发现的插件清单
    for entry in sorted(PLUGINS_DIR.iterdir()):  # 按名称排序遍历目录
        if not entry.is_dir() or entry.name.startswith("."):
            # 跳过文件和隐藏目录
            continue
        m = _parse_manifest(entry)  # 解析清单
        if m:
            manifests.append(m)  # 添加到列表
    return manifests


async def list_discovered_plugins() -> list[DiscoveredPlugin]:
    """合并磁盘与 DB 信息,返回发现列表(供前端"安装插件"页用)"""
    manifests = discover_plugins_from_disk()  # 从磁盘获取所有清单
    # 一次性查 DB,避免逐个查询
    async with SlaveSessionLocal() as session:  # 使用从库读取
        result = await session.execute(select(Plugin))  # 查询所有插件
        db_plugins = {p.name: p for p in result.scalars().all()}  # 构造 name -> plugin 映射

    discovered = []  # 存储发现的插件信息
    for m in manifests:  # 遍历磁盘清单
        p = db_plugins.get(m.name)  # 查找 DB 中对应记录
        discovered.append(DiscoveredPlugin(
            name=m.name,  # 插件名
            display_name=m.display_name,  # 显示名
            version=m.version,  # 版本号
            description=m.description,  # 描述
            author=m.author,  # 作者
            registered=p is not None,  # 是否已注册
            enabled=p.enabled if p else False,  # 是否启用
        ))
    return discovered


# ---------- DB 操作 ----------
async def list_plugins_from_db(only_enabled: bool = False) -> list[Plugin]:
    """从 DB 查询插件列表"""
    async with SlaveSessionLocal() as session:  # 使用从库读取
        stmt = select(Plugin).order_by(Plugin.installed_at.desc())  # 按安装时间倒序
        if only_enabled:
            stmt = stmt.where(Plugin.enabled.is_(True))  # 过滤已启用的
        result = await session.execute(stmt)  # 执行查询
        return result.scalars().all()  # 返回结果列表


async def get_plugin_by_id(plugin_id: int) -> Optional[Plugin]:
    """按 ID 查询插件"""
    async with SlaveSessionLocal() as session:  # 使用从库读取
        return await session.get(Plugin, plugin_id)  # 按主键查询


async def get_plugin_by_name(name: str) -> Optional[Plugin]:
    """按 name 查询插件"""
    async with SlaveSessionLocal() as session:  # 使用从库读取
        result = await session.execute(select(Plugin).where(Plugin.name == name))  # 按名称查询
        return result.scalar_one_or_none()  # 返回单条记录或 None


async def register_plugin(manifest: PluginManifest, installed_by: int) -> Plugin:
    """
    将磁盘插件注册到 DB(已存在则更新版本/元信息,保留用户配置)
    """
    async with MasterSessionLocal() as session:  # 使用主库写入
        existing = await session.execute(select(Plugin).where(Plugin.name == manifest.name))  # 查询是否已存在
        plugin = existing.scalar_one_or_none()  # 获取已有记录

        if plugin:
            # 已注册: 更新元信息(保留 user_config/enabled 状态)
            plugin.display_name = manifest.display_name  # 更新显示名
            plugin.version = manifest.version  # 更新版本
            plugin.description = manifest.description  # 更新描述
            plugin.author = manifest.author  # 更新作者
            plugin.homepage = manifest.homepage  # 更新主页
            plugin.entry_point = manifest.entry_point  # 更新前端入口
            plugin.backend_entry = manifest.backend_entry  # 更新后端入口
            plugin.widget_slots = json.dumps(manifest.widget_slots, ensure_ascii=False)  # 序列化 widget 插槽
            plugin.permissions = json.dumps(manifest.permissions, ensure_ascii=False)  # 序列化权限
            plugin.config_schema = json.dumps(manifest.config_schema, ensure_ascii=False)  # 序列化配置 Schema
            plugin.default_config = json.dumps(manifest.default_config, ensure_ascii=False)  # 序列化默认配置
            logger.info("register_plugin 升级: name={} version={}", manifest.name, manifest.version)  # 记录升级日志
        else:
            # 新注册
            plugin = Plugin(
                name=manifest.name,  # 插件名
                display_name=manifest.display_name,  # 显示名
                version=manifest.version,  # 版本
                description=manifest.description,  # 描述
                author=manifest.author,  # 作者
                homepage=manifest.homepage,  # 主页
                entry_point=manifest.entry_point,  # 前端入口
                backend_entry=manifest.backend_entry,  # 后端入口
                widget_slots=json.dumps(manifest.widget_slots, ensure_ascii=False),  # 序列化 widget 插槽
                permissions=json.dumps(manifest.permissions, ensure_ascii=False),  # 序列化权限
                config_schema=json.dumps(manifest.config_schema, ensure_ascii=False),  # 序列化配置 Schema
                default_config=json.dumps(manifest.default_config, ensure_ascii=False),  # 序列化默认配置
                # 首次安装用户配置 = 默认配置
                user_config=json.dumps(manifest.default_config, ensure_ascii=False),  # 用户配置初始化为默认
                enabled=False,   # 默认不启用,需管理员手动开
                install_source="local",  # 安装来源:本地
                installed_by=installed_by,  # 安装人 ID
            )
            session.add(plugin)  # 添加到会话
            logger.info("register_plugin 新装: name={} version={}", manifest.name, manifest.version)  # 记录安装日志

        await session.commit()  # 提交事务
        await session.refresh(plugin)  # 刷新对象获取 DB 生成的字段

    # 注册/升级后失效缓存
    await invalidate_plugin_cache()  # 清空插件缓存
    return plugin


async def set_plugin_enabled(plugin_id: int, enabled: bool) -> Plugin:
    """启用/禁用插件"""
    async with MasterSessionLocal() as session:  # 使用主库写入
        plugin = await session.get(Plugin, plugin_id)  # 按 ID 查询
        if not plugin:
            raise ValueError("插件不存在")  # 不存在则抛异常
        plugin.enabled = enabled  # 更新启用状态
        await session.commit()  # 提交事务
        await session.refresh(plugin)  # 刷新对象
        logger.info("set_plugin_enabled: name={} enabled={}", plugin.name, enabled)  # 记录日志

    await invalidate_plugin_cache()  # 失效缓存
    return plugin


async def update_plugin_config(plugin_id: int, config: dict) -> Plugin:
    """更新插件用户配置"""
    async with MasterSessionLocal() as session:  # 使用主库写入
        plugin = await session.get(Plugin, plugin_id)  # 按 ID 查询
        if not plugin:
            raise ValueError("插件不存在")  # 不存在则抛异常
        plugin.user_config = json.dumps(config, ensure_ascii=False)  # 序列化并更新用户配置
        await session.commit()  # 提交事务
        await session.refresh(plugin)  # 刷新对象
        logger.info("update_plugin_config: name={} keys={}", plugin.name, list(config.keys()))  # 记录日志

    # 配置变更只失效 widget 缓存(不影响插件列表)
    await invalidate_plugin_cache()  # 失效缓存
    return plugin


async def unregister_plugin(plugin_id: int) -> str:
    """从 DB 注销插件(不删除磁盘文件)"""
    async with MasterSessionLocal() as session:  # 使用主库写入
        plugin = await session.get(Plugin, plugin_id)  # 按 ID 查询
        if not plugin:
            raise ValueError("插件不存在")  # 不存在则抛异常
        name = plugin.name  # 保存名称用于返回
        await session.delete(plugin)  # 删除记录
        await session.commit()  # 提交事务
        logger.info("unregister_plugin: name={}", name)  # 记录日志

    await invalidate_plugin_cache()  # 失效缓存
    return name


# ---------- 前端 widget 查询 ----------
async def get_enabled_widgets_for_slot(slot: str) -> list[dict]:
    """
    获取指定插槽下所有启用插件的 widget 列表(供前端动态加载)
    每条记录包含: name/display_name/version/entry_point/slot/config
    """
    redis = get_redis()  # 获取 Redis 客户端
    cache_key = f"{WIDGETS_CACHE_KEY_PREFIX}{slot}"  # 构造缓存键

    # ---------- 先查 Redis ----------
    if redis:
        cached = await redis.get(cache_key)  # 从 Redis 获取缓存
        if cached:
            return json.loads(cached)  # 缓存命中,直接返回

    # ---------- 查 DB: 启用插件且声明了该插槽 ----------
    async with SlaveSessionLocal() as session:  # 使用从库读取
        result = await session.execute(
            select(Plugin).where(Plugin.enabled.is_(True))  # 查询所有已启用的插件
        )
        plugins = result.scalars().all()  # 获取列表

    widgets = []  # 存储 widget 列表
    for p in plugins:  # 遍历每个插件
        try:
            slots = json.loads(p.widget_slots) if p.widget_slots else []  # 解析插件声明的插槽
        except json.JSONDecodeError:
            slots = []  # 解析失败则视为无插槽
        if slot not in slots:
            continue  # 不包含该插槽则跳过
        # 合并默认配置 + 用户配置(用户配置覆盖默认值)
        try:
            default_cfg = json.loads(p.default_config) if p.default_config else {}  # 解析默认配置
        except json.JSONDecodeError:
            default_cfg = {}  # 解析失败则为空字典
        try:
            user_cfg = json.loads(p.user_config) if p.user_config else {}  # 解析用户配置
        except json.JSONDecodeError:
            user_cfg = {}  # 解析失败则为空字典
        merged_config = {**default_cfg, **user_cfg}  # 用户配置覆盖默认配置

        widgets.append({
            "name": p.name,  # 插件名
            "display_name": p.display_name,  # 显示名
            "version": p.version,  # 版本
            "entry_point": p.entry_point,  # 前端入口文件
            "slot": slot,  # 插槽名
            "config": merged_config,  # 合并后的配置
        })

    # ---------- 写回 Redis ----------
    if redis:
        await redis.setex(cache_key, CACHE_TTL, json.dumps(widgets, ensure_ascii=False))  # 写入 Redis 缓存

    return widgets


# ---------- 缓存失效 ----------
async def invalidate_plugin_cache() -> None:
    """失效所有插件相关缓存(插件变更时调用)"""
    redis = get_redis()  # 获取 Redis 客户端
    if not redis:
        return  # Redis 不可用则跳过
    await redis.delete(ENABLED_PLUGINS_CACHE_KEY)  # 删除全量启用插件缓存
    # 失效所有插槽缓存(键前缀扫描)
    async for key in redis.scan_iter(match=f"{WIDGETS_CACHE_KEY_PREFIX}*", count=100):  # 扫描所有插槽缓存键
        await redis.delete(key)  # 逐个删除
    logger.debug("invalidate_plugin_cache: 已清空插件缓存")  # 记录日志


# ---------- 启动时自检 ----------
async def auto_register_plugins_on_startup() -> None:
    """
    应用启动钩子: 扫描磁盘插件,自动注册新增项(不自动启用)
    用于支持"放入目录即发现"的本地开发体验
    """
    manifests = discover_plugins_from_disk()  # 扫描磁盘插件
    if not manifests:
        return  # 无插件则跳过
    # 取首个管理员 ID 作为安装人(若无可跳过)
    async with SlaveSessionLocal() as session:  # 使用从库查询
        from app.models.user import User  # 延迟导入
        result = await session.execute(select(User).where(User.role == "admin").limit(1))  # 查询首个管理员
        admin = result.scalar_one_or_none()  # 获取管理员
        if not admin:
            logger.warning("auto_register_plugins: 无管理员,跳过自动注册")  # 记录警告
            return
        admin_id = admin.id  # 保存管理员 ID

    for m in manifests:  # 遍历所有插件清单
        existing = await get_plugin_by_name(m.name)  # 查询是否已注册
        if not existing:
            logger.info("auto_register_plugins: 自动注册 {}", m.name)  # 记录日志
            await register_plugin(m, admin_id)  # 注册新插件
        elif existing.version != m.version:
            # 版本变化: 升级
            logger.info("auto_register_plugins: 检测到升级 {} {}→{}",
                        m.name, existing.version, m.version)  # 记录日志
            await register_plugin(m, admin_id)  # 升级插件