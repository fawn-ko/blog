"""
站点设置服务 — Anime Blog
DB 为准 + Redis 缓存,运行时可改,前台后台共享
"""
import json  # JSON 序列化与反序列化

from sqlalchemy import select  # SQL 查询构造

from app.database import MasterSessionLocal, SlaveSessionLocal  # 主从数据库会话
from app.models.site_setting import SiteSetting  # 站点设置数据模型
from app.redis_client import get_redis  # Redis 客户端


# ---------- 缓存键 ----------
SETTINGS_CACHE_KEY = "site_settings:all"   # 全量设置缓存键
SETTINGS_CACHE_TTL = 300                    # 缓存5分钟


# ---------- 默认设置(首次启动时初始化) ----------
DEFAULT_SETTINGS = {  # 默认设置字典
    "site_name": "Anime Blog",  # 站点名称
    "site_description": "记录技术与生活的二次元空间",  # 站点描述
}


# ---------- 光标与看板娘(随鼠标)配置 ----------
# 命名空间: cursor_* 鼠标箭头相关; mascot_* 伴随形象相关
# 默认使用项目自带的初音未来立绘 (public/miku-cursor.jpg) 作为光标与看板娘
# 用户可在后台 /admin/cursor-mascot 上传自己的图片替换
# 看板娘图片支持 GIF / 动态 WebP / 静态 PNG/JPG
CURSOR_MASCOT_DEFAULTS: dict = {
    # ----- 鼠标箭头 -----
    "cursor_enabled": "true",          # 是否启用自定义光标
    "cursor_image_url": "/miku-cursor.jpg",  # 光标图片 URL(默认初音未来立绘)
    "cursor_size": "32",               # 显示尺寸(像素)
    "cursor_offset_x": "0",            # 热点 X 偏移(图片坐标)
    "cursor_offset_y": "0",            # 热点 Y 偏移(图片坐标)
    "cursor_hide_native": "true",      # 自定义光标启用时是否隐藏系统光标
    # ----- 伴随形象(看板娘) -----
    "mascot_enabled": "true",          # 是否启用看板娘
    "mascot_image_url": "/uploads/miku-cursor.jpg",  # 看板娘图片 URL(默认初音未来立绘)
    "mascot_size": "96",               # 显示尺寸(像素)
    "mascot_offset_x": "12",           # 相对鼠标 X 偏移
    "mascot_offset_y": "10",           # 相对鼠标 Y 偏移
    "mascot_remove_white_bg": "true",  # 是否去除白底(仅静态图生效,动态图保留)
    "mascot_follow_lag": "0",          # 跟随延迟(0=零延迟,数值越大越有惯性)
    "mascot_dialog_enabled": "true",   # 点击时是否弹出对话气泡
    "mascot_dialog_text": "(´▽`ʃ♡ƪ) 主人要点什么呢?",  # 默认对话文本
    "mascot_dialog_duration": "2200",  # 气泡显示时长(毫秒)
}


def get_cursor_mascot_defaults() -> dict:
    """返回光标与看板娘配置的默认值(深拷贝,避免外部篡改)"""
    return {k: str(v) for k, v in CURSOR_MASCOT_DEFAULTS.items()}  # 拷贝默认配置


async def get_cursor_mascot_config() -> dict:
    """获取光标与看板娘运行配置:先 Redis,缺失回源 DB,缺失项用默认值补全"""
    redis = get_redis()  # 获取 Redis 客户端
    cache_key = "site_settings:cursor_mascot"  # 专用缓存键(独立于通用设置)

    # ---------- 先查 Redis ----------
    if redis:
        cached = await redis.get(cache_key)  # 从 Redis 获取
        if cached:
            try:
                saved = json.loads(cached)  # 反序列化
                return {**get_cursor_mascot_defaults(), **saved}  # 合并默认值
            except Exception:
                pass  # 解析失败则忽略,走 DB

    # ---------- 查 DB ----------
    keys = list(CURSOR_MASCOT_DEFAULTS.keys())  # 需要查询的键列表
    async with SlaveSessionLocal() as session:
        result = await session.execute(
            select(SiteSetting).where(SiteSetting.key.in_(keys))  # 按键列表查询
        )
        rows = result.scalars().all()  # 获取结果

    saved = {r.key: r.value for r in rows}  # 已保存的键值映射
    merged = {**get_cursor_mascot_defaults(), **saved}  # 合并默认值

    # ---------- 写回 Redis ----------
    if redis:
        await redis.setex(cache_key, SETTINGS_CACHE_TTL, json.dumps(merged, ensure_ascii=False))  # 写入缓存

    return merged  # 返回合并后的配置


async def update_cursor_mascot_config(updates: dict, user_id: int) -> dict:
    """批量更新光标与看板娘配置:写 DB + 失效 Redis 缓存"""
    if not isinstance(updates, dict):  # 参数类型校验
        raise ValueError("updates 必须是字典")  # 类型错误

    # 仅允许写入白名单内的键(防 SQL 注入/防污染其他设置)
    allowed = set(CURSOR_MASCOT_DEFAULTS.keys())  # 白名单键集合
    safe_updates = {k: updates[k] for k in updates if k in allowed}  # 过滤
    if not safe_updates:  # 没有有效键
        return await get_cursor_mascot_config()  # 直接返回当前配置

    # 写入数据库(主库)
    async with MasterSessionLocal() as session:
        for key, value in safe_updates.items():
            # 查询是否已存在
            existing = await session.execute(
                select(SiteSetting).where(SiteSetting.key == key)  # 按 key 查询
            )
            setting = existing.scalar_one_or_none()  # 获取已有记录
            if setting:
                setting.value = "" if value is None else str(value)  # 转为字符串
                setting.updated_by = user_id  # 记录更新人
            else:
                session.add(SiteSetting(
                    key=key, value="" if value is None else str(value), updated_by=user_id
                ))
        await session.commit()  # 提交事务

    # ---------- 失效 Redis 缓存(同时清空通用缓存与专用缓存) ----------
    redis = get_redis()  # 获取 Redis 客户端
    if redis:
        await redis.delete("site_settings:cursor_mascot")  # 清专用缓存
        await redis.delete(SETTINGS_CACHE_KEY)              # 清通用缓存(防止有键同存于通用表)

    # 返回最新全量配置
    return await get_cursor_mascot_config()  # 重新读取


async def get_all_settings() -> dict:
    """获取所有站点设置(先 Redis 后 DB,未命中回源并写缓存)"""
    redis = get_redis()  # 获取 Redis 客户端

    # ---------- 先查 Redis ----------
    if redis:
        cached = await redis.get(SETTINGS_CACHE_KEY)  # 从 Redis 获取缓存
        if cached:
            return json.loads(cached)  # 缓存命中,直接返回

    # ---------- 查 DB ----------
    async with SlaveSessionLocal() as session:  # 使用从库读取
        result = await session.execute(select(SiteSetting))  # 查询所有设置
        settings = result.scalars().all()  # 获取列表
        data = {s.key: s.value for s in settings}  # 构造 key -> value 映射

    # 合并默认值(缺失的键用默认值补全)
    merged = {**DEFAULT_SETTINGS, **data}  # 用户设置覆盖默认值

    # ---------- 写回 Redis ----------
    if redis:
        await redis.setex(SETTINGS_CACHE_KEY, SETTINGS_CACHE_TTL, json.dumps(merged, ensure_ascii=False))  # 写入缓存

    return merged


async def update_settings(updates: dict, user_id: int) -> dict:
    """批量更新站点设置(写 DB + 失效 Redis)"""
    async with MasterSessionLocal() as session:  # 使用主库写入
        for key, value in updates.items():  # 遍历要更新的键值对
            # 查询是否已存在
            existing = await session.execute(
                select(SiteSetting).where(SiteSetting.key == key)  # 按 key 查询
            )
            setting = existing.scalar_one_or_none()  # 获取已有记录
            if setting:
                # 已存在: 更新值
                setting.value = str(value)  # 转为字符串存储
                setting.updated_by = user_id  # 记录更新人
            else:
                # 不存在: 新建
                session.add(SiteSetting(
                    key=key, value=str(value), updated_by=user_id  # 新建记录
                ))
        await session.commit()  # 提交事务

    # ---------- 失效 Redis 缓存 ----------
    redis = get_redis()  # 获取 Redis 客户端
    if redis:
        await redis.delete(SETTINGS_CACHE_KEY)  # 删除缓存,下次请求回源 DB

    # 返回最新全量设置
    return await get_all_settings()  # 重新获取最新设置


async def set_setting(key: str, value: str, user_id: int = 1) -> None:
    """设置单个站点设置项(便捷方法,写 DB + 失效 Redis)"""
    async with MasterSessionLocal() as session:
        existing = await session.execute(
            select(SiteSetting).where(SiteSetting.key == key)
        )
        setting = existing.scalar_one_or_none()
        if setting:
            setting.value = str(value)
            setting.updated_by = user_id
        else:
            session.add(SiteSetting(
                key=key, value=str(value), updated_by=user_id
            ))
        await session.commit()

    redis = get_redis()
    if redis:
        await redis.delete(SETTINGS_CACHE_KEY)


# ---------- 仪表盘布局(每个管理员独立,存 Redis) ----------
async def get_dashboard_layout(user_id: int) -> list:
    """获取指定管理员的仪表盘布局(存 Redis,7天过期)"""
    redis = get_redis()  # 获取 Redis 客户端
    if redis:
        cached = await redis.get(f"dashboard:layout:{user_id}")  # 从 Redis 获取布局
        if cached:
            return json.loads(cached)  # 缓存命中,直接返回
    # 默认布局(4个widget 2列布局)
    return [
        {"i": "active-users", "x": 0, "y": 0, "w": 6, "h": 8},  # 活跃用户 widget
        {"i": "posts-growth", "x": 6, "y": 0, "w": 6, "h": 8},  # 文章增长 widget
        {"i": "top-liked", "x": 0, "y": 8, "w": 6, "h": 8},  # 热门文章 widget
        {"i": "trends", "x": 6, "y": 8, "w": 6, "h": 8},  # 趋势 widget
    ]


async def save_dashboard_layout(user_id: int, layout: list) -> None:
    """保存指定管理员的仪表盘布局"""
    redis = get_redis()  # 获取 Redis 客户端
    if redis:
        await redis.setex(
            f"dashboard:layout:{user_id}",  # 缓存键
            7 * 24 * 3600,  # 7天过期
            json.dumps(layout, ensure_ascii=False),  # 序列化布局数据
        )