"""
管理员路由 — Anime Blog

文件功能描述:
    本模块提供 /admin 前缀下的后台管理端点(全部需 get_current_admin 管理员权限):
    - 仪表盘统计:GET /admin/stats(聚合统计,60s 缓存)
    - 用户管理:GET/POST/PATCH/DELETE /admin/users,POST /admin/users/{id}/reset-password
    - 登录日志:GET /admin/login-logs(多条件筛选+分页)
    - 审计日志:GET /admin/audit-logs、POST /admin/audit-logs/analyze(AI 分析)、GET /admin/audit-logs/risk-map
    - 站点设置:GET/PUT /admin/settings
    - 仪表盘布局:GET/PUT /admin/dashboard/layout
    - 文章管理:GET /admin/posts/{post_id}(编辑器加载用)
    - 数据库主备:GET /admin/database/status、POST /admin/database/failover
    - Nginx:GET /admin/nginx/status、POST /admin/nginx/reload、POST /admin/nginx/restart
    - Redis:GET /admin/redis/status、GET /admin/redis/keys、DELETE /admin/redis/keys/{key}、POST /admin/redis/flush
    - AI 配置:GET/PUT /admin/ai-config、POST /admin/ai-config/test

依赖关系:
    - import app.config.settings / app.database(get_db/get_master_db/master_engine/slave_engine)
    - import app.core.cache(cache_get/cache_set/cache_delete)/app.core.security(hash_password/verify_password)
    - import app.api.deps.get_current_admin 管理员权限依赖
    - import app.redis_client.get_redis Redis 客户端
    - import app.models(User/Post/Comment/LoginLog/AuditLog)数据模型
    - import app.schemas.admin(大量管理后台 Schema) / app.schemas.post.PostResponse
    - import app.services.site_settings(get_all_settings/update_settings/get_dashboard_layout/save_dashboard_layout)
    - import app.services.ai_audit(analyze_audit_logs/classify_log_risk)AI 审计服务
    - import app.utils.pagination(calc_offset/calc_total_pages)分页工具
    - 被 main.py 挂载到 /api/admin 前缀

架构作用:
    表现层:接收 HTTP 请求 → 调用 service/model → 返回 JSON。
    涵盖运营后台所需的可视化与管理能力,聚合统计走缓存,写操作落主库,
    AI 审计优先调用 DeepSeek 大模型、失败回退本地规则引擎。
"""
import os  # 操作系统接口
import time  # 时间戳与计时
import shutil  # 文件操作
import json  # JSON 序列化
import asyncio  # 异步并发:用于聚合查询并行化
import subprocess  # 子进程管理(执行系统命令)
from datetime import datetime, timedelta  # 日期时间与时间差

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File  # 路由、依赖、异常、查询、上传、文件
from loguru import logger  # 结构化日志
from pydantic import BaseModel  # Pydantic 基础模型
from sqlalchemy import select, func, desc, or_, text  # SQL 查询、函数、排序、或、文本
from sqlalchemy.ext.asyncio import AsyncSession  # 异步数据库会话

from app.config import settings  # 应用配置
from app.database import get_db, get_master_db, master_engine, slave_engine, MasterSessionLocal, SlaveSessionLocal  # 从库、主库、主引擎、从引擎、主从会话
from app.core.cache import cache_get, cache_set, cache_delete  # 缓存工具
from app.core.security import hash_password, verify_password  # 密码哈希与验证
from app.api.deps import get_current_admin  # 管理员依赖
from app.redis_client import get_redis  # Redis 客户端
from app.models.user import User  # 用户数据模型
from app.models.post import Post  # 文章数据模型
from app.models.comment import Comment  # 评论数据模型
from app.models.login_log import LoginLog  # 登录日志模型
from app.models.audit_log import AuditLog  # 审计日志模型
from app.models.site_setting import SiteSetting  # 站点设置模型
from app.models.user import User as UserModel  # 用户模型别名
from app.schemas.admin import (  # 管理员相关 Schema
    AdminStats, SummaryStats, TimeSeriesPoint, TopPostItem, TrendsData,
    UserAdminResponse, UserAdminUpdate, UserAdminCreate, UserPasswordReset,
    LoginLogResponse, AuditLogResponse,
    PaginatedResponse, SiteSettingsUpdate, DashboardLayout, DashboardLayoutItem,
    DatabaseStatus, DatabaseFailoverRequest,
    NginxStatus, RedisStatus, RedisKeyInfo,
    AuditAIAnalysisRequest, AuditAIAnalysisResponse, AuditLevelCount,
    AIConfigResponse, AIConfigUpdate,
    DatabaseConnectionConfig, DatabaseConnectionConfigUpdate, DatabaseConnectionTestResponse,
    DatabaseCreateRequest, DatabaseBackupRequest, DatabaseBackupResponse, DatabaseInfo,
    RedisConnectionConfig, RedisConfigUpdate, RedisSlowLogInfo, RedisDatabaseInfo,
    NginxSiteConfig, NginxConfigPreview, NginxConfigUpdate,
    LogAIConfig, LogAIConfigUpdate,
    SystemLogEntry,
    ServiceStatusResponse, ServiceControlRequest,
    CursorMascotConfigUpdate, CursorMascotConfigResponse,
)
from app.schemas.post import PostResponse  # 文章响应 Schema
from app.services.site_settings import (  # 站点设置服务
    get_all_settings, update_settings,
    get_dashboard_layout, save_dashboard_layout,
    get_cursor_mascot_config, update_cursor_mascot_config,
)
from app.services.ai_audit import analyze_audit_logs, classify_log_risk  # AI 审计服务
from app.utils.pagination import calc_offset, calc_total_pages  # 分页工具
from app.utils.request import assert_external_url_safe  # 统一 SSRF 防护(断言非法 URL 抛 400)

router = APIRouter(prefix="/admin", tags=["管理后台"])  # 管理后台路由器,前缀 /admin


# ---------- 数据库类型检测 ----------
def _is_sqlite() -> bool:
    """检测当前是否使用 SQLite 数据库"""
    return settings.DATABASE_URL.startswith("sqlite") if settings.DATABASE_URL else False


# ---------- 日期序列填充 ----------
def fill_date_series(rows, days: int = 30) -> list:
    """将查询结果填充为连续 days 天的时间序列(缺失日期补0)"""
    today = datetime.now().date()  # 获取今天日期
    # 构建日期→计数映射(键统一为 'YYYY-MM-DD' 字符串)
    date_map = {}  # 日期映射
    for row in rows:
        d = str(row[0]) if row[0] else ""  # 日期字符串
        date_map[d] = int(row[1])  # 计数值
    # 生成连续 days 天的序列(从最早到今天)
    result = []  # 存储结果序列
    for i in range(days - 1, -1, -1):  # 从远到近遍历
        d = (today - timedelta(days=i)).isoformat()  # 计算日期
        result.append({"date": d, "count": date_map.get(d, 0)})  # 填充数据
    return result


# ==================== 仪表盘统计 ====================
@router.get("/stats", response_model=AdminStats)
async def get_admin_stats(
    db: AsyncSession = Depends(get_db),  # 从库会话
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """
    仪表盘聚合统计
    - 顶部汇总(文章/浏览/评论/用户数)
    - 近30天每日活跃用户(成功登录去重)
    - 近30天每日文章增长
    - 点赞榜Top10
    - 近30天评论与登录趋势
    - 结果缓存60秒(降低聚合查询压力)
    """
    # ---------- 缓存 ----------
    cache_key = "admin:stats"  # 缓存键
    cached = await cache_get(cache_key)  # 尝试获取缓存
    if cached:  # 缓存命中
        return cached  # 缓存命中,直接返回

    thirty_days_ago = datetime.now() - timedelta(days=30)  # 30 天前的日期

    # ---------- 性能优化: 并行执行所有聚合查询(asyncio.gather) ----------
    # 原实现: 8 个查询串行 await,慢查询时延迟叠加;改为一次并发,总耗时 ≈ 最慢的那一个
    async def _q_posts_count():
        return (await db.execute(select(func.count(Post.id)))).scalar() or 0

    async def _q_views_sum():
        return (await db.execute(select(func.coalesce(func.sum(Post.views), 0)))).scalar() or 0

    async def _q_comments_count():
        return (await db.execute(select(func.count(Comment.id)))).scalar() or 0

    async def _q_users_count():
        return (await db.execute(select(func.count(User.id)))).scalar() or 0

    async def _q_active_users():
        return (await db.execute(
            select(
                func.date(LoginLog.login_time).label("d"),
                func.count(func.distinct(LoginLog.user_id)).label("c"),
            )
            .where(LoginLog.login_time >= thirty_days_ago, LoginLog.success.is_(True))
            .group_by(func.date(LoginLog.login_time))
        )).all()

    async def _q_posts_growth():
        return (await db.execute(
            select(
                func.date(Post.created_at).label("d"),
                func.count(Post.id).label("c"),
            )
            .where(Post.created_at >= thirty_days_ago)
            .group_by(func.date(Post.created_at))
        )).all()

    async def _q_top_liked():
        return (await db.execute(
            select(Post).order_by(desc(Post.likes), desc(Post.views)).limit(10)
        )).scalars().all()

    async def _q_comments_trend():
        return (await db.execute(
            select(
                func.date(Comment.created_at).label("d"),
                func.count(Comment.id).label("c"),
            )
            .where(Comment.created_at >= thirty_days_ago)
            .group_by(func.date(Comment.created_at))
        )).all()

    async def _q_logins_trend():
        return (await db.execute(
            select(
                func.date(LoginLog.login_time).label("d"),
                func.count(LoginLog.id).label("c"),
            )
            .where(LoginLog.login_time >= thirty_days_ago)
            .group_by(func.date(LoginLog.login_time))
        )).all()

    # 并行执行 8 个聚合查询
    (
        posts_count,
        views_sum,
        comments_count,
        users_count,
        active_rows,
        growth_rows,
        top_rows,
        comments_rows,
        logins_rows,
    ) = await asyncio.gather(
        _q_posts_count(),
        _q_views_sum(),
        _q_comments_count(),
        _q_users_count(),
        _q_active_users(),
        _q_posts_growth(),
        _q_top_liked(),
        _q_comments_trend(),
        _q_logins_trend(),
    )

    # ---------- 组装响应 ----------
    result = AdminStats(
        summary=SummaryStats(
            posts=posts_count,  # 文章数
            views=views_sum,  # 浏览量
            comments=comments_count,  # 评论数
            users=users_count,  # 用户数
        ),
        active_users_30d=fill_date_series(active_rows),  # 活跃用户时间序列
        posts_growth_30d=fill_date_series(growth_rows),  # 文章增长时间序列
        top_liked_posts=[
            TopPostItem(
                id=p.id, title=p.title, slug=p.slug,
                likes=p.likes, views=p.views,
            )
            for p in top_rows
        ],
        trends_30d=TrendsData(
            comments=fill_date_series(comments_rows),  # 评论趋势
            logins=fill_date_series(logins_rows),  # 登录趋势
        ),
    )

    # 写缓存(60秒)
    await cache_set(cache_key, result.model_dump(), ttl=60)  # 写入缓存
    logger.info("get_admin_stats: operator={} posts={} users={}", current_user.username, posts_count, users_count)  # 记录日志
    return result


# ==================== 用户管理 ====================
@router.get("/users", response_model=PaginatedResponse[UserAdminResponse])
async def list_users(
    keyword: str | None = Query(None, description="搜索用户名/邮箱"),  # 搜索关键词
    role: str | None = Query(None, description="角色筛选 admin/user"),  # 角色筛选
    is_active: bool | None = Query(None, description="状态筛选"),  # 状态筛选
    page: int = Query(1, ge=1),  # 页码
    page_size: int = Query(20, ge=1, le=100),  # 每页数量
    db: AsyncSession = Depends(get_db),  # 从库会话
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """用户列表(支持搜索/筛选/分页)"""
    # 构建条件
    conditions = []  # 筛选条件列表
    if keyword:  # 有关键词
        conditions.append(
            or_(User.username.contains(keyword), User.email.contains(keyword))  # 用户名或邮箱包含关键词
        )
    if role:  # 有角色筛选
        conditions.append(User.role == role)  # 角色筛选
    if is_active is not None:  # 有状态筛选
        conditions.append(User.is_active.is_(is_active))  # 状态筛选

    # 总数
    count_stmt = select(func.count(User.id))  # 构造计数查询
    if conditions:  # 有筛选条件
        count_stmt = count_stmt.where(*conditions)  # 应用条件
    total = (await db.execute(count_stmt)).scalar() or 0  # 获取总数

    # 列表
    stmt = select(User).order_by(User.created_at.desc())  # 构造列表查询
    if conditions:  # 有筛选条件
        stmt = stmt.where(*conditions)  # 应用条件
    stmt = stmt.offset(calc_offset(page, page_size)).limit(page_size)  # 分页
    users = (await db.execute(stmt)).scalars().all()  # 执行查询

    return PaginatedResponse[UserAdminResponse](
        items=[UserAdminResponse.model_validate(u) for u in users],  # 序列化用户列表
        total=total,  # 总数
        page=page,  # 当前页
        page_size=page_size,  # 每页数量
        total_pages=calc_total_pages(total, page_size),  # 总页数
    )


@router.patch("/users/{user_id}", response_model=UserAdminResponse)
async def update_user(
    user_id: int,  # 用户 ID
    user_in: UserAdminUpdate,  # 更新数据
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入更新
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """修改用户角色或启用状态(禁止改自己角色,防止锁死)"""
    # 禁止改自己角色
    if user_id == current_user.id and user_in.role is not None:  # 操作目标是自己且要改角色
        logger.warning(
            "update_user 拒绝降级自己: operator={} target={}",  # 记录警告
            current_user.username, user_id,
        )
        raise HTTPException(status_code=400, detail="不能修改自己的角色")  # 抛出 400

    user = await db.get(User, user_id)  # 按 ID 查询用户
    if not user:  # 用户不存在
        raise HTTPException(status_code=404, detail="用户不存在")  # 抛出 404

    old_role = user.role  # 保存旧角色
    old_active = user.is_active  # 保存旧状态
    if user_in.role is not None:  # 提供了角色字段
        user.role = user_in.role  # 更新角色
    if user_in.is_active is not None:  # 提供了状态字段
        user.is_active = user_in.is_active  # 更新状态

    await db.commit()  # 提交事务
    await db.refresh(user)  # 刷新对象
    logger.info(
        "update_user 成功: operator={} target={}({}) role:{}→{} active:{}→{}",  # 记录成功
        current_user.username, user.username, user_id,
        old_role, user.role, old_active, user.is_active,
    )
    return user  # 返回更新后的用户


# ==================== 登录日志 ====================
@router.get("/login-logs", response_model=PaginatedResponse[LoginLogResponse])
async def list_login_logs(
    username: str | None = Query(None, description="按用户名筛选"),  # 用户名筛选
    ip: str | None = Query(None, description="按IP筛选"),  # IP 筛选
    success: bool | None = Query(None, description="按成功/失败筛选"),  # 成功状态筛选
    start_date: str | None = Query(None, description="开始日期 YYYY-MM-DD"),  # 开始日期
    end_date: str | None = Query(None, description="结束日期 YYYY-MM-DD"),  # 结束日期
    page: int = Query(1, ge=1),  # 页码
    page_size: int = Query(20, ge=1, le=100),  # 每页数量
    db: AsyncSession = Depends(get_db),  # 从库会话
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """登录日志列表(支持多条件筛选)"""
    conditions = []  # 筛选条件列表
    if username:  # 有用户名筛选
        conditions.append(LoginLog.username.contains(username))  # 用户名包含
    if ip:  # 有 IP 筛选
        conditions.append(LoginLog.ip.contains(ip))  # IP 包含
    if success is not None:  # 有成功状态筛选
        conditions.append(LoginLog.success.is_(success))  # 成功状态
    if start_date:  # 有开始日期
        try:
            conditions.append(LoginLog.login_time >= datetime.fromisoformat(start_date))  # 开始日期
        except ValueError:
            pass  # 日期解析失败则跳过
    if end_date:  # 有结束日期
        try:
            # 结束日期含当天结束
            conditions.append(
                LoginLog.login_time < datetime.fromisoformat(end_date) + timedelta(days=1)  # 结束日期+1天
            )
        except ValueError:
            pass  # 日期解析失败则跳过

    count_stmt = select(func.count(LoginLog.id))  # 构造计数查询
    if conditions:  # 有筛选条件
        count_stmt = count_stmt.where(*conditions)  # 应用条件
    total = (await db.execute(count_stmt)).scalar() or 0  # 获取总数

    stmt = select(LoginLog).order_by(LoginLog.login_time.desc())  # 构造列表查询
    if conditions:  # 有筛选条件
        stmt = stmt.where(*conditions)  # 应用条件
    stmt = stmt.offset(calc_offset(page, page_size)).limit(page_size)  # 分页
    logs = (await db.execute(stmt)).scalars().all()  # 执行查询

    return PaginatedResponse[LoginLogResponse](
        items=[LoginLogResponse.model_validate(l) for l in logs],  # 序列化日志列表
        total=total,  # 总数
        page=page,  # 当前页
        page_size=page_size,  # 每页数量
        total_pages=calc_total_pages(total, page_size),  # 总页数
    )


# ==================== 审计日志 ====================
@router.get("/audit-logs", response_model=PaginatedResponse[AuditLogResponse])
async def list_audit_logs(
    operator: str | None = Query(None, description="按操作人筛选"),  # 操作人筛选
    module: str | None = Query(None, description="按模块筛选"),  # 模块筛选
    action: str | None = Query(None, description="按动作筛选 CREATE/UPDATE/DELETE"),  # 动作筛选
    start_date: str | None = Query(None, description="开始日期 YYYY-MM-DD"),  # 开始日期
    end_date: str | None = Query(None, description="结束日期 YYYY-MM-DD"),  # 结束日期
    page: int = Query(1, ge=1),  # 页码
    page_size: int = Query(20, ge=1, le=100),  # 每页数量
    db: AsyncSession = Depends(get_db),  # 从库会话
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """审计日志列表(支持多条件筛选)"""
    conditions = []  # 筛选条件列表
    if operator:  # 有操作人筛选
        conditions.append(AuditLog.operator_username.contains(operator))  # 操作人包含
    if module:  # 有模块筛选
        conditions.append(AuditLog.module == module)  # 模块精确匹配
    if action:  # 有动作筛选
        conditions.append(AuditLog.action == action)  # 动作精确匹配
    if start_date:  # 有开始日期
        try:
            conditions.append(AuditLog.created_at >= datetime.fromisoformat(start_date))  # 开始日期
        except ValueError:
            pass  # 日期解析失败则跳过
    if end_date:  # 有结束日期
        try:
            conditions.append(
                AuditLog.created_at < datetime.fromisoformat(end_date) + timedelta(days=1)  # 结束日期+1天
            )
        except ValueError:
            pass  # 日期解析失败则跳过

    count_stmt = select(func.count(AuditLog.id))  # 构造计数查询
    if conditions:  # 有筛选条件
        count_stmt = count_stmt.where(*conditions)  # 应用条件
    total = (await db.execute(count_stmt)).scalar() or 0  # 获取总数

    stmt = select(AuditLog).order_by(AuditLog.created_at.desc())  # 构造列表查询
    if conditions:  # 有筛选条件
        stmt = stmt.where(*conditions)  # 应用条件
    stmt = stmt.offset(calc_offset(page, page_size)).limit(page_size)  # 分页
    logs = (await db.execute(stmt)).scalars().all()  # 执行查询

    return PaginatedResponse[AuditLogResponse](
        items=[AuditLogResponse.model_validate(l) for l in logs],  # 序列化日志列表
        total=total,  # 总数
        page=page,  # 当前页
        page_size=page_size,  # 每页数量
        total_pages=calc_total_pages(total, page_size),  # 总页数
    )


# ==================== 站点设置 ====================
@router.get("/settings")
async def get_settings(
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """获取站点设置(管理员视角,含全部键值)"""
    return await get_all_settings()  # 调用服务层获取设置


@router.put("/settings")
async def update_site_settings(
    body: SiteSettingsUpdate,  # 设置更新数据
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """批量更新站点设置(写DB + 失效Redis缓存)"""
    logger.info(
        "update_site_settings: operator={} keys={}",  # 记录日志
        current_user.username, list(body.settings.keys()),
    )
    result = await update_settings(body.settings, current_user.id)  # 调用服务层更新
    return result  # 返回更新结果


# ==================== 仪表盘布局 ====================
@router.get("/dashboard/layout")
async def get_layout(
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """获取当前管理员的仪表盘布局(存Redis)"""
    layout = await get_dashboard_layout(current_user.id)  # 从 Redis 获取布局
    return {"layout": layout}  # 返回布局数据


@router.put("/dashboard/layout")
async def save_layout(
    body: DashboardLayout,  # 布局数据
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """保存当前管理员的仪表盘布局"""
    # 转为可序列化的 list[dict]
    layout_data = [item.model_dump() for item in body.layout]  # 序列化布局项
    await save_dashboard_layout(current_user.id, layout_data)  # 保存到 Redis
    logger.info(
        "save_layout: operator={} items={}", current_user.username, len(layout_data),  # 记录日志
    )
    return {"message": "布局已保存"}


# ==================== 文章管理(编辑器用) ====================

@router.get("/posts/{post_id}", response_model=PostResponse)
async def get_post_by_id(
    post_id: int,  # 文章 ID
    db: AsyncSession = Depends(get_db),  # 从库会话
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """按 ID 获取文章完整数据(编辑器加载用,含 content/content_html)"""
    # 查询文章(含关联)
    from sqlalchemy.orm import selectinload  # 延迟导入预加载
    stmt = (
        select(Post)  # 查询文章
        .options(selectinload(Post.author), selectinload(Post.categories), selectinload(Post.tags))  # 预加载关联
        .where(Post.id == post_id)  # 按 ID 筛选
    )
    result = await db.execute(stmt)  # 执行查询
    post = result.scalar_one_or_none()  # 获取文章
    if not post:  # 文章不存在
        raise HTTPException(status_code=404, detail="文章不存在")  # 抛出 404
    logger.info(
        "get_post_by_id: post_id={} title={} operator={}",  # 记录日志
        post_id, post.title, current_user.username,
    )
    return post  # 返回文章


# ==================== 用户扩展:创建/删除/重置密码 ====================
@router.post("/users", response_model=UserAdminResponse)
async def create_user(
    user_in: UserAdminCreate,  # 创建用户数据
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入用户
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """管理员创建新用户(可指定角色与启用状态)"""
    # 唯一性校验
    existing = (await db.execute(
        select(User).where((User.username == user_in.username) | (User.email == user_in.email))  # 用户名或邮箱匹配
    )).scalar_one_or_none()
    if existing:  # 用户名或邮箱已存在
        raise HTTPException(status_code=400, detail="用户名或邮箱已存在")  # 抛出 400

    # 创建用户
    user = User(
        username=user_in.username,  # 用户名
        email=user_in.email,  # 邮箱
        hashed_password=hash_password(user_in.password),  # 哈希密码
        role=user_in.role,  # 角色
        is_active=user_in.is_active,  # 启用状态
    )
    db.add(user)  # 添加到会话
    await db.commit()  # 提交事务
    await db.refresh(user)  # 刷新对象
    logger.info(
        "create_user: operator={} target={} role={}",  # 记录日志
        current_user.username, user.username, user.role,
    )
    return user  # 返回创建的用户


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: int,  # 用户 ID
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入删除
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """管理员删除用户(不能删除自己)"""
    if user_id == current_user.id:  # 不能删除自己
        raise HTTPException(status_code=400, detail="不能删除自己")  # 抛出 400

    user = await db.get(User, user_id)  # 按 ID 查询用户
    if not user:  # 用户不存在
        raise HTTPException(status_code=404, detail="用户不存在")  # 抛出 404

    # 保护:删除管理员前需确认(保留至少 1 个管理员)
    if user.role == "admin":  # 目标是管理员需保护
        admin_count = (await db.execute(
            select(func.count(User.id)).where(User.role == "admin")  # 统计管理员数量
        )).scalar() or 0
        if admin_count <= 1:  # 系统仅剩 1 个管理员
            raise HTTPException(status_code=400, detail="系统至少需要保留 1 个管理员")  # 抛出 400

    username = user.username  # 保存用户名
    await db.delete(user)  # 删除用户
    await db.commit()  # 提交事务
    logger.info(
        "delete_user: operator={} target={}",  # 记录日志
        current_user.username, username,
    )
    return {"message": f"用户 {username} 已删除"}


@router.post("/users/{user_id}/reset-password")
async def reset_user_password(
    user_id: int,  # 用户 ID
    body: UserPasswordReset,  # 密码重置数据
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入密码
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """
    管理员重置用户密码
    - 重置他人密码:管理员权限即可
    - 重置自己密码:必须提供 current_password 进行二次验证
    """
    user = await db.get(User, user_id)  # 按 ID 查询用户
    if not user:  # 用户不存在
        raise HTTPException(status_code=404, detail="用户不存在")  # 抛出 404

    # ---------- 安全:重置自己密码时必须验证原密码 ----------
    is_self = (user_id == current_user.id)  # 是否重置自己
    if is_self:  # 重置自己的密码
        if not body.current_password:  # 未提供当前密码
            raise HTTPException(
                status_code=400,
                detail="重置自己的密码必须提供当前密码(current_password)进行验证",  # 抛出 400
            )
        if not verify_password(body.current_password, user.hashed_password):  # 当前密码不正确
            logger.warning(
                "reset_self_password: 当前密码验证失败 user={}", user.username,  # 记录警告
            )
            raise HTTPException(status_code=403, detail="当前密码不正确")  # 抛出 403
        # 新密码不能与原密码相同
        if body.current_password == body.new_password:  # 新旧密码相同
            raise HTTPException(status_code=400, detail="新密码不能与原密码相同")  # 抛出 400

    user.hashed_password = hash_password(body.new_password)  # 哈希新密码
    await db.commit()  # 提交事务
    logger.info(
        "reset_user_password: operator={} target={} self={}",  # 记录日志
        current_user.username, user.username, is_self,
    )
    return {"message": f"用户 {user.username} 密码已重置"}


# ==================== 数据库主备管理 ====================
@router.get("/database/status", response_model=DatabaseStatus)
async def get_database_status(
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """查询数据库主备状态(尝试 ping 两个引擎)"""
    primary_status = "offline"  # 主库状态
    slave_status = "offline"  # 从库状态
    primary_latency_ms = 0.0  # 主库延迟
    slave_latency_ms = 0.0  # 从库延迟

    # 主库探测
    try:
        t0 = time.time()  # 开始计时
        async with master_engine.connect() as conn:  # 连接主库
            await conn.execute(text("SELECT 1"))  # 执行简单查询
        primary_latency_ms = (time.time() - t0) * 1000  # 计算延迟
        primary_status = "online"  # 标记在线
    except Exception as e:
        logger.warning("主库连接失败: {}", e)  # 记录警告

    # 从库探测
    try:
        t0 = time.time()  # 开始计时
        async with slave_engine.connect() as conn:  # 连接从库
            await conn.execute(text("SELECT 1"))  # 执行简单查询
        slave_latency_ms = (time.time() - t0) * 1000  # 计算延迟
        slave_status = "online"  # 标记在线
    except Exception as e:
        logger.warning("从库连接失败: {}", e)  # 记录警告

    # 主备模式
    if primary_status == "online" and slave_status == "online":  # 双库均在线
        mode = "read-write"  # 双库在线:读写模式
    elif primary_status == "online":  # 仅主库在线
        mode = "read-write"  # 仅主库在线:读写模式
    elif slave_status == "online":  # 仅从库在线
        mode = "read-only"  # 仅从库在线:只读模式
    else:  # 双库离线
        mode = "down"  # 双库离线:宕机

    return DatabaseStatus(
        primary_status=primary_status,  # 主库状态
        slave_status=slave_status,  # 从库状态
        primary_latency_ms=round(primary_latency_ms, 2),  # 主库延迟
        slave_latency_ms=round(slave_latency_ms, 2),  # 从库延迟
        mode=mode,  # 运行模式
    )


@router.post("/database/failover", response_model=DatabaseStatus)
async def database_failover(
    body: DatabaseFailoverRequest,  # 故障转移请求
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """手动主备切换(标记为切换状态,实际切换通过配置管理完成)"""
    if not body.confirm:  # 未确认
        raise HTTPException(status_code=400, detail="请确认后再执行主备切换")  # 抛出 400
    logger.warning("手动主备切换请求由 {} 触发", current_user.username)  # 记录警告
    # 实际生产环境此处需切换流量/更新读写分离配置
    return DatabaseStatus(
        primary_status="online",  # 主库在线
        slave_status="online",  # 从库在线
        mode="failed-over",  # 切换模式
    )


# ==================== Nginx 可视化管理 ====================
@router.get("/nginx/status", response_model=NginxStatus)
async def get_nginx_status(
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """获取 Nginx 运行状态(通过 HTTP /nginx_status 或占位)"""
    # 开发模式下返回占位数据
    return NginxStatus(
        running=True,  # 运行状态
        version="1.24.0",  # 版本号
        connections_active=12,  # 活跃连接数
        connections_idle=38,  # 空闲连接数
        requests_per_second=24,  # 每秒请求数
        bytes_in_per_second=10240,  # 每秒入流量
        bytes_out_per_second=51200,  # 每秒出流量
        config_path="/etc/nginx/nginx.conf",  # 配置文件路径
    )


@router.post("/nginx/reload")
async def reload_nginx(
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """重载 Nginx 配置(生产环境执行 systemctl reload nginx)"""
    logger.warning("Nginx 重载请求由 {} 触发", current_user.username)  # 记录警告
    return {"message": "Nginx 配置已标记为待重载(请在服务器执行 nginx -s reload)"}


@router.post("/nginx/restart")
async def restart_nginx(
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """重启 Nginx"""
    logger.warning("Nginx 重启请求由 {} 触发", current_user.username)  # 记录警告
    return {"message": "Nginx 重启指令已下发(请在服务器执行 systemctl restart nginx)"}


# ==================== Redis 可视化管理 ====================
@router.get("/redis/status", response_model=RedisStatus)
async def get_redis_status(
    current_user: User = Depends(get_current_admin),
):
    """获取 Redis 状态"""
    redis = get_redis()
    if not redis:
        return RedisStatus(running=False)
    try:
        info = await redis.info()
        # db0 可能是字符串格式 "keys=10,expires=0,avg_ttl=0"
        db_info = info.get("db0", {})
        total_keys = 0
        if isinstance(db_info, dict):
            total_keys = int(db_info.get("keys", 0))
        elif isinstance(db_info, str) and "keys=" in db_info:
            import re
            match = re.search(r'keys=(\d+)', db_info)
            if match:
                total_keys = int(match.group(1))

        return RedisStatus(
            running=True,
            version=info.get("redis_version", ""),
            connected_clients=int(info.get("connected_clients", 0)),
            used_memory_human=info.get("used_memory_human", ""),
            used_memory_peak_human=info.get("used_memory_peak_human", ""),
            total_keys=total_keys,
            uptime_in_seconds=float(info.get("uptime_in_seconds", 0)),
        )
    except Exception as e:
        if "unknown command" in str(e):
            try:
                keys = await redis.keys("*")
                return RedisStatus(
                    running=True,
                    version="fakeredis (mock)",
                    connected_clients=1,
                    used_memory_human="0 B",
                    used_memory_peak_human="0 B",
                    total_keys=len(keys) if keys else 0,
                    uptime_in_seconds=0.0,
                )
            except Exception:
                pass
        logger.warning("Redis 状态获取失败: {}", e)
        return RedisStatus(running=False)


@router.get("/redis/keys", response_model=list[RedisKeyInfo])
async def list_redis_keys(
    pattern: str = Query("*", description="匹配模式"),
    count: int = Query(200, ge=1, le=1000),
    current_user: User = Depends(get_current_admin),
):
    """列出 Redis 键"""
    redis = get_redis()
    if not redis:
        raise HTTPException(status_code=503, detail="Redis 未连接")
    try:
        keys = await redis.keys(pattern)
        infos = []
        for key in keys[:count]:
            try:
                key_str = key.decode() if isinstance(key, bytes) else str(key)
                ktype = await redis.type(key)
                ktype_str = ktype.decode() if isinstance(ktype, bytes) else str(ktype)
                ttl = await redis.ttl(key)
                ttl_val = int(ttl) if ttl is not None else -2
                infos.append(RedisKeyInfo(key=key_str, type=ktype_str, ttl=ttl_val))
            except Exception as e:
                logger.warning("获取键信息失败 key={}: {}", key, e)
                continue
        return infos
    except Exception as e:
        logger.error("Redis 键列表获取失败: {}", e)
        raise HTTPException(status_code=500, detail=f"获取键列表失败: {str(e)}")


@router.delete("/redis/keys/{key:path}")
async def delete_redis_key(
    key: str,
    current_user: User = Depends(get_current_admin),
):
    """删除 Redis 键"""
    # 【安全校验】Redis key 路径穿越防护:禁止 .. 和 / 等路径字符
    if ".." in key or "/" in key or "\\" in key or key.startswith("/"):
        raise HTTPException(status_code=400, detail="非法的 Redis 键名")
    # 【安全校验】Redis key 长度限制,防止异常长的 key
    if len(key) > 256:
        raise HTTPException(status_code=400, detail="键名过长")

    redis = get_redis()
    if not redis:
        raise HTTPException(status_code=503, detail="Redis 未连接")
    try:
        result = await redis.delete(key)
        deleted = int(result) if result is not None else 0
        logger.info("Redis DEL key={} operator={} deleted={}", key, current_user.username, deleted)
        if deleted == 0:
            raise HTTPException(status_code=404, detail=f"键 {key} 不存在")
        return {"message": f"键 {key} 已删除"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Redis 删除失败 key={}: {}", key, e)
        raise HTTPException(status_code=500, detail=f"删除失败: {str(e)}")


@router.post("/redis/flush")
async def flush_redis(
    confirm: bool = Query(False, description="必须确认"),
    current_user: User = Depends(get_current_admin),
):
    """清空当前 Redis 数据库(DANGER)"""
    if not confirm:
        raise HTTPException(status_code=400, detail="请确认后再执行 FLUSHDB")
    redis = get_redis()
    if not redis:
        raise HTTPException(status_code=503, detail="Redis 未连接")
    try:
        await redis.flushdb()
        logger.warning("Redis FLUSHDB 由 {} 触发", current_user.username)
        return {"message": "当前 Redis 数据库已清空"}
    except Exception as e:
        logger.error("Redis FLUSHDB 失败: {}", e)
        raise HTTPException(status_code=500, detail=f"清空数据库失败: {str(e)}")


# ==================== AI 审计分析 ====================
@router.post("/audit-logs/analyze", response_model=AuditAIAnalysisResponse)
async def analyze_audit_logs_endpoint(
    req: AuditAIAnalysisRequest,  # 分析请求
    db: AsyncSession = Depends(get_db),  # 从库会话
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """
    AI 审计日志分析
    - 优先调用 DeepSeek AI 大模型(若配置 DEEPSEEK_API_KEY)
    - 未配置或调用失败时自动回退到本地规则引擎
    - 输出风险等级统计(严重/中等/低等)、模块分布、时间序列
    """
    # ---------- 查询目标日志 ----------
    conditions = []  # 筛选条件列表
    if req.start_date:  # 有开始日期
        try:
            conditions.append(AuditLog.created_at >= datetime.fromisoformat(req.start_date))  # 开始日期
        except ValueError:
            pass  # 日期解析失败则跳过
    if req.end_date:  # 有结束日期
        try:
            conditions.append(AuditLog.created_at < datetime.fromisoformat(req.end_date) + timedelta(days=1))  # 结束日期+1天
        except ValueError:
            pass  # 日期解析失败则跳过
    stmt = select(AuditLog).order_by(AuditLog.created_at.desc())  # 构造查询
    if conditions:  # 有筛选条件
        stmt = stmt.where(*conditions)  # 应用条件
    stmt = stmt.limit(req.max_logs)  # 限制最大日志数
    logs = (await db.execute(stmt)).scalars().all()  # 执行查询

    # ---------- 调用统一分析服务(AI 优先 + 本地回退) ----------
    result = await analyze_audit_logs(
        logs,  # 日志列表
        focus=req.focus,  # 分析焦点
        use_local_only=req.use_local_only,  # 是否仅使用本地
    )

    logger.info(
        "AI 审计分析: operator={} total={} engine={} risk={}",  # 记录日志
        current_user.username,
        result.get("total_logs", 0),
        result.get("engine", "rule"),
        result.get("risk_level", "-"),
    )

    return AuditAIAnalysisResponse(
        summary=result["summary"],  # 摘要
        risk_level=result["risk_level"],  # 风险等级
        issues=result["issues"],  # 问题列表
        recommendations=result["recommendations"],  # 修复建议
        data_insights=result["data_insights"],  # 数据洞察
        architecture_diagnostics=result["architecture_diagnostics"],  # 架构诊断
        engine=result.get("engine", "rule"),  # 使用的引擎
        ai_model=result.get("ai_model", ""),  # AI 模型名
        level_counts=AuditLevelCount(**result.get("level_counts", {"critical": 0, "medium": 0, "low": 0})),  # 等级计数
        total_logs=result.get("total_logs", 0),  # 日志总数
        module_breakdown=result.get("module_breakdown", []),  # 模块分布
        timeline=result.get("timeline", []),  # 时间序列
    )


# ==================== 单条日志风险定性 ====================
@router.get("/audit-logs/risk-map")
async def get_audit_risk_map(
    db: AsyncSession = Depends(get_db),  # 从库会话
    current_user: User = Depends(get_current_admin),  # 管理员权限
    start_date: str | None = None,  # 开始日期
    end_date: str | None = None,  # 结束日期
    limit: int = Query(default=200, ge=1, le=1000),  # 限制数量
):
    """
    获取审计日志的风险等级映射(用于列表页每条日志的风险徽章)
    返回 [{id, risk: critical/medium/low}, ...]
    """
    conditions = []  # 筛选条件列表
    if start_date:  # 有开始日期
        try:
            conditions.append(AuditLog.created_at >= datetime.fromisoformat(start_date))  # 开始日期
        except ValueError:
            pass  # 日期解析失败则跳过
    if end_date:  # 有结束日期
        try:
            conditions.append(AuditLog.created_at < datetime.fromisoformat(end_date) + timedelta(days=1))  # 结束日期+1天
        except ValueError:
            pass  # 日期解析失败则跳过
    stmt = select(AuditLog).order_by(AuditLog.created_at.desc())  # 构造查询
    if conditions:  # 有筛选条件
        stmt = stmt.where(*conditions)  # 应用条件
    stmt = stmt.limit(limit)  # 限制数量
    logs = (await db.execute(stmt)).scalars().all()  # 执行查询

    risk_map = []  # 风险映射列表
    for log in logs:
        risk = classify_log_risk({  # 对每条日志进行风险定性
            "id": log.id,  # 日志 ID
            "operator_username": log.operator_username,  # 操作人
            "action": log.action,  # 动作
            "module": log.module,  # 模块
            "target_type": log.target_type,  # 目标类型
            "target_id": log.target_id,  # 目标 ID
            "status_code": log.status_code,  # 状态码
            "ip": log.ip,  # IP
            "created_at": log.created_at,  # 创建时间
        })
        risk_map.append({"id": log.id, "risk": risk})  # 添加到映射

    # 附带统计
    from collections import Counter  # 延迟导入计数器
    counter = Counter(r["risk"] for r in risk_map)  # 统计各风险等级数量
    return {
        "items": risk_map,  # 风险映射列表
        "counts": {
            "critical": counter.get("critical", 0),  # 严重数量
            "medium": counter.get("medium", 0),  # 中等数量
            "low": counter.get("low", 0),  # 低等数量
        },
        "total": len(risk_map),  # 总数
    }


# AI 大模型配置管理
# 存储: site_settings 表(key 前缀 ai_),运行时可改,无需重启
# 安全: API Key 响应时脱敏,仅在写入时保存明文
# ===========================================================================

# ---------- AI 配置键名前缀 ----------
_AI_KEY_PREFIX = "ai_"  # AI 配置键前缀


def _mask_api_key(key: str) -> str:
    """API Key 脱敏(仅保留前3位和后4位)"""
    if not key or len(key) <= 8:  # key 为空或过短
        return "****" if key else ""  # 短 key 全部脱敏
    return f"{key[:3]}****{key[-4:]}"  # 保留前3位和后4位


async def _load_ai_config() -> dict:
    """从 site_settings 加载 AI 配置(回退到环境变量)"""
    settings_dict = await get_all_settings()  # 获取所有设置
    return {
        "provider": settings_dict.get(f"{_AI_KEY_PREFIX}provider", "deepseek"),  # 提供商
        "api_key": settings_dict.get(f"{_AI_KEY_PREFIX}api_key", settings.DEEPSEEK_API_KEY or ""),  # API Key
        "api_base": settings_dict.get(f"{_AI_KEY_PREFIX}api_base", settings.DEEPSEEK_API_BASE),  # API 基础地址
        "model": settings_dict.get(f"{_AI_KEY_PREFIX}model", settings.DEEPSEEK_MODEL),  # 模型名
        "enabled": settings_dict.get(f"{_AI_KEY_PREFIX}enabled", "true") == "true",  # 是否启用
        "timeout": int(settings_dict.get(f"{_AI_KEY_PREFIX}timeout", str(settings.AI_AUDIT_TIMEOUT))),  # 超时时间
    }


@router.get("/ai-config", response_model=AIConfigResponse)
async def get_ai_config(
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """获取 AI 大模型配置(API Key 脱敏)"""
    cfg = await _load_ai_config()  # 加载配置
    return AIConfigResponse(
        provider=cfg["provider"],  # 提供商
        api_key=_mask_api_key(cfg["api_key"]),  # 脱敏后的 API Key
        api_key_configured=bool(cfg["api_key"]),  # 是否已配置 API Key
        api_base=cfg["api_base"],  # API 基础地址
        model=cfg["model"],  # 模型名
        enabled=cfg["enabled"],  # 是否启用
        timeout=cfg["timeout"],  # 超时时间
    )


@router.put("/ai-config", response_model=AIConfigResponse)
async def update_ai_config(
    body: AIConfigUpdate,  # AI 配置更新数据
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """
    更新 AI 大模型配置
    - api_key 留空表示不修改(保留原值)
    - 配置即时生效(写入 DB + 清除缓存)
    """
    cfg = await _load_ai_config()  # 加载当前配置

    # 【安全加固:SSRF 防护】保存前校验 api_base URL,禁止请求内网/回环/元数据地址
    assert_external_url_safe(body.api_base, "AI API Base")

    # 构造更新字典
    updates = {
        f"{_AI_KEY_PREFIX}provider": body.provider,  # 提供商
        f"{_AI_KEY_PREFIX}api_base": body.api_base,  # API 基础地址
        f"{_AI_KEY_PREFIX}model": body.model,  # 模型名
        f"{_AI_KEY_PREFIX}enabled": "true" if body.enabled else "false",  # 是否启用
        f"{_AI_KEY_PREFIX}timeout": str(body.timeout),  # 超时时间
    }
    # API Key: 留空则保留原值,非空则更新
    if body.api_key:  # 提供了新的 API Key
        updates[f"{_AI_KEY_PREFIX}api_key"] = body.api_key  # 更新 API Key

    await update_settings(updates, current_user.id)  # 写入设置
    logger.info(
        "更新 AI 配置: operator={} provider={} model={} key_changed={}",  # 记录日志
        current_user.username, body.provider, body.model, bool(body.api_key),
    )

    # 返回最新配置(脱敏)
    new_cfg = await _load_ai_config()  # 重新加载配置
    return AIConfigResponse(
        provider=new_cfg["provider"],  # 提供商
        api_key=_mask_api_key(new_cfg["api_key"]),  # 脱敏后的 API Key
        api_key_configured=bool(new_cfg["api_key"]),  # 是否已配置 API Key
        api_base=new_cfg["api_base"],  # API 基础地址
        model=new_cfg["model"],  # 模型名
        enabled=new_cfg["enabled"],  # 是否启用
        timeout=new_cfg["timeout"],  # 超时时间
    )


@router.post("/ai-config/test", response_model=AIConfigResponse)
async def test_ai_config(
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """
    测试 AI 大模型连接
    发送一个简单的 prompt 验证 API Key 和网络连通性
    """
    import httpx  # HTTP 客户端

    cfg = await _load_ai_config()  # 加载配置
    if not cfg["api_key"]:  # 未配置 API Key
        return AIConfigResponse(
            provider=cfg["provider"],  # 提供商
            api_key="",  # 空 API Key
            api_key_configured=False,  # 未配置
            api_base=cfg["api_base"],  # API 基础地址
            model=cfg["model"],  # 模型名
            enabled=cfg["enabled"],  # 是否启用
            timeout=cfg["timeout"],  # 超时时间
            test_status="failed",  # 测试失败
            test_message="未配置 API Key,请先填写",  # 失败消息
        )

    # 【安全加固:SSRF 防护】二次校验 api_base,防止绕过 update_ai_config 时直接调用测试接口
    assert_external_url_safe(cfg["api_base"], "AI API Base")

    try:
        async with httpx.AsyncClient(timeout=cfg["timeout"]) as client:  # 创建 HTTP 客户端
            resp = await client.post(
                f"{cfg['api_base']}/v1/chat/completions",  # API 端点
                headers={
                    "Authorization": f"Bearer {cfg['api_key']}",  # 认证头
                    "Content-Type": "application/json",  # 内容类型
                },
                json={
                    "model": cfg["model"],  # 使用的模型
                    "messages": [
                        {"role": "user", "content": "请回复 OK"},  # 简单测试消息
                    ],
                    "max_tokens": 10,  # 最大 token 数
                    "temperature": 0,  # 温度参数
                },
            )
            resp.raise_for_status()  # 检查状态码
            data = resp.json()  # 解析响应
            reply = data["choices"][0]["message"]["content"]  # 提取回复

        logger.info(
            "AI 连接测试成功: operator={} model={} reply={}",  # 记录成功
            current_user.username, cfg["model"], reply,
        )
        return AIConfigResponse(
            provider=cfg["provider"],  # 提供商
            api_key=_mask_api_key(cfg["api_key"]),  # 脱敏后的 API Key
            api_key_configured=True,  # 已配置
            api_base=cfg["api_base"],  # API 基础地址
            model=cfg["model"],  # 模型名
            enabled=cfg["enabled"],  # 是否启用
            timeout=cfg["timeout"],  # 超时时间
            test_status="success",  # 测试成功
            test_message=f"连接成功!模型回复: {reply}",  # 成功消息
        )
    except httpx.TimeoutException:  # 超时异常
        return AIConfigResponse(
            provider=cfg["provider"],  # 提供商
            api_key=_mask_api_key(cfg["api_key"]),  # 脱敏后的 API Key
            api_key_configured=True,  # 已配置
            api_base=cfg["api_base"],  # API 基础地址
            model=cfg["model"],  # 模型名
            enabled=cfg["enabled"],  # 是否启用
            timeout=cfg["timeout"],  # 超时时间
            test_status="failed",  # 测试失败
            test_message=f"连接超时({cfg['timeout']}s),请检查网络或增加超时时间",  # 失败消息
        )
    except httpx.HTTPStatusError as e:  # HTTP 状态错误
        status = e.response.status_code  # 状态码
        detail = e.response.text[:200]  # 响应详情
        return AIConfigResponse(
            provider=cfg["provider"],  # 提供商
            api_key=_mask_api_key(cfg["api_key"]),  # 脱敏后的 API Key
            api_key_configured=True,  # 已配置
            api_base=cfg["api_base"],  # API 基础地址
            model=cfg["model"],  # 模型名
            enabled=cfg["enabled"],  # 是否启用
            timeout=cfg["timeout"],  # 超时时间
            test_status="failed",  # 测试失败
            test_message=f"API 返回错误 {status}: {detail}",  # 失败消息
        )
    except Exception as e:  # 其他异常
        return AIConfigResponse(
            provider=cfg["provider"],  # 提供商
            api_key=_mask_api_key(cfg["api_key"]),  # 脱敏后的 API Key
            api_key_configured=True,  # 已配置
            api_base=cfg["api_base"],  # API 基础地址
            model=cfg["model"],  # 模型名
            enabled=cfg["enabled"],  # 是否启用
            timeout=cfg["timeout"],  # 超时时间
            test_status="failed",  # 测试失败
            test_message=f"连接异常: {str(e)}",  # 失败消息
        )


# 数据库管理增强
# 存储: site_settings 表(key 前缀 db_conn_)
# ===========================================================================

# ---------- 数据库连接配置键名前缀 ----------
_DB_CONN_KEY_PREFIX = "db_conn_"


async def _load_db_conn_config() -> dict:
    """从 site_settings 加载数据库连接配置"""
    settings_dict = await get_all_settings()
    defaults = DatabaseConnectionConfig()
    result = {}
    for field_name in defaults.model_fields:
        key = f"{_DB_CONN_KEY_PREFIX}{field_name}"
        raw = settings_dict.get(key)
        if raw is not None:
            if field_name in ("port",):
                result[field_name] = int(raw)
            else:
                result[field_name] = raw
        else:
            result[field_name] = getattr(defaults, field_name)
    return result


def _mask_db_password(password: str) -> str:
    """数据库密码脱敏"""
    if not password or len(password) <= 4:
        return "****" if password else ""
    return f"{password[:2]}****{password[-2:]}"


@router.get("/database/connections", response_model=DatabaseConnectionConfig)
async def get_database_connections(
    current_user: User = Depends(get_current_admin),
):
    """获取数据库连接配置(密码脱敏)"""
    cfg = await _load_db_conn_config()
    return DatabaseConnectionConfig(
        host=cfg["host"],
        port=cfg["port"],
        username=cfg["username"],
        password=_mask_db_password(cfg["password"]),
        database=cfg["database"],
        charset=cfg["charset"],
        collation=cfg["collation"],
        backend=cfg.get("backend", "sqlite"),
    )


@router.put("/database/connections", response_model=DatabaseConnectionConfig)
async def update_database_connections(
    body: DatabaseConnectionConfig,
    current_user: User = Depends(get_current_admin),
):
    """更新数据库连接配置"""
    cfg = await _load_db_conn_config()
    updates = {
        f"{_DB_CONN_KEY_PREFIX}host": body.host,
        f"{_DB_CONN_KEY_PREFIX}port": str(body.port),
        f"{_DB_CONN_KEY_PREFIX}username": body.username,
        f"{_DB_CONN_KEY_PREFIX}database": body.database,
        f"{_DB_CONN_KEY_PREFIX}charset": body.charset,
        f"{_DB_CONN_KEY_PREFIX}collation": body.collation,
        f"{_DB_CONN_KEY_PREFIX}backend": body.backend or "sqlite",
    }
    if body.password:
        updates[f"{_DB_CONN_KEY_PREFIX}password"] = body.password

    await update_settings(updates, current_user.id)
    logger.info(
        "更新数据库连接配置: operator={} host={} db={} key_changed={}",
        current_user.username, body.host, body.database, bool(body.password),
    )
    new_cfg = await _load_db_conn_config()
    return DatabaseConnectionConfig(
        host=new_cfg["host"],
        port=new_cfg["port"],
        username=new_cfg["username"],
        password=_mask_db_password(new_cfg["password"]),
        database=new_cfg["database"],
        charset=new_cfg["charset"],
        collation=new_cfg["collation"],
        backend=new_cfg.get("backend", "sqlite"),
    )


@router.post("/database/test-connection", response_model=DatabaseConnectionTestResponse)
async def test_database_connection(
    body: DatabaseConnectionConfigUpdate,
    current_user: User = Depends(get_current_admin),
):
    """测试数据库连接(使用传入的表单数据)"""
    import time as time_mod

    cfg = body.model_dump(exclude_unset=True) if body else {}
    if not cfg:
        cfg = await _load_db_conn_config()
    
    backend = cfg.get("backend", "sqlite")
    start = time_mod.time()
    try:
        if backend == "sqlite":
            db_path = cfg.get("database", "anime_blog.db")
            import sqlite3
            conn = sqlite3.connect(db_path)
            conn.execute("SELECT 1")
            conn.close()
            latency_ms = round((time_mod.time() - start) * 1000, 2)
            logger.info(
                "数据库连接测试成功(sqlite): operator={} latency={}ms",
                current_user.username, latency_ms,
            )
            return DatabaseConnectionTestResponse(
                success=True,
                message="SQLite 数据库连接成功",
                latency_ms=latency_ms,
                server_version=sqlite3.sqlite_version,
            )
        else:
            async with SlaveSessionLocal() as session:
                await session.execute(text("SELECT 1"))
            latency_ms = round((time_mod.time() - start) * 1000, 2)
            logger.info(
                "数据库连接测试成功: operator={} latency={}ms",
                current_user.username, latency_ms,
            )
            return DatabaseConnectionTestResponse(
                success=True,
                message="数据库连接成功",
                latency_ms=latency_ms,
                server_version="",
            )
    except Exception as e:
        latency_ms = round((time_mod.time() - start) * 1000, 2)
        logger.warning(
            "数据库连接测试失败: operator={} error={}",
            current_user.username, str(e),
        )
        return DatabaseConnectionTestResponse(
            success=False,
            message=f"连接失败: {str(e)}",
            latency_ms=latency_ms,
            server_version="",
        )


@router.post("/database/create", response_model=DatabaseInfo)
async def create_database(
    body: DatabaseCreateRequest,
    current_user: User = Depends(get_current_admin),
):
    """创建数据库(通过原始 SQL 执行)"""
    if _is_sqlite():
        raise HTTPException(
            status_code=400,
            detail="SQLite 模式下无需创建数据库，当前使用的是单文件数据库"
        )

    # ---------- 【安全加固】SQL 注入白名单校验: charset/collation/database_name 严格限制 ----------
    # 合法 MySQL 字符集白名单(MySQL 8.0 常用,覆盖 99% 场景)
    ALLOWED_CHARSETS = frozenset({
        "utf8mb4", "utf8", "latin1", "ascii", "binary",
        "ucs2", "utf16", "utf16le", "utf32", "gb2312", "gbk", "big5",
        "euckr", "eucjpms", "cp1250", "cp1251", "cp1252", "cp1256", "cp1257",
        "hebrew", "greek", "hp8", "keybcs2", "koi8r", "koi8u",
        "sjis", "tis620", "ujis", "armscii8", "cp850", "cp852",
        "cp866", "dec8", "geostd8", "greek", "hebrew", "latin2",
        "latin5", "latin7", "macce", "macroman", "swe7",
    })
    # 合法排序规则白名单(按 charset_* 模式,MySQL 8.0 常用组合)
    ALLOWED_COLLATIONS = frozenset({
        # utf8mb4 系列
        "utf8mb4_general_ci", "utf8mb4_unicode_ci", "utf8mb4_bin",
        "utf8mb4_unicode_520_ci", "utf8mb4_0900_ai_ci", "utf8mb4_0900_as_cs",
        # utf8 系列
        "utf8_general_ci", "utf8_unicode_ci", "utf8_bin",
        # latin1 系列
        "latin1_swedish_ci", "latin1_bin", "latin1_general_ci", "latin1_german1_ci",
        # ascii/binary
        "ascii_general_ci", "ascii_bin", "binary",
        # 其他常用
        "gbk_chinese_ci", "gb2312_chinese_ci", "gb18030_chinese_ci",
        "big5_chinese_ci", "cp1251_general_ci", "cp1251_bin",
        "cp1252_general_ci", "greek_general_ci", "hebrew_general_ci",
        "latin2_general_ci", "latin5_turkish_ci", "latin7_general_ci",
        "sjis_japanese_ci", "tis620_thai_ci", "ujis_japanese_ci",
        "ucs2_general_ci", "ucs2_bin", "utf16_general_ci", "utf16_bin",
        "utf32_general_ci", "utf32_bin",
    })
    # 合法数据库名: 字母/数字/下划线,1-64字符(MySQL 系统限制)
    import re as _re  # 安全导入重命名,避免与顶层 re 冲突
    if not _re.match(r"^[A-Za-z0-9_]{1,64}$", body.database_name):
        raise HTTPException(status_code=400, detail="数据库名非法,仅允许字母/数字/下划线(1-64字符)")
    if body.charset not in ALLOWED_CHARSETS:
        raise HTTPException(status_code=400, detail=f"字符集不被允许: {body.charset}")
    if body.collation not in ALLOWED_COLLATIONS:
        raise HTTPException(status_code=400, detail=f"排序规则不被允许: {body.collation}")
    # 字符集与排序规则必须匹配(如 utf8mb4 的 collation 必须以 utf8mb4_ 开头)
    if not body.collation.startswith(body.charset + "_") and body.collation != body.charset:
        raise HTTPException(
            status_code=400,
            detail=f"排序规则 {body.collation} 与字符集 {body.charset} 不匹配"
        )

    db_name = body.database_name
    charset = body.charset
    collation = body.collation

    safe_db_name = db_name.replace("`", "``")
    try:
        async with MasterSessionLocal() as session:
            await session.execute(
                text(
                    f"CREATE DATABASE IF NOT EXISTS `{safe_db_name}` "
                    f"CHARACTER SET {charset} COLLATE {collation}"
                )
            )
            await session.commit()

        logger.info(
            "创建数据库成功: operator={} db={} charset={}",
            current_user.username, db_name, charset,
        )
        return DatabaseInfo(
            name=db_name,
            charset=charset,
            collation=collation,
            tables=0,
            size_mb=0.0,
            created_at=datetime.now().isoformat(),
        )
    except Exception as e:
        logger.error(
            "创建数据库失败: operator={} db={} error={}",
            current_user.username, db_name, str(e),
        )
        raise HTTPException(status_code=500, detail=f"创建数据库失败: {str(e)}")


@router.post("/database/backup", response_model=DatabaseBackupResponse)
async def backup_database(
    body: DatabaseBackupRequest,
    current_user: User = Depends(get_current_admin),
):
    """备份数据库"""
    import time as time_mod

    start = time_mod.time()
    backup_path = body.backup_path
    if not backup_path:
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = f"backups/anime_blog_{timestamp}.sql"

    # ---------- 【安全加固】路径遍历防护: 强制备份文件位于 BACKUP_DIR 内,禁止 ../ 逃逸 ----------
    # 1. 确定允许写入的根目录(绝对路径)
    backup_root = os.path.abspath(settings.BACKUP_DIR)  # 允许写入的根目录
    # 2. 拼接完整目标路径(若为相对路径,以项目根为基准)
    candidate = backup_path
    if not os.path.isabs(candidate):
        # 如果用户给的是相对路径,直接挂到 backup_root 下(防止相对路径逃逸)
        filename_only = os.path.basename(candidate)  # 只取文件名,丢弃任何子目录 ../
        # 过滤: 禁止空文件名;仅允许 .sql/.db 后缀; 文件名中禁止路径分隔符和特殊字符
        import re as _re2
        if not filename_only or not _re2.match(r"^[\w\-.]+\.(sql|db)$", filename_only):
            raise HTTPException(
                status_code=400,
                detail="备份文件名非法,仅允许字母/数字/下划线/短横线/点,后缀必须为 .sql 或 .db"
            )
        # 加入时间戳前缀防止覆盖已有备份(防通过准确文件名篡改)
        ts_prefix = datetime.now().strftime("%Y%m%d_%H%M%S_")
        if not filename_only.startswith(ts_prefix):
            filename_only = ts_prefix + filename_only
        backup_path = os.path.join(backup_root, filename_only)
    else:
        # 绝对路径: 规范化后必须位于 backup_root 之下
        real_path = os.path.realpath(backup_path)
        # BACKUP_DIR 根的规范化前缀(防止备份目录软链接逃逸)
        if not real_path.startswith(os.path.realpath(backup_root) + os.sep) and \
           real_path != os.path.realpath(backup_root):
            raise HTTPException(
                status_code=400,
                detail=f"备份路径必须位于 {backup_root} 内,不允许写入其他目录"
            )
        # 再次校验扩展名
        if not (backup_path.endswith(".sql") or backup_path.endswith(".db")):
            raise HTTPException(status_code=400, detail="备份文件后缀必须为 .sql 或 .db")
    # 3. 保证目录存在
    try:
        os.makedirs(os.path.dirname(backup_path) if os.path.dirname(backup_path) else backup_root, exist_ok=True)
    except (OSError, PermissionError):
        raise HTTPException(status_code=400, detail="备份目录创建失败或无写入权限")

    try:

        if _is_sqlite():
            db_path = settings.DATABASE_URL.replace("sqlite+aiosqlite:///", "").replace("sqlite:///", "")
            if not os.path.isabs(db_path):
                db_path = os.path.join(os.getcwd(), db_path)

            if not os.path.exists(db_path):
                return DatabaseBackupResponse(
                    success=False,
                    backup_path="",
                    size_mb=0.0,
                    duration_seconds=round(time_mod.time() - start, 2),
                )

            if backup_path.endswith(".sql"):
                backup_path = backup_path.replace(".sql", ".db")

            shutil.copy2(db_path, backup_path)
            duration = round(time_mod.time() - start, 2)
            size_mb = round(os.path.getsize(backup_path) / (1024 * 1024), 2)

            logger.info(
                "数据库备份成功(SQLite): operator={} path={} size={}MB duration={}s",
                current_user.username, backup_path, size_mb, duration,
            )
            return DatabaseBackupResponse(
                success=True,
                backup_path=backup_path,
                size_mb=size_mb,
                duration_seconds=duration,
            )

        cfg = await _load_db_conn_config()
        # 【安全加固】通过环境变量 MYSQL_PWD 传递密码,避免密码出现在进程命令行参数中
        # 注意: 仅在本次进程环境内设置,不影响全局
        cmd_env = os.environ.copy()
        if cfg.get("password"):
            cmd_env["MYSQL_PWD"] = str(cfg["password"])
        cmd_parts = [
            "mysqldump",
            f"-h{cfg['host']}",
            f"-P{cfg['port']}",
            f"-u{cfg['username']}",
        ]
        if not body.include_data:
            cmd_parts.append("--no-data")

        cmd_parts.extend([
            "--default-character-set", cfg["charset"],
            "--single-transaction",  # 防止长时间锁表,保证备份一致性
            "--routines",  # 备份存储过程与函数
            "--triggers",  # 备份触发器
            cfg["database"],
        ])

        # 使用环境变量传递密码后,命令参数中不再包含密码
        with open(backup_path, "w", encoding="utf-8") as f:
            result = subprocess.run(
                cmd_parts,
                stdout=f,
                stderr=subprocess.PIPE,
                text=True,
                timeout=300,
                env=cmd_env,  # 传递含 MYSQL_PWD 的环境变量
            )

        duration = round(time_mod.time() - start, 2)

        if result.returncode != 0:
            logger.error(
                "数据库备份失败: operator={} error={}",
                current_user.username, result.stderr,
            )
            return DatabaseBackupResponse(
                success=False,
                backup_path="",
                size_mb=0.0,
                duration_seconds=duration,
            )

        size_mb = round(os.path.getsize(backup_path) / (1024 * 1024), 2)

        logger.info(
            "数据库备份成功: operator={} path={} size={}MB duration={}s",
            current_user.username, backup_path, size_mb, duration,
        )
        return DatabaseBackupResponse(
            success=True,
            backup_path=backup_path,
            size_mb=size_mb,
            duration_seconds=duration,
        )
    except subprocess.TimeoutExpired:
        return DatabaseBackupResponse(
            success=False,
            backup_path="",
            size_mb=0.0,
            duration_seconds=300.0,
        )
    except Exception as e:
        logger.error(
            "数据库备份异常: operator={} error={}",
            current_user.username, str(e),
        )
        return DatabaseBackupResponse(
            success=False,
            backup_path="",
            size_mb=0.0,
            duration_seconds=round(time_mod.time() - start, 2),
        )


@router.get("/database/list", response_model=list[DatabaseInfo])
async def list_databases(
    current_user: User = Depends(get_current_admin),
):
    """列出所有数据库"""
    try:
        if _is_sqlite():
            db_path = settings.DATABASE_URL.replace("sqlite+aiosqlite:///", "").replace("sqlite:///", "")
            if not os.path.isabs(db_path):
                db_path = os.path.join(os.getcwd(), db_path)
            size_mb = 0.0
            if os.path.exists(db_path):
                size_mb = round(os.path.getsize(db_path) / (1024 * 1024), 2)

            table_count = 0
            async with SlaveSessionLocal() as session:
                result = await session.execute(text(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table'"
                ))
                table_count = result.scalar() or 0

            databases = [DatabaseInfo(
                name=os.path.basename(db_path) or "main",
                charset="utf-8",
                collation="",
                tables=table_count,
                size_mb=size_mb,
                created_at=datetime.fromtimestamp(
                    os.path.getmtime(db_path)
                ).isoformat() if os.path.exists(db_path) else "",
            )]

            logger.info(
                "列出数据库(SQLite): operator={} count={}",
                current_user.username, len(databases),
            )
            return databases

        async with SlaveSessionLocal() as session:
            result = await session.execute(text("SHOW DATABASES"))
            rows = result.fetchall()

        databases = []
        for row in rows:
            db_name = row[0] if isinstance(row, (list, tuple)) else row[0]
            if db_name in ("information_schema", "mysql", "performance_schema", "sys"):
                continue
            databases.append(DatabaseInfo(
                name=db_name,
                charset="",
                collation="",
                tables=0,
                size_mb=0.0,
                created_at="",
            ))

        logger.info(
            "列出数据库: operator={} count={}",
            current_user.username, len(databases),
        )
        return databases
    except Exception as e:
        logger.error(
            "列出数据库失败: operator={} error={}",
            current_user.username, str(e),
        )
        raise HTTPException(status_code=500, detail=f"列出数据库失败: {str(e)}")


# ===========================================================================
# Redis 管理增强
# 存储: site_settings 表(key 前缀 redis_conf_)
# ===========================================================================

# ---------- Redis 配置键名前缀 ----------
_REDIS_CONF_KEY_PREFIX = "redis_conf_"


async def _load_redis_config() -> dict:
    """从 site_settings 加载 Redis 配置"""
    settings_dict = await get_all_settings()
    defaults = RedisConnectionConfig()
    result = {}
    for field_name in defaults.model_fields:
        key = f"{_REDIS_CONF_KEY_PREFIX}{field_name}"
        raw = settings_dict.get(key)
        if raw is not None and raw != "":
            if field_name in ("port", "db", "timeout"):
                try:
                    result[field_name] = int(raw)
                except (ValueError, TypeError):
                    result[field_name] = getattr(defaults, field_name)
            else:
                result[field_name] = raw
        else:
            result[field_name] = getattr(defaults, field_name)
    return result


def _mask_redis_password(password: str) -> str:
    """Redis 密码脱敏"""
    if not password or len(password) <= 4:
        return "****" if password else ""
    return f"{password[:2]}****{password[-2:]}"


@router.get("/redis/config", response_model=RedisConnectionConfig)
async def get_redis_config(
    current_user: User = Depends(get_current_admin),
):
    """获取 Redis 配置(密码脱敏)"""
    cfg = await _load_redis_config()
    db_val = cfg["db"]
    return RedisConnectionConfig(
        host=cfg["host"],
        port=cfg["port"],
        password=_mask_redis_password(cfg["password"]),
        db=db_val,
        database=db_val,
        maxmemory=cfg["maxmemory"],
        maxmemory_policy=cfg["maxmemory_policy"],
        timeout=cfg["timeout"],
    )


@router.put("/redis/config", response_model=RedisConnectionConfig)
async def update_redis_config(
    body: RedisConfigUpdate,
    current_user: User = Depends(get_current_admin),
):
    """更新 Redis 配置(连接参数、maxmemory、持久化策略等)"""
    updates = {}
    if body.host is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}host"] = body.host
    if body.port is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}port"] = str(body.port)
    if body.password is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}password"] = body.password
    if body.database is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}db"] = str(body.database)
    if body.maxmemory is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}maxmemory"] = body.maxmemory
    if body.maxmemory_policy is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}maxmemory_policy"] = body.maxmemory_policy
    if body.save_enabled is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}save_enabled"] = "true" if body.save_enabled else "false"
    if body.save_seconds is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}save_seconds"] = str(body.save_seconds)
    if body.save_changes is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}save_changes"] = str(body.save_changes)
    if body.appendonly_enabled is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}appendonly_enabled"] = "true" if body.appendonly_enabled else "false"
    if body.appendfsync is not None:
        updates[f"{_REDIS_CONF_KEY_PREFIX}appendfsync"] = body.appendfsync

    if updates:
        await update_settings(updates, current_user.id)
        logger.info(
            "更新 Redis 配置: operator={} fields={}",
            current_user.username, list(updates.keys()),
        )

    new_cfg = await _load_redis_config()
    new_db_val = new_cfg["db"]
    return RedisConnectionConfig(
        host=new_cfg["host"],
        port=new_cfg["port"],
        password=_mask_redis_password(new_cfg["password"]),
        db=new_db_val,
        database=new_db_val,
        maxmemory=new_cfg["maxmemory"],
        maxmemory_policy=new_cfg["maxmemory_policy"],
        timeout=new_cfg["timeout"],
    )


@router.get("/redis/slowlog", response_model=list[RedisSlowLogInfo])
async def get_redis_slowlog(
    current_user: User = Depends(get_current_admin),
    limit: int = Query(default=20, ge=1, le=100, description="返回条数"),
):
    """获取 Redis 慢查询日志"""
    redis_client = get_redis()
    if not redis_client:
        raise HTTPException(status_code=503, detail="Redis 未连接")

    try:
        raw_logs = await redis_client.slowlog_get(maximum_length=limit)
        logs = []
        for entry in raw_logs:
            # slowlog_get 返回格式: [id, timestamp_time, timestamp_creation, duration, command, client_addr]
            try:
                entry_id = entry[0] if len(entry) > 0 else 0
                ts = entry[1] if len(entry) > 1 else 0
                duration = entry[3] if len(entry) > 3 else 0
                command_raw = entry[4] if len(entry) > 4 else []
                client_addr = entry[5] if len(entry) > 5 else ""
                
                if isinstance(command_raw, (list, tuple)):
                    cmd_str = " ".join(str(p) for p in command_raw)
                else:
                    cmd_str = str(command_raw)
                
                timestamp_str = datetime.fromtimestamp(int(ts) / 1000000).isoformat() if ts else ""
                logs.append(RedisSlowLogInfo(
                    id=int(entry_id),
                    timestamp=timestamp_str,
                    duration_us=int(duration),
                    command=cmd_str,
                    client_addr=str(client_addr),
                ))
            except (IndexError, ValueError, TypeError) as e:
                logger.warning("解析慢日志条目失败: {}", e)
                continue

        logger.info(
            "获取 Redis 慢查询日志: operator={} count={}",
            current_user.username, len(logs),
        )
        return logs
    except Exception as e:
        # fakeredis 可能不支持 slowlog_get 方法或 slowlog 命令
        err_msg = str(e)
        if isinstance(e, AttributeError) or "unknown command" in err_msg:
            logger.warning("当前 Redis 客户端不支持 slowlog_get: {}", err_msg)
            raise HTTPException(status_code=501, detail="当前 Redis 版本不支持慢查询日志功能,请使用真实 Redis 实例")
        logger.error(
            "获取 Redis 慢查询日志失败: operator={} error={}",
            current_user.username, err_msg,
        )
        raise HTTPException(status_code=500, detail=f"获取慢查询日志失败: {err_msg}")


@router.get("/redis/databases", response_model=list[RedisDatabaseInfo])
async def get_redis_databases(
    current_user: User = Depends(get_current_admin),
):
    """获取 Redis 数据库列表信息"""
    redis_client = get_redis()
    if not redis_client:
        raise HTTPException(status_code=503, detail="Redis 未连接")

    try:
        databases = []
        for db_num in range(16):
            try:
                await redis_client.execute_command("SELECT", db_num)
                keys_raw = await redis_client.execute_command("DBSIZE")
                keys_count = int(keys_raw) if keys_raw is not None else 0
                databases.append(RedisDatabaseInfo(
                    db=db_num,
                    db_number=db_num,
                    keys=keys_count,
                    expires=0,
                ))
            except Exception as e:
                logger.debug("获取数据库 {} 信息失败: {}", db_num, e)
                databases.append(RedisDatabaseInfo(
                    db=db_num,
                    db_number=db_num,
                    keys=0,
                    expires=0,
                ))

        logger.info(
            "获取 Redis 数据库列表: operator={}",
            current_user.username,
        )
        return databases
    except Exception as e:
        logger.error(
            "获取 Redis 数据库列表失败: operator={} error={}",
            current_user.username, str(e),
        )
        raise HTTPException(status_code=500, detail=f"获取数据库列表失败: {str(e)}")


# ===========================================================================
# Nginx 管理增强
# 存储: site_settings 表(key 前缀 nginx_conf_)
# ===========================================================================

# ---------- Nginx 配置键名前缀 ----------
_NGINX_CONF_KEY_PREFIX = "nginx_conf_"

_NGINX_CONFIG_PATH = "/etc/nginx/nginx.conf"  # Nginx 主配置路径


async def _load_nginx_config() -> dict:
    """读取 Nginx 配置文件内容"""
    config_content = ""
    syntax_valid = True
    syntax_errors = []

    try:
        if os.path.exists(_NGINX_CONFIG_PATH):
            with open(_NGINX_CONFIG_PATH, "r", encoding="utf-8") as f:
                config_content = f.read()
        else:
            settings_dict = await get_all_settings()
            config_content = settings_dict.get(f"{_NGINX_CONF_KEY_PREFIX}main_config", "")
    except Exception as e:
        syntax_errors.append(f"读取配置文件失败: {str(e)}")
        syntax_valid = False

    return {
        "main_config": config_content,
        "syntax_valid": syntax_valid,
        "syntax_errors": syntax_errors,
        "config_path": _NGINX_CONFIG_PATH,
    }


@router.get("/nginx/config", response_model=NginxConfigPreview)
async def get_nginx_config(
    current_user: User = Depends(get_current_admin),
):
    """获取 Nginx 配置预览(读取 nginx.conf 内容)"""
    cfg = await _load_nginx_config()

    settings_dict = await get_all_settings()
    sites_json = settings_dict.get(f"{_NGINX_CONF_KEY_PREFIX}sites", "[]")
    try:
        sites_list = json.loads(sites_json)
    except (json.JSONDecodeError, TypeError):
        sites_list = []

    included_files = []
    if cfg["main_config"]:
        for line in cfg["main_config"].split("\n"):
            stripped = line.strip()
            if stripped.startswith("include "):
                included_files.append(stripped)

    return NginxConfigPreview(
        main_config=cfg["main_config"],
        sites=[NginxSiteConfig(**s) for s in sites_list] if sites_list else [],
        included_files=included_files,
        syntax_valid=cfg["syntax_valid"],
        syntax_errors=cfg["syntax_errors"],
    )


@router.put("/nginx/config", response_model=NginxConfigPreview)
async def update_nginx_config(
    body: NginxConfigUpdate,
    current_user: User = Depends(get_current_admin),
):
    """更新 Nginx 配置"""
    updates = {
        f"{_NGINX_CONF_KEY_PREFIX}main_config": body.main_config,
    }

    await update_settings(updates, current_user.id)

    config_saved = False
    if body.main_config and os.path.exists(os.path.dirname(_NGINX_CONFIG_PATH)):
        try:
            with open(_NGINX_CONFIG_PATH, "w", encoding="utf-8") as f:
                f.write(body.main_config)
            config_saved = True
        except Exception as e:
            logger.warning(
                "写入 Nginx 配置文件失败: {}", str(e),
            )

    logger.info(
        "更新 Nginx 配置: operator={} bytes={} file_saved={}",
        current_user.username, len(body.main_config), config_saved,
    )

    return await get_nginx_config(current_user)


@router.post("/nginx/config/test", response_model=NginxConfigPreview)
async def test_nginx_config(
    current_user: User = Depends(get_current_admin),
):
    """测试 Nginx 配置语法"""
    import tempfile

    cfg = await _load_nginx_config()
    config_content = cfg["main_config"]

    try:
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".conf", delete=False, encoding="utf-8"
        ) as tmp:
            tmp.write(config_content)
            tmp_path = tmp.name

        result = subprocess.run(
            ["nginx", "-t", "-c", tmp_path],
            capture_output=True,
            text=True,
            timeout=30,
        )

        syntax_valid = result.returncode == 0
        syntax_errors = []
        if not syntax_valid:
            syntax_errors.append(result.stderr or result.stdout or "语法检查失败")

        try:
            os.unlink(tmp_path)
        except Exception:
            pass

        logger.info(
            "Nginx 配置语法测试: operator={} valid={}",
            current_user.username, syntax_valid,
        )

        settings_dict = await get_all_settings()
        sites_json = settings_dict.get(f"{_NGINX_CONF_KEY_PREFIX}sites", "[]")
        try:
            sites_list = json.loads(sites_json)
        except (json.JSONDecodeError, TypeError):
            sites_list = []

        return NginxConfigPreview(
            main_config=config_content,
            sites=[NginxSiteConfig(**s) for s in sites_list] if sites_list else [],
            included_files=[],
            syntax_valid=syntax_valid,
            syntax_errors=syntax_errors,
        )
    except FileNotFoundError:
        raise HTTPException(status_code=500, detail="nginx 命令未找到,请确认已安装 Nginx")
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=500, detail="Nginx 语法检查超时")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Nginx 语法检查失败: {str(e)}")


# ===========================================================================
# 日志 AI 配置(独立于审计 AI,支持 login/system 两种日志类型)
# 存储: site_settings 表(key 前缀 log_ai_login_ / log_ai_system_)
# ===========================================================================

# ---------- 日志 AI 配置键名前缀映射 ----------
_LOG_AI_PREFIX_MAP = {
    "login": "log_ai_login_",
    "system": "log_ai_system_",
}


def _get_log_ai_prefix(log_type: str) -> str:
    """根据日志类型获取配置键前缀"""
    if log_type not in _LOG_AI_PREFIX_MAP:
        raise HTTPException(status_code=400, detail=f"不支持的日志类型: {log_type},支持: login/system")
    return _LOG_AI_PREFIX_MAP[log_type]


async def _load_log_ai_config(log_type: str) -> dict:
    """从 site_settings 加载指定日志类型的 AI 配置"""
    prefix = _get_log_ai_prefix(log_type)
    settings_dict = await get_all_settings()
    defaults = LogAIConfig()
    result = {}
    for field_name in defaults.model_fields:
        key = f"{prefix}{field_name}"
        raw = settings_dict.get(key)
        if raw is not None:
            if field_name == "api_key":
                result[field_name] = raw
            elif field_name in ("enabled", "auto_analyze"):
                result[field_name] = raw.lower() in ("true", "1", "yes")
            elif field_name in ("timeout", "alert_threshold"):
                result[field_name] = int(raw)
            else:
                result[field_name] = raw
        else:
            result[field_name] = getattr(defaults, field_name)
    return result


@router.get("/logs/ai-config/{log_type}", response_model=LogAIConfig)
async def get_logs_ai_config(
    log_type: str,
    current_user: User = Depends(get_current_admin),
):
    """获取指定日志类型的 AI 配置"""
    cfg = await _load_log_ai_config(log_type)
    return LogAIConfig(
        provider=cfg["provider"],
        api_key=_mask_api_key(cfg["api_key"]),
        api_key_configured=bool(cfg["api_key"]),
        api_base=cfg["api_base"],
        model=cfg["model"],
        enabled=cfg["enabled"],
        timeout=cfg["timeout"],
        auto_analyze=cfg["auto_analyze"],
        alert_threshold=cfg["alert_threshold"],
    )


@router.put("/logs/ai-config/{log_type}", response_model=LogAIConfig)
async def update_logs_ai_config(
    log_type: str,
    body: LogAIConfigUpdate,
    current_user: User = Depends(get_current_admin),
):
    """更新指定日志类型的 AI 配置"""
    prefix = _get_log_ai_prefix(log_type)
    cfg = await _load_log_ai_config(log_type)
    updates = {}

    for field_name, value in body.model_dump(exclude_unset=True).items():
        key = f"{prefix}{field_name}"
        if field_name == "api_key":
            if value:
                updates[key] = value
        elif field_name == "api_base":
            # 【SSRF 防护】校验 api_base URL
            assert_external_url_safe(value, f"Logs AI API Base ({log_type})")
            updates[key] = str(value)
        elif isinstance(value, bool):
            updates[key] = "true" if value else "false"
        else:
            updates[key] = str(value)

    if updates:
        await update_settings(updates, current_user.id)
        logger.info(
            "更新日志 AI 配置: operator={} log_type={} fields={}",
            current_user.username, log_type, list(updates.keys()),
        )

    new_cfg = await _load_log_ai_config(log_type)
    return LogAIConfig(
        provider=new_cfg["provider"],
        api_key=_mask_api_key(new_cfg["api_key"]),
        api_key_configured=bool(new_cfg["api_key"]),
        api_base=new_cfg["api_base"],
        model=new_cfg["model"],
        enabled=new_cfg["enabled"],
        timeout=new_cfg["timeout"],
        auto_analyze=new_cfg["auto_analyze"],
        alert_threshold=new_cfg["alert_threshold"],
    )


@router.post("/logs/ai-config/{log_type}/test", response_model=LogAIConfig)
async def test_logs_ai_config(
    log_type: str,
    current_user: User = Depends(get_current_admin),
):
    """测试指定日志类型的 AI 连接"""
    import httpx

    cfg = await _load_log_ai_config(log_type)
    if not cfg["api_key"]:
        return LogAIConfig(
            provider=cfg["provider"],
            api_key="",
            api_key_configured=False,
            api_base=cfg["api_base"],
            model=cfg["model"],
            enabled=cfg["enabled"],
            timeout=cfg["timeout"],
            auto_analyze=cfg["auto_analyze"],
            alert_threshold=cfg["alert_threshold"],
            test_status="failed",
            test_message="未配置 API Key,请先填写",
        )

    # 【SSRF 防护】二次校验 api_base
    assert_external_url_safe(cfg["api_base"], f"Logs AI API Base ({log_type})")

    try:
        async with httpx.AsyncClient(timeout=cfg["timeout"]) as client:
            resp = await client.post(
                f"{cfg['api_base']}/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {cfg['api_key']}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": cfg["model"],
                    "messages": [
                        {"role": "user", "content": "请回复 OK"},
                    ],
                    "max_tokens": 10,
                    "temperature": 0,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            reply = data["choices"][0]["message"]["content"]

        logger.info(
            "日志 AI 连接测试成功: operator={} log_type={} model={} reply={}",
            current_user.username, log_type, cfg["model"], reply,
        )
        return LogAIConfig(
            provider=cfg["provider"],
            api_key=_mask_api_key(cfg["api_key"]),
            api_key_configured=True,
            api_base=cfg["api_base"],
            model=cfg["model"],
            enabled=cfg["enabled"],
            timeout=cfg["timeout"],
            auto_analyze=cfg["auto_analyze"],
            alert_threshold=cfg["alert_threshold"],
            test_status="success",
            test_message=f"连接成功!模型回复: {reply}",
        )
    except httpx.TimeoutException:
        return LogAIConfig(
            provider=cfg["provider"],
            api_key=_mask_api_key(cfg["api_key"]),
            api_key_configured=True,
            api_base=cfg["api_base"],
            model=cfg["model"],
            enabled=cfg["enabled"],
            timeout=cfg["timeout"],
            auto_analyze=cfg["auto_analyze"],
            alert_threshold=cfg["alert_threshold"],
            test_status="failed",
            test_message=f"连接超时({cfg['timeout']}s),请检查网络或增加超时时间",
        )
    except httpx.HTTPStatusError as e:
        status = e.response.status_code
        detail = e.response.text[:200]
        return LogAIConfig(
            provider=cfg["provider"],
            api_key=_mask_api_key(cfg["api_key"]),
            api_key_configured=True,
            api_base=cfg["api_base"],
            model=cfg["model"],
            enabled=cfg["enabled"],
            timeout=cfg["timeout"],
            auto_analyze=cfg["auto_analyze"],
            alert_threshold=cfg["alert_threshold"],
            test_status="failed",
            test_message=f"API 返回错误 {status}: {detail}",
        )
    except Exception as e:
        return LogAIConfig(
            provider=cfg["provider"],
            api_key=_mask_api_key(cfg["api_key"]),
            api_key_configured=True,
            api_base=cfg["api_base"],
            model=cfg["model"],
            enabled=cfg["enabled"],
            timeout=cfg["timeout"],
            auto_analyze=cfg["auto_analyze"],
            alert_threshold=cfg["alert_threshold"],
            test_status="failed",
            test_message=f"连接异常: {str(e)}",
        )


# ===========================================================================
# 系统日志查询
# 从登录日志 + 审计日志聚合查询,支持级别/来源/日期筛选+分页
# ===========================================================================

@router.get("/system-logs", response_model=PaginatedResponse[SystemLogEntry])
async def query_system_logs(
    level: str = Query(default=None, description="日志级别: DEBUG/INFO/WARNING/ERROR/CRITICAL"),
    module: str = Query(default=None, description="来源模块: auth/database/api/cache/scheduler"),
    keyword: str = Query(default=None, description="关键词搜索"),
    start_date: str = Query(default=None, description="起始日期(YYYY-MM-DD)"),
    end_date: str = Query(default=None, description="结束日期(YYYY-MM-DD)"),
    page: int = Query(default=1, ge=1, description="页码"),
    page_size: int = Query(default=50, ge=1, le=200, description="每页数量"),
    current_user: User = Depends(get_current_admin),
):
    """查询系统日志(支持级别/模块/关键词/日期筛选+分页)"""
    try:
        async with SlaveSessionLocal() as session:
            all_entries = []

            # ---------- 查询登录日志 ----------
            if not module or module == "auth":
                login_query = select(LoginLog)
                if start_date:
                    login_query = login_query.where(LoginLog.login_time >= start_date)
                if end_date:
                    login_query = login_query.where(LoginLog.login_time <= f"{end_date} 23:59:59")
                login_result = await session.execute(login_query.order_by(LoginLog.login_time.desc()))
                login_logs = login_result.scalars().all()

                for log in login_logs:
                    log_level = "INFO" if log.success else "WARNING"
                    if level and log_level != level.upper():
                        continue
                    msg = f"登录{'成功' if log.success else '失败'}: {log.username} IP={log.ip}"
                    if log.failure_reason:
                        msg += f" 原因={log.failure_reason}"
                    # 关键词筛选
                    if keyword and keyword.lower() not in msg.lower():
                        continue
                    all_entries.append(SystemLogEntry(
                        id=log.id,
                        created_at=log.login_time.isoformat() if log.login_time else "",
                        level=log_level,
                        module="auth",
                        message=msg,
                        traceback=None,
                        ip=log.ip,
                        user_id=log.user_id,
                    ))

            # ---------- 查询审计日志 ----------
            if not module or module in ("database", "api", "auth"):
                audit_query = select(AuditLog)
                if start_date:
                    audit_query = audit_query.where(AuditLog.created_at >= start_date)
                if end_date:
                    audit_query = audit_query.where(AuditLog.created_at <= f"{end_date} 23:59:59")
                if level:
                    level_map = {"INFO": 0, "WARNING": 400, "ERROR": 500, "DEBUG": 100, "CRITICAL": 500}
                    min_status = level_map.get(level.upper(), 0)
                    audit_query = audit_query.where(AuditLog.status_code >= min_status)
                audit_result = await session.execute(audit_query.order_by(AuditLog.created_at.desc()))
                audit_logs = audit_result.scalars().all()

                for log in audit_logs:
                    if log.status_code >= 500:
                        log_level = "ERROR"
                    elif log.status_code >= 400:
                        log_level = "WARNING"
                    elif log.status_code >= 300:
                        log_level = "INFO"
                    else:
                        log_level = "INFO"
                    msg = f"审计: {log.operator_username} {log.action} {log.target_type}"
                    if log.target_id:
                        msg += f"#{log.target_id}"
                    msg += f" IP={log.ip}"
                    # 关键词筛选
                    if keyword and keyword.lower() not in msg.lower() and keyword.lower() not in (log.detail or "").lower():
                        continue
                    # 模块映射
                    log_module = log.module if log.module else "api"
                    all_entries.append(SystemLogEntry(
                        id=log.id,
                        created_at=log.created_at.isoformat() if log.created_at else "",
                        level=log_level,
                        module=log_module,
                        message=msg,
                        traceback=log.detail,
                        ip=log.ip,
                        user_id=log.operator_id,
                    ))

            # ---------- 排序 + 分页 ----------
            all_entries.sort(key=lambda x: x.created_at, reverse=True)

            total = len(all_entries)
            total_pages = calc_total_pages(total, page_size)
            offset = calc_offset(page, page_size)
            items = all_entries[offset:offset + page_size]

            logger.info(
                "查询系统日志: operator={} total={} page={}",
                current_user.username, total, page,
            )
            return PaginatedResponse[SystemLogEntry](
                items=items,
                total=total,
                page=page,
                page_size=page_size,
                total_pages=total_pages,
            )
    except Exception as e:
        logger.error(
            "查询系统日志失败: operator={} error={}",
            current_user.username, str(e),
        )
        raise HTTPException(status_code=500, detail=f"查询系统日志失败: {str(e)}")


# ===========================================================================
# 系统日志 AI 分析
# ===========================================================================

class SystemLogAnalyzeRequest(BaseModel):
    """系统日志 AI 分析请求"""
    start_date: str | None = None
    end_date: str | None = None
    max_logs: int = 100
    focus: str = "all"


@router.post("/system-logs/analyze")
async def analyze_system_logs(
    req: SystemLogAnalyzeRequest,
    current_user: User = Depends(get_current_admin),
):
    """
    系统日志 AI 分析
    - 支持本地规则引擎分析 + DeepSeek AI 大模型增强
    - 返回风险等级统计、问题列表、修复建议
    """
    import httpx as ai_httpx  # AI HTTP 客户端

    # ---------- 加载 AI 配置 ----------
    ai_cfg = await _load_log_ai_config("system")
    ai_enabled = ai_cfg.get("enabled", False)
    api_key = ai_cfg.get("api_key", "")

    # ---------- 查询日志 ----------
    async with SlaveSessionLocal() as session:
        all_entries = []

        # 查询登录日志
        login_query = select(LoginLog)
        if req.start_date:
            login_query = login_query.where(LoginLog.login_time >= req.start_date)
        if req.end_date:
            login_query = login_query.where(LoginLog.login_time <= f"{req.end_date} 23:59:59")
        login_result = await session.execute(login_query.order_by(LoginLog.login_time.desc()))
        login_logs = login_result.scalars().all()

        for log in login_logs[:50]:  # 限制数量
            log_level = "INFO" if log.success else "WARNING"
            msg = f"登录{'成功' if log.success else '失败'}: {log.username} IP={log.ip}"
            if log.failure_reason:
                msg += f" 原因={log.failure_reason}"
            all_entries.append({
                "id": log.id,
                "level": log_level,
                "module": "auth",
                "message": msg,
                "ip": log.ip,
                "created_at": log.login_time.isoformat() if log.login_time else "",
                "status_code": 200 if log.success else 401,
            })

        # 查询审计日志
        audit_query = select(AuditLog)
        if req.start_date:
            audit_query = audit_query.where(AuditLog.created_at >= req.start_date)
        if req.end_date:
            audit_query = audit_query.where(AuditLog.created_at <= f"{req.end_date} 23:59:59")
        audit_result = await session.execute(audit_query.order_by(AuditLog.created_at.desc()))
        audit_logs = audit_result.scalars().all()

        for log in audit_logs[:50]:  # 限制数量
            if log.status_code >= 500:
                log_level = "ERROR"
            elif log.status_code >= 400:
                log_level = "WARNING"
            else:
                log_level = "INFO"
            msg = f"审计: {log.operator_username} {log.action} {log.target_type}"
            if log.target_id:
                msg += f"#{log.target_id}"
            msg += f" IP={log.ip}"
            all_entries.append({
                "id": log.id,
                "level": log_level,
                "module": log.module,
                "message": msg,
                "ip": log.ip,
                "created_at": log.created_at.isoformat() if log.created_at else "",
                "status_code": log.status_code,
            })

    # ---------- 本地规则分析 ----------
    total = len(all_entries)
    level_counts = {"critical": 0, "medium": 0, "low": 0}
    issues = []
    by_level = {}
    by_module = {}
    recommendations = []

    for entry in all_entries:
        level = entry["level"]
        module = entry["module"]
        by_level[level] = by_level.get(level, 0) + 1
        by_module[module] = by_module.get(module, 0) + 1

        if level == "CRITICAL":
            level_counts["critical"] += 1
            issues.append({
                "type": "critical_log",
                "severity": "critical",
                "message": f"严重日志: {entry['message']}",
                "log_id": entry["id"],
                "operator": None,
                "timestamp": entry["created_at"],
            })
        elif level == "ERROR":
            level_counts["critical"] += 1
            issues.append({
                "type": "error_log",
                "severity": "critical",
                "message": f"错误日志: {entry['message']}",
                "log_id": entry["id"],
                "operator": None,
                "timestamp": entry["created_at"],
            })
        elif level == "WARNING":
            level_counts["medium"] += 1
            issues.append({
                "type": "warning_log",
                "severity": "medium",
                "message": f"警告日志: {entry['message']}",
                "log_id": entry["id"],
                "operator": None,
                "timestamp": entry["created_at"],
            })
        else:
            level_counts["low"] += 1

    # 生成建议
    if level_counts["critical"] > 0:
        recommendations.append("【紧急】存在严重级别日志,请立即排查相关错误")
    if level_counts["medium"] > 0:
        recommendations.append("【重要】存在警告级别日志,建议关注并优化")
    recommendations.append("定期检查系统日志,配置日志告警阈值")
    recommendations.append("启用 AI 自动分析,实现异常实时监控")

    # ---------- AI 增强分析 ----------
    engine = "rule"
    ai_model = ""
    ai_summary = ""

    if ai_enabled and api_key and total > 0:
        try:
            # 格式化日志给 AI
            logs_text = "\n".join([
                f"[{e['created_at']}] {e['level']} {e['module']}: {e['message']}"
                for e in all_entries[:30]  # 最多 30 条
            ])

            ai_prompt = f"""你是系统监控专家。请分析以下 {total} 条系统日志,识别异常模式和潜在问题。

日志:
{logs_text}

请返回JSON格式:
{{"summary": "分析摘要", "risk_level": "low/medium/critical", "recommendations": ["建议1", "建议2"]}}"""

            async with ai_httpx.AsyncClient(timeout=ai_cfg.get("timeout", 30)) as client:
                resp = await client.post(
                    f"{ai_cfg.get('api_base', 'https://api.deepseek.com')}/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": ai_cfg.get("model", "deepseek-chat"),
                        "messages": [{"role": "user", "content": ai_prompt}],
                        "max_tokens": 1000,
                    },
                )
                if resp.status_code == 200:
                    ai_result = resp.json()
                    ai_content = ai_result.get("choices", [{}])[0].get("message", {}).get("content", "")
                    # 尝试解析 AI 返回的 JSON
                    try:
                        ai_data = json.loads(ai_content)
                        ai_summary = ai_data.get("summary", "")
                        ai_recommendations = ai_data.get("recommendations", [])
                        if ai_recommendations:
                            recommendations.extend(ai_recommendations)
                        risk_level = ai_data.get("risk_level", "")
                        if risk_level == "critical":
                            level_counts["critical"] += 5
                        elif risk_level == "medium":
                            level_counts["medium"] += 3
                    except json.JSONDecodeError:
                        ai_summary = ai_content
                    engine = "deepseek"
                    ai_model = ai_cfg.get("model", "")
        except Exception as e:
            logger.warning("AI 分析调用失败,使用规则引擎结果: {}", str(e))

    # ---------- 汇总结果 ----------
    risk_level = "low"
    if level_counts["critical"] >= 3:
        risk_level = "critical"
    elif level_counts["critical"] >= 1 or level_counts["medium"] >= 5:
        risk_level = "medium"

    summary = ai_summary or (
        f"共分析 {total} 条系统日志。"
        f"严重 {level_counts['critical']} 条、中等 {level_counts['medium']} 条、低等 {level_counts['low']} 条。"
        f"整体风险: {risk_level}。"
    )

    logger.info(
        "系统日志 AI 分析: operator={} total={} engine={} risk={}",
        current_user.username, total, engine, risk_level,
    )

    return {
        "summary": summary,
        "risk_level": risk_level,
        "engine": engine,
        "ai_model": ai_model,
        "total_logs": total,
        "level_counts": level_counts,
        "issues": issues[:20],  # 最多返回 20 条问题
        "recommendations": recommendations[:10],  # 最多 10 条建议
        "stats": {
            "by_level": by_level,
            "by_module": by_module,
        },
    }


# ===========================================================================
# 服务状态监控
# ===========================================================================

_SERVICE_NAMES = ("nginx", "redis", "database", "app")


@router.get("/services/status", response_model=list[ServiceStatusResponse])
async def get_services_status(
    current_user: User = Depends(get_current_admin),
):
    """获取所有服务状态概览"""
    redis_instance = get_redis()

    results = []

    # ---------- Nginx ----------
    nginx_running = False
    nginx_version = ""
    try:
        result = subprocess.run(
            ["nginx", "-v"],
            capture_output=True, text=True, timeout=5,
        )
        nginx_version = result.stderr.split("/")[-1].strip() if result.stderr else ""
        nginx_running = True
    except (FileNotFoundError, subprocess.TimeoutExpired):
        pass

    nginx_details = {}
    try:
        if os.path.exists(_NGINX_CONFIG_PATH):
            nginx_details["config_path"] = _NGINX_CONFIG_PATH
    except Exception:
        pass

    results.append(ServiceStatusResponse(
        name="nginx",
        running=nginx_running,
        status="running" if nginx_running else "stopped",
        uptime_seconds=0,
        version=nginx_version,
        details=nginx_details,
        last_check=datetime.now().isoformat(),
    ))

    # ---------- Redis ----------
    redis_running = False
    redis_version = ""
    redis_details = {}
    try:
        if redis_instance:
            info = await redis_instance.info("server")
            redis_version = info.get("redis_version", "")
            redis_running = True
            redis_details["connected_clients"] = info.get("connected_clients", 0)
            redis_details["used_memory_human"] = info.get("used_memory_human", "")
    except Exception:
        pass

    results.append(ServiceStatusResponse(
        name="redis",
        running=redis_running,
        status="running" if redis_running else "stopped",
        uptime_seconds=0,
        version=redis_version,
        details=redis_details,
        last_check=datetime.now().isoformat(),
    ))

    # ---------- Database ----------
    db_running = False
    db_version = ""
    db_details = {}
    try:
        async with SlaveSessionLocal() as session:
            result = await session.execute(text("SELECT VERSION()"))
            row = result.fetchone()
            db_version = row[0] if row else ""
            db_running = True
    except Exception:
        pass

    results.append(ServiceStatusResponse(
        name="database",
        running=db_running,
        status="running" if db_running else "stopped",
        uptime_seconds=0,
        version=db_version,
        details=db_details,
        last_check=datetime.now().isoformat(),
    ))

    # ---------- App ----------
    results.append(ServiceStatusResponse(
        name="app",
        running=True,
        status="running",
        uptime_seconds=0,
        version=settings.VERSION if hasattr(settings, "VERSION") else "",
        details={"environment": settings.APP_ENV if hasattr(settings, "APP_ENV") else "production"},
        last_check=datetime.now().isoformat(),
    ))

    logger.info(
        "获取服务状态: operator={} services={}",
        current_user.username, [s.name for s in results],
    )
    return results


@router.post("/services/{name}/control", response_model=ServiceStatusResponse)
async def control_service(
    name: str,
    body: ServiceControlRequest,
    current_user: User = Depends(get_current_admin),
):
    """控制服务(restart/reload/stop)"""
    # 【安全加固】name 仅接受白名单值(防止路径注入)
    if name not in _SERVICE_NAMES:
        raise HTTPException(status_code=400, detail=f"不支持的服务: {name},支持: {', '.join(_SERVICE_NAMES)}")

    if not body.confirm:
        raise HTTPException(status_code=400, detail="请确认操作(confirm=true)")

    action = body.action
    # 【安全加固】action 严格白名单校验
    if action not in ("start", "stop", "restart", "reload"):
        raise HTTPException(status_code=400, detail=f"不支持的操作: {action}")

    # 【安全加固】service_map 中所有值均为硬编码常量,完全由 _SERVICE_NAMES 控制
    service_map = {
        "nginx": "nginx",
        "redis": "redis-server",
        "database": "mysql",
        "app": None,  # app 不通过命令行控制
    }

    service_cmd = service_map.get(name)
    if not service_cmd:
        raise HTTPException(status_code=400, detail=f"服务 {name} 不支持命令行控制")

    try:
        # 【安全加固】所有命令均使用硬编码列表(常量),不接收任何用户输入拼接
        cmd = None
        if name == "nginx":
            if action in ("restart", "reload"):
                cmd = ["nginx", "-s", "reload"]
            elif action == "stop":
                cmd = ["nginx", "-s", "stop"]
            elif action == "start":
                cmd = ["nginx"]
        elif name == "redis":
            if action in ("restart", "reload"):
                cmd = ["redis-cli", "shutdown", "nosave"]
            elif action == "stop":
                cmd = ["redis-cli", "shutdown"]
        elif name == "database":
            if action in ("restart", "reload"):
                cmd = ["systemctl", "restart", "mysql"]
            elif action == "stop":
                cmd = ["systemctl", "stop", "mysql"]
            elif action == "start":
                cmd = ["systemctl", "start", "mysql"]

        if not cmd:
            raise HTTPException(status_code=400, detail=f"服务 {name} 不支持操作 {action}")

        result = subprocess.run(
            cmd,  # 硬编码列表,绝不含用户输入
            capture_output=True, text=True, timeout=30,
        )

        logger.info(
            "服务控制: operator={} service={} action={} exit_code={}",
            current_user.username, name, action, result.returncode,
        )

        new_status = "running" if result.returncode == 0 else "error"
        return ServiceStatusResponse(
            name=name,
            running=result.returncode == 0,
            status=new_status,
            uptime_seconds=0,
            version="",
            details={
                "action": action,
                "exit_code": result.returncode,
                "output": (result.stdout or "")[:500],
                "error": (result.stderr or "")[:500],
            },
            last_check=datetime.now().isoformat(),
        )
    except FileNotFoundError:
        raise HTTPException(status_code=500, detail=f"命令未找到: {service_cmd}")
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=500, detail=f"操作超时: {action} {name}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"操作失败: {str(e)}")


# ===========================================================================
# 光标与看板娘(随鼠标)管理
# ===========================================================================
@router.get("/cursor-mascot/config", response_model=CursorMascotConfigResponse)
async def get_cursor_mascot(
    current_user: User = Depends(get_current_admin),
):
    """获取光标与看板娘运行配置(后台管理用,实际与公开接口数据一致)"""
    cfg = await get_cursor_mascot_config()  # 读取配置
    logger.info("get_cursor_mascot: operator={}", current_user.username)  # 记录日志
    return CursorMascotConfigResponse(**cfg)  # 按 schema 返回


@router.put("/cursor-mascot/config", response_model=CursorMascotConfigResponse)
async def update_cursor_mascot(
    body: CursorMascotConfigUpdate,
    current_user: User = Depends(get_current_admin),
):
    """批量更新光标与看板娘配置(白名单由服务层校验,过滤非 cursor_*/mascot_* 键)"""
    if not isinstance(body.settings, dict):  # 参数类型校验
        raise HTTPException(status_code=400, detail="settings 必须是字典")
    # 限制单次提交的键数量,防止误传海量键
    if len(body.settings) > 50:
        raise HTTPException(status_code=400, detail="单次最多更新 50 项配置")
    # 写入数据库
    cfg = await update_cursor_mascot_config(body.settings, user_id=current_user.id)
    logger.info(
        "update_cursor_mascot: operator={} updated={} keys",
        current_user.username, list(body.settings.keys()),
    )
    return CursorMascotConfigResponse(**cfg)  # 返回最新配置


# ===========================================================================
# 公开接口(无需登录,前台直接拉取光标与看板娘配置)
# ===========================================================================
@router.get("/public/cursor-mascot", response_model=CursorMascotConfigResponse)
async def get_public_cursor_mascot():
    """前台公开接口:获取光标与看板娘配置(仅暴露白名单字段,无敏感信息)"""
    cfg = await get_cursor_mascot_config()  # 读取配置
    return CursorMascotConfigResponse(**cfg)  # 按 schema 返回