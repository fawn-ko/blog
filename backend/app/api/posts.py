"""
文章路由 — Anime Blog
文章 CRUD,支持分页、缓存、Markdown 渲染、浏览量统计
"""
import asyncio  # 异步并发:分类/标签关联查询并行化
import time  # 时间戳生成与计时
import markdown  # Markdown 渲染库
import bleach  # HTML 净化防 XSS
from slugify import slugify  # URL slug 生成
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status  # 路由、依赖、异常、查询、请求、状态码
from loguru import logger  # 结构化日志
from sqlalchemy import select, func, update  # SQL 查询、函数、更新
from sqlalchemy.ext.asyncio import AsyncSession  # 异步数据库会话
from sqlalchemy.orm import selectinload  # 预加载关联

from app.database import get_db, get_master_db  # 获取从库/主库会话
from app.core.cache import cache_get, cache_set, cache_delete, cache_delete_pattern  # 缓存工具
from app.redis_client import get_redis  # Redis 客户端
from app.models.post import Post  # 文章数据模型
from app.models.category import Category  # 分类数据模型
from app.models.tag import Tag  # 标签数据模型
from app.models.user import User  # 用户数据模型
from app.api.deps import get_current_user, get_current_admin  # 当前用户/管理员依赖
from app.schemas.post import (  # 文章相关 Schema
    PostCreate, PostUpdate, PostResponse, PostListItem, PaginatedPosts,
)
from app.utils.pagination import calc_offset, calc_total_pages  # 分页工具

router = APIRouter(prefix="/posts", tags=["文章"])


from app.utils.request import get_client_ip, get_user_agent  # 客户端 IP 提取


# ---------- Markdown 渲染 + HTML 净化 ----------
def render_inline(text: str) -> str:
    """行内 Markdown 渲染(**粗体** *斜体* `代码` [链接](url)) — 用于块编辑器内容"""
    import re  # 正则表达式
    from urllib.parse import urlparse
    # 先 HTML 转义防 XSS
    result = (
        text.replace("&", "&amp;")  # 转义 &
        .replace("<", "&lt;")  # 转义 <
        .replace(">", "&gt;")  # 转义 >
        .replace('"', "&quot;")  # 转义 "
        .replace("'", "&#39;")  # 转义 '
    )
    # 行内代码 `code`
    result = re.sub(r"`([^`]+)`", r'<code class="inline-code">\1</code>', result)  # 替换为行内代码
    # 粗体 **text**
    result = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", result)  # 替换为粗体
    # 斜体 *text*
    result = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<em>\1</em>", result)  # 替换为斜体
    # 链接 [text](url) — 校验 URL 协议,禁止 javascript:/data: 等危险协议
    def _safe_link_replacer(match):
        link_text = match.group(1)
        link_url = match.group(2)
        # 协议白名单校验
        parsed = urlparse(link_url)
        if parsed.scheme and parsed.scheme.lower() not in {"http", "https", "mailto"}:
            # 危险协议: 只返回文本,不创建链接
            return f'{link_text}'
        # 空协议或相对路径: 安全
        return f'<a href="{link_url}" target="_blank" rel="noopener noreferrer">{link_text}</a>'
    result = re.sub(
        r"\[([^\]]+)\]\(([^)]+)\)",  # 匹配链接语法
        _safe_link_replacer,  # 使用安全替换函数
        result,
    )
    return result  # 返回渲染结果


def render_blocks_to_html(content: str) -> str:
    """将块编辑器 JSON 内容渲染为 HTML(与前端 blockSerializer 保持一致)"""
    import json  # JSON 解析

    try:
        blocks = json.loads(content)  # 解析块编辑器 JSON
        if not isinstance(blocks, list):
            raise ValueError("not a list")  # 非列表则抛出异常
    except (json.JSONDecodeError, ValueError):
        # JSON 解析失败,降级为 Markdown 渲染
        return render_markdown_legacy(content)  # 回退到旧版 Markdown 渲染

    parts = []  # 存储各块渲染结果
    # 提示框变体样式
    callout_styles = {  # 提示框样式映射
        "info":    {"bg": "#eff6ff", "border": "#3b82f6"},  # 信息样式
        "warning": {"bg": "#fffbeb", "border": "#f59e0b"},  # 警告样式
        "success": {"bg": "#f0fdf4", "border": "#22c55e"},  # 成功样式
        "error":   {"bg": "#fef2f2", "border": "#ef4444"},  # 错误样式
    }

    for block in blocks:  # 遍历每个块
        btype = block.get("type", "")  # 获取块类型
        data = block.get("data", {})  # 获取块数据

        if btype == "paragraph":  # 段落
            text = data.get("text", "")  # 获取文本
            if text.strip():
                parts.append(f'<p class="block-paragraph">{render_inline(text)}</p>')  # 渲染段落

        elif btype == "heading":  # 标题
            level = data.get("level", 2)  # 获取标题级别
            text = data.get("text", "")  # 获取文本
            tag = f"h{level}"  # 构建标签
            parts.append(f'<{tag} class="block-heading block-heading-{level}">{render_inline(text)}</{tag}>')  # 渲染标题

        elif btype == "image":  # 图片
            url = data.get("url", "")  # 获取图片 URL
            alt = data.get("alt", "")  # 获取替代文本
            width = data.get("width", "")  # 获取宽度
            caption = data.get("caption", "")  # 获取标题
            width_attr = f' style="width:{width}"' if width else ""  # 宽度样式
            cap_html = f'<figcaption class="block-image-caption">{caption}</figcaption>' if caption else ""  # 标题 HTML
            if url:
                parts.append(f'<figure class="block-image"><img src="{url}" alt="{alt}"{width_attr} />{cap_html}</figure>')  # 渲染图片

        elif btype == "code":  # 代码块
            language = data.get("language", "text")  # 获取语言
            code = data.get("code", "")  # 获取代码内容
            parts.append(f'<pre class="block-code"><code class="language-{language}">{code}</code></pre>')  # 渲染代码块

        elif btype == "quote":  # 引用
            text = data.get("text", "")  # 获取文本
            author = data.get("author", "")  # 获取作者
            author_html = f'<cite class="block-quote-author">— {author}</cite>' if author else ""  # 作者 HTML
            parts.append(f'<blockquote class="block-quote"><p>{render_inline(text)}</p>{author_html}</blockquote>')  # 渲染引用

        elif btype == "list":  # 列表
            items = data.get("items", [])  # 获取列表项
            ordered = data.get("ordered", False)  # 是否有序
            tag = "ol" if ordered else "ul"  # 选择标签
            items_html = "".join(f"<li>{render_inline(item)}</li>" for item in items)  # 渲染每个列表项
            parts.append(f'<{tag} class="block-list">{items_html}</{tag}>')  # 渲染列表

        elif btype == "divider":  # 分隔线
            parts.append('<hr class="block-divider" />')  # 添加分隔线

        elif btype == "callout":  # 提示框
            text = data.get("text", "")  # 获取文本
            variant = data.get("variant", "info")  # 获取变体类型
            title = data.get("title", "")  # 获取标题
            style = callout_styles.get(variant, callout_styles["info"])  # 获取样式
            title_html = f'<div class="block-callout-title">{title}</div>' if title else ""  # 标题 HTML
            parts.append(
                f'<div class="block-callout" style="background:{style["bg"]};border-left:4px solid {style["border"]}">'
                f'{title_html}<div class="block-callout-body">{render_inline(text)}</div></div>'  # 渲染提示框
            )

        elif btype == "table":  # 表格
            headers = data.get("headers", [])  # 获取表头
            rows = data.get("rows", [])  # 获取行数据
            header_cells = "".join(f"<th>{h}</th>" for h in headers)  # 渲染表头
            body_rows = "".join(
                "<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>"  # 渲染每行
                for row in rows
            )
            parts.append(
                f'<table class="block-table"><thead><tr>{header_cells}</tr></thead><tbody>{body_rows}</tbody></table>'  # 渲染表格
            )

    html = "\n".join(parts)  # 拼接所有块
    # 【安全加固】bleach 净化: 严格限制标签、属性、协议,防 XSS/CSS 注入/tabnabbing
    allowed_tags = [  # 允许的 HTML 标签(仅保留富文本必要语义标签)
        "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6",
        "strong", "em", "b", "i", "u", "s", "sub", "sup",
        "a", "img", "ul", "ol", "li", "blockquote", "code", "pre",
        "table", "thead", "tbody", "tr", "th", "td", "span", "div",
        "figure", "figcaption", "cite",
    ]
    allowed_attrs = {  # 允许的 HTML 属性(移除 style 防 CSS 注入,移除 a[target] 防 tabnabbing)
        "*": ["class", "id"],  # 全局允许的属性(style 已禁止→防止 background:url(javascript:) 等 XSS)
        "a": ["href", "title", "rel"],  # 链接属性(不含 target,配合 rel 仅允许 noopener 白名单值)
        "img": ["src", "alt", "title", "width", "height"],  # 图片属性
    }
    # 协议白名单: 禁止 javascript:/vbscript:/data:(图片 data: 例外),仅允许 http/https/mailto/锚点
    allowed_protocols = {
        "href": ["http", "https", "mailto", "#"],  # 链接协议(锚点 # 保留页内跳转)
        "src": ["http", "https", "data"],  # 图片协议(站内图为相对路径→bleach 自动允许;外链仅允许加密 http/https 或合法内联 data:image)
    }
    # 说明: bleach 会自动 strip 不在白名单的属性; target="_blank" 被移除后自然消除 window.opener 篡改风险
    return bleach.clean(
        html,
        tags=allowed_tags,
        attributes=allowed_attrs,
        protocols=allowed_protocols,
        strip=True,
    )  # 净化 HTML


def render_markdown_legacy(content: str) -> str:
    """将 Markdown 渲染为安全的 HTML(净化防 XSS) — 旧版内容兼容"""
    # 扩展: 代码高亮、表格、目录、围栏代码
    html = markdown.markdown(
        content,  # Markdown 内容
        extensions=["fenced_code", "tables", "toc", "codehilite", "nl2br"],  # 启用扩展
    )
    # 【安全加固】bleach 净化: 严格限制标签、属性、协议,与 render_blocks_to_html 安全策略对齐
    allowed_tags = [  # 允许的 HTML 标签
        "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6",
        "strong", "em", "b", "i", "u", "s", "sub", "sup",
        "a", "img", "ul", "ol", "li", "blockquote", "code", "pre",
        "table", "thead", "tbody", "tr", "th", "td", "span", "div",
    ]
    allowed_attrs = {  # 允许的 HTML 属性(移除 style 防 CSS 注入,移除 a[target] 防 tabnabbing)
        "*": ["class", "id"],  # 全局属性(禁止 style → 防 CSS 表达式注入)
        "a": ["href", "title", "rel"],  # 链接属性(禁止 target,防反向 tab 篡改)
        "img": ["src", "alt", "title", "width", "height"],  # 图片属性
    }
    # 协议白名单(与 render_blocks_to_html 保持一致)
    allowed_protocols = {
        "href": ["http", "https", "mailto", "#"],  # 链接协议
        "src": ["http", "https", "data"],  # 图片协议
    }
    return bleach.clean(
        html,
        tags=allowed_tags,
        attributes=allowed_attrs,
        protocols=allowed_protocols,
        strip=True,
    )  # 净化 HTML


def render_content(content: str) -> str:
    """
    智能渲染文章内容:
    - 如果 content 以 [ 开头(JSON 数组),视为块编辑器内容,用 render_blocks_to_html
    - 否则视为 Markdown,用 render_markdown_legacy
    """
    if content and content.strip().startswith("["):
        return render_blocks_to_html(content)  # 块编辑器渲染
    return render_markdown_legacy(content)  # 旧版 Markdown 渲染


# ---------- 文章列表(分页 + 缓存) ----------
@router.get("", response_model=PaginatedPosts)
async def list_posts(
    request: Request,  # 请求对象(用于 IP 提取)
    page: int = Query(1, ge=1, description="页码"),  # 页码,最小 1
    page_size: int = Query(10, ge=1, le=100, description="每页数量"),  # 每页数量,1-100
    category: str | None = Query(None, description="按分类slug筛选"),  # 分类 slug 筛选
    tag: str | None = Query(None, description="按标签slug筛选"),  # 标签 slug 筛选
    keyword: str | None = Query(None, description="关键词搜索"),  # 关键词搜索
    db: AsyncSession = Depends(get_db),  # 从库会话
):
    """
    获取已发布文章列表(分页)
    - 支持按分类/标签/关键词筛选
    - 结果缓存到 Redis(10分钟)
    """
    # 记录请求入口(含筛选条件与客户端IP,便于排查慢查询/异常请求)
    client_ip = get_client_ip(request)  # 提取客户端 IP
    logger.info(
        "list_posts 入口: ip={} page={} page_size={} category={} tag={} keyword={}",  # 记录入口
        client_ip, page, page_size, category, tag, keyword,
    )
    start_ts = time.time()  # 开始计时

    page = max(1, page)  # 确保页码 >= 1
    page_size = max(1, min(100, page_size))  # 确保每页数量在 1-100

    # 构建缓存键
    cache_key = f"posts:list:p{page}:s{page_size}:c{category}:t{tag}:k{keyword}"  # 构造缓存键
    cached = await cache_get(cache_key)  # 尝试获取缓存
    if cached:
        # 缓存命中: 记录命中并直接返回(避免查库)
        logger.info("list_posts 缓存命中: key={} 耗时={:.3f}s", cache_key, time.time() - start_ts)  # 记录命中
        return cached  # 返回缓存数据

    # 构建查询条件(只查已发布)
    conditions = [Post.status == "published"]  # 已发布条件
    if keyword:
        conditions.append(Post.title.contains(keyword))  # 关键词搜索
    if category:
        conditions.append(Post.categories.any(Category.slug == category))  # 分类筛选
    if tag:
        conditions.append(Post.tags.any(Tag.slug == tag))  # 标签筛选

    # 查询总数
    count_stmt = select(func.count(Post.id.distinct())).where(*conditions)  # 构造计数查询
    total = (await db.execute(count_stmt)).scalar() or 0  # 执行并获取总数

    # 查询当前页数据(预加载分类和标签)
    stmt = (
        select(Post)  # 查询文章
        .options(selectinload(Post.categories), selectinload(Post.tags))  # 预加载分类和标签
        .where(*conditions)  # 应用筛选条件
        .order_by(Post.is_pinned.desc(), Post.created_at.desc())  # 置顶优先,按创建时间倒序
        .offset(calc_offset(page, page_size))  # 计算偏移量
        .limit(page_size)  # 限制每页数量
    )
    result = await db.execute(stmt)  # 执行查询
    posts = result.scalars().all()  # 获取文章列表

    # 构建响应
    response = PaginatedPosts(
        items=[PostListItem.model_validate(p) for p in posts],  # 序列化文章列表
        total=total,  # 总数
        page=page,  # 当前页
        page_size=page_size,  # 每页数量
        total_pages=calc_total_pages(total, page_size),  # 计算总页数
    )

    # 写入缓存(10分钟)
    await cache_set(cache_key, response.model_dump(), ttl=600)  # 写入缓存
    logger.info(
        "list_posts 完成: 缓存未命中已回源 total={} 返回{}条 耗时={:.3f}s key={}",  # 记录完成
        total, len(posts), time.time() - start_ts, cache_key,
    )
    return response  # 返回响应


# ---------- 文章详情(缓存 + 浏览量) ----------
@router.get("/{slug}", response_model=PostResponse)
async def get_post(
    slug: str,  # 文章 slug(URL 标识)
    request: Request,  # 请求对象(用于 IP 提取)
    db: AsyncSession = Depends(get_db),  # 从库会话
):
    """
    获取文章详情
    - 缓存 30 分钟
    - 浏览量异步累加到 Redis(每10分钟回写DB)
    """
    client_ip = get_client_ip(request)  # 提取客户端 IP
    logger.info("get_post 入口: ip={} slug={}", client_ip, slug)  # 记录入口
    start_ts = time.time()  # 开始计时

    # 查缓存
    cache_key = f"post:detail:{slug}"  # 构造缓存键
    cached = await cache_get(cache_key)  # 尝试获取缓存
    if cached:
        # 缓存命中: 异步增加浏览量(Redis 计数器)后直接返回
        redis = get_redis()  # 获取 Redis 客户端
        if redis:
            await redis.incr(f"post:views:{cached['id']}")  # 递增浏览量计数器
        logger.info(
            "get_post 缓存命中: slug={} views_key=post:views:{} 耗时={:.3f}s",  # 记录命中
            slug, cached['id'], time.time() - start_ts,
        )
        return cached  # 返回缓存数据

    # 查数据库
    stmt = (
        select(Post)  # 查询文章
        .options(selectinload(Post.categories), selectinload(Post.tags))  # 预加载分类和标签
        .where(Post.slug == slug, Post.status == "published")  # 按 slug 和状态筛选
    )
    result = await db.execute(stmt)  # 执行查询
    post = result.scalar_one_or_none()  # 获取单条文章

    if not post:
        # 文章不存在: 记录 WARNING 便于发现爬虫扫站或坏链
        logger.warning("get_post 文章不存在: slug={} ip={}", slug, client_ip)  # 记录警告
        raise HTTPException(status_code=404, detail="文章不存在")  # 抛出 404

    # 渲染 Markdown 为 HTML(若未预渲染)
    if not post.content_html:
        post.content_html = render_content(post.content)  # 渲染 HTML

    response = PostResponse.model_validate(post)  # 序列化文章
    await cache_set(cache_key, response.model_dump(), ttl=1800)  # 写入缓存(30分钟)

    # 增加浏览量
    redis = get_redis()  # 获取 Redis 客户端
    if redis:
        await redis.incr(f"post:views:{post.id}")  # 递增浏览量计数器

    logger.info(
        "get_post 完成: slug={} id={} 回源写缓存 耗时={:.3f}s",  # 记录完成
        slug, post.id, time.time() - start_ts,
    )
    return response  # 返回文章详情


# ---------- 创建文章(管理员) ----------
@router.post("", response_model=PostResponse, status_code=201)
async def create_post(
    post_in: PostCreate,  # 创建文章数据
    request: Request,  # 请求对象(用于 IP 提取)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入文章
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """创建文章(仅管理员)"""
    client_ip = get_client_ip(request)  # 提取客户端 IP
    logger.info(
        "create_post 入口: operator={}({}) ip={} title={} status={}",  # 记录入口
        current_user.username, current_user.id, client_ip, post_in.title, post_in.status,
    )

    # 自动生成 slug
    slug = post_in.slug or slugify(post_in.title)  # 使用指定 slug 或从标题生成
    if not slug:
        slug = f"post-{int(time.time())}"  # 兜底:使用时间戳

    # 校验 slug 唯一性
    existing = await db.execute(select(Post).where(Post.slug == slug))  # 查询是否已存在
    if existing.scalar_one_or_none():
        # slug 冲突: WARNING 便于发现重复发布或 slug 生成问题
        logger.warning(
            "create_post slug 冲突: slug={} operator={}", slug, current_user.username,  # 记录警告
        )
        raise HTTPException(status_code=409, detail="URL标识已存在")  # 抛出 409

    # 创建文章
    post = Post(
        title=post_in.title,  # 标题
        slug=slug,  # URL 标识
        summary=post_in.summary,  # 摘要
        content=post_in.content,  # 内容
        content_html=render_content(post_in.content),  # 预渲染 HTML
        cover=post_in.cover,  # 封面
        status=post_in.status,  # 状态
        author_id=current_user.id,  # 作者 ID
    )

    # 【性能优化】分类与标签查询可并行执行(两个独立查询)
    tasks = []
    if post_in.category_ids:
        tasks.append(db.execute(select(Category).where(Category.id.in_(post_in.category_ids))))
    if post_in.tag_ids:
        tasks.append(db.execute(select(Tag).where(Tag.id.in_(post_in.tag_ids))))

    if tasks:
        results = await asyncio.gather(*tasks)
        # 按顺序解构(先分类后标签)
        idx = 0
        if post_in.category_ids:
            cats = results[idx].scalars().all()  # 关联分类
            post.categories = list(cats)
            idx += 1
        if post_in.tag_ids:
            tags = results[idx].scalars().all()  # 关联标签
            post.tags = list(tags)

    db.add(post)  # 添加到会话
    await db.commit()  # 提交事务
    await db.refresh(post)  # 刷新对象

    # 失效文章列表缓存
    await cache_delete_pattern("posts:list:*")  # 删除所有文章列表缓存
    logger.info(
        "create_post 成功: id={} slug={} operator={} 已失效缓存 posts:list:*",  # 记录成功
        post.id, slug, current_user.username,
    )

    return post  # 返回创建的文章


# ---------- 更新文章(管理员) ----------
@router.put("/{post_id}", response_model=PostResponse)
async def update_post(
    post_id: int,  # 文章 ID
    post_in: PostUpdate,  # 更新数据
    request: Request,  # 请求对象(用于 IP 提取)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入更新
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """更新文章(仅管理员)"""
    client_ip = get_client_ip(request)  # 提取客户端 IP
    # 记录将被更新的字段(排除关联ID,只看实际变更的字段名)
    update_fields = post_in.model_dump(exclude_unset=True, exclude={"category_ids", "tag_ids"}).keys()  # 获取变更字段
    logger.info(
        "update_post 入口: id={} operator={}({}) ip={} fields={}",  # 记录入口
        post_id, current_user.username, current_user.id, client_ip, list(update_fields),
    )

    stmt = (
        select(Post)  # 查询文章
        .options(selectinload(Post.categories), selectinload(Post.tags))  # 预加载分类和标签
        .where(Post.id == post_id)  # 按 ID 筛选
    )
    result = await db.execute(stmt)  # 执行查询
    post = result.scalar_one_or_none()  # 获取文章
    if not post:
        logger.warning("update_post 文章不存在: id={} operator={}", post_id, current_user.username)  # 记录警告
        raise HTTPException(status_code=404, detail="文章不存在")  # 抛出 404

    # 更新字段(只更新非 None 的字段)
    update_data = post_in.model_dump(exclude_unset=True, exclude={"category_ids", "tag_ids"})  # 获取更新数据
    for key, value in update_data.items():
        setattr(post, key, value)  # 动态设置属性

    # 重新渲染 HTML
    if post_in.content:
        post.content_html = render_content(post_in.content)  # 重新渲染 HTML

    # 【性能优化】分类与标签更新可并行执行
    update_tasks = []
    if post_in.category_ids is not None:
        update_tasks.append(db.execute(select(Category).where(Category.id.in_(post_in.category_ids))))
    if post_in.tag_ids is not None:
        update_tasks.append(db.execute(select(Tag).where(Tag.id.in_(post_in.tag_ids))))

    if update_tasks:
        results = await asyncio.gather(*update_tasks)
        idx = 0
        if post_in.category_ids is not None:
            post.categories = list(results[idx].scalars().all())
            idx += 1
        if post_in.tag_ids is not None:
            post.tags = list(results[idx].scalars().all())

    await db.commit()  # 提交事务
    await db.refresh(post)  # 刷新对象

    # 失效缓存
    await cache_delete(f"post:detail:{post.slug}")  # 删除详情缓存
    await cache_delete_pattern("posts:list:*")  # 删除列表缓存
    logger.info(
        "update_post 成功: id={} slug={} operator={} 已失效缓存 post:detail:{} + posts:list:*",  # 记录成功
        post_id, post.slug, current_user.username, post.slug,
    )

    return post  # 返回更新后的文章


# ---------- 删除文章(管理员) ----------
@router.delete("/{post_id}", status_code=204)
async def delete_post(
    post_id: int,  # 文章 ID
    request: Request,  # 请求对象(用于 IP 提取)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入删除
    current_user: User = Depends(get_current_admin),  # 管理员权限
):
    """删除文章(仅管理员)"""
    client_ip = get_client_ip(request)  # 提取客户端 IP
    logger.info(
        "delete_post 入口: id={} operator={}({}) ip={}",  # 记录入口
        post_id, current_user.username, current_user.id, client_ip,
    )

    post = await db.get(Post, post_id)  # 按 ID 查询文章
    if not post:
        logger.warning("delete_post 文章不存在: id={} operator={}", post_id, current_user.username)  # 记录警告
        raise HTTPException(status_code=404, detail="文章不存在")  # 抛出 404

    slug = post.slug  # 保存 slug 用于缓存清理
    await db.delete(post)  # 删除文章
    await db.commit()  # 提交事务

    # 失效缓存
    await cache_delete(f"post:detail:{slug}")  # 删除详情缓存
    await cache_delete_pattern("posts:list:*")  # 删除列表缓存
    logger.info(
        "delete_post 成功: id={} slug={} operator={} 已失效缓存",  # 记录成功
        post_id, slug, current_user.username,
    )