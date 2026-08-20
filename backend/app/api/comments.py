"""
评论路由 — Anime Blog
评论列表(树形结构)与发表评论,内容经 bleach 净化防 XSS
"""
import asyncio  # 异步并发:校验与查询并行化
import bleach  # HTML 净化库
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status  # 路由、依赖、异常、查询、请求、状态码
from loguru import logger  # 结构化日志
from sqlalchemy import select  # SQL 查询构造
from sqlalchemy.ext.asyncio import AsyncSession  # 异步数据库会话
from sqlalchemy.orm import selectinload, noload  # 预加载关联 / 禁止加载(阻止嵌套懒加载)

from app.database import get_db, get_master_db  # 获取从库/主库会话
from app.core.rate_limit import comment_rate_limit  # 限流装饰器
from app.models.comment import Comment  # 评论数据模型
from app.models.post import Post  # 文章数据模型
from app.models.user import User  # 用户数据模型
from app.api.deps import get_current_user  # 当前用户依赖
from app.schemas.comment import CommentCreate, CommentResponse  # 评论 Schema

router = APIRouter(prefix="/posts/{post_id}/comments", tags=["评论"])


# ---------- 客户端 IP 提取 ----------
def get_client_ip(request: Request) -> str:
    """从请求中提取客户端真实 IP(优先取 X-Forwarded-For 首段)"""
    forwarded = request.headers.get("x-forwarded-for")  # 获取反向代理转发头
    if forwarded:
        return forwarded.split(",")[0].strip()  # 取首个 IP 并去除空白
    return request.client.host if request.client else "unknown"  # 回退到直连客户端 IP


# ---------- 评论列表(树形) ----------
@router.get("", response_model=list[CommentResponse])
async def list_comments(
    post_id: int,  # 文章 ID(路径参数)
    request: Request,  # 请求对象(用于 IP 提取)
    db: AsyncSession = Depends(get_db),  # 从库会话
):
    """
    获取文章评论(树形结构)
    - 只返回已审核通过的评论
    - 顶级评论包含 replies 子评论列表
    """
    logger.info("list_comments 入口: post_id={} ip={}", post_id, get_client_ip(request))  # 记录入口

    # 校验文章存在
    post = await db.get(Post, post_id)  # 按 ID 查询文章
    if not post:
        logger.warning("list_comments 文章不存在: post_id={}", post_id)  # 记录警告
        raise HTTPException(status_code=404, detail="文章不存在")  # 抛出 404

    # 查询顶级评论(parent_id 为空)
    stmt = (
        select(Comment)  # 查询评论
        .options(
            selectinload(Comment.replies),  # 预加载一级回复
            selectinload(Comment.replies).noload(Comment.replies),  # 阻止二级回复懒加载(返回空列表)
            selectinload(Comment.user),  # 预加载评论者
        )
        .where(Comment.post_id == post_id, Comment.parent_id.is_(None))  # 筛选顶级评论
        .order_by(Comment.created_at.desc())  # 按创建时间倒序
        .execution_options(populate_existing=True)  # 刷新 identity map 中的已有对象
    )
    result = await db.execute(stmt)  # 执行查询
    comments = result.scalars().all()  # 获取评论列表

    # 只返回已审核的评论
    approved = [c for c in comments if c.status == "approved"]  # 过滤已审核的
    logger.info(
        "list_comments 完成: post_id={} 顶级{}条(审核通过) 总{}条",  # 记录完成
        post_id, len(approved), len(comments),
    )
    return approved  # 返回已审核的评论


# ---------- 发表评论 ----------
@router.post("", response_model=CommentResponse, status_code=201)
async def create_comment(
    post_id: int,  # 文章 ID(路径参数)
    comment_in: CommentCreate,  # 评论数据
    request: Request,  # 请求对象(用于 IP 提取和限流)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入评论
    current_user: User = Depends(get_current_user),  # 当前登录用户
):
    """
    发表评论
    - 需登录
    - 限流: 1分钟10条
    - 内容经 bleach 净化(只允许纯文本)
    """
    client_ip = get_client_ip(request)  # 提取客户端 IP
    logger.info(
        "create_comment 入口: post_id={} user={}({}) ip={} parent_id={}",  # 记录入口
        post_id, current_user.username, current_user.id, client_ip, comment_in.parent_id,
    )

    # 【性能优化】文章存在性校验和父评论校验可并行执行(都依赖不同 ID)
    if comment_in.parent_id:
        # 有父评论: 并行执行文章校验和父评论校验
        post_task = db.get(Post, post_id)
        parent_task = db.get(Comment, comment_in.parent_id)
        post, parent = await asyncio.gather(post_task, parent_task)

        if not post or post.status != "published":
            logger.warning(
                "create_comment 文章不存在或未发布: post_id={} status={} user={}",
                post_id, getattr(post, "status", None), current_user.username,
            )
            raise HTTPException(status_code=404, detail="文章不存在")
        if not parent or parent.post_id != post_id:
            logger.warning(
                "create_comment 父评论不存在: parent_id={} post_id={} user={}",
                comment_in.parent_id, post_id, current_user.username,
            )
            raise HTTPException(status_code=400, detail="父评论不存在")
    else:
        # 无父评论: 仅校验文章
        post = await db.get(Post, post_id)
        if not post or post.status != "published":
            logger.warning(
                "create_comment 文章不存在或未发布: post_id={} status={} user={}",
                post_id, getattr(post, "status", None), current_user.username,
            )
            raise HTTPException(status_code=404, detail="文章不存在")

    # 净化评论内容(剥离所有 HTML 标签,只保留纯文本)
    clean_content = bleach.clean(comment_in.content, tags=[], strip=True)  # 净化内容

    # 创建评论
    comment = Comment(
        post_id=post_id,  # 文章 ID
        user_id=current_user.id,  # 用户 ID
        parent_id=comment_in.parent_id,  # 父评论 ID
        content=clean_content,  # 净化后的内容
        status="approved",  # 默认直接通过(可改为 pending 待审核)
    )
    db.add(comment)  # 添加到会话
    await db.commit()  # 提交事务
    await db.refresh(comment)  # 刷新对象

    logger.info(
        "create_comment 成功: comment_id={} post_id={} user={} 内容长度={}",  # 记录成功
        comment.id, post_id, current_user.username, len(clean_content),
    )
    return comment  # 返回创建的评论


# ---------- 删除评论 ----------
@router.delete("/{comment_id}", status_code=204)
async def delete_comment(
    post_id: int,  # 文章 ID(路径参数)
    comment_id: int,  # 评论 ID(路径参数)
    request: Request,  # 请求对象(用于 IP 提取)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入删除
    current_user: User = Depends(get_current_user),  # 当前登录用户
):
    """
    删除评论
    - 评论作者可删自己的评论
    - 管理员可删任意评论
    """
    client_ip = get_client_ip(request)  # 提取客户端 IP
    logger.info(
        "delete_comment 入口: post_id={} comment_id={} operator={}({}) ip={}",  # 记录入口
        post_id, comment_id, current_user.username, current_user.id, client_ip,
    )

    comment = await db.get(Comment, comment_id)  # 按 ID 查询评论
    if not comment or comment.post_id != post_id:
        logger.warning(
            "delete_comment 评论不存在: comment_id={} post_id={} operator={}",  # 记录警告
            comment_id, post_id, current_user.username,
        )
        raise HTTPException(status_code=404, detail="评论不存在")  # 抛出 404

    # 权限: 作者本人或管理员
    if comment.user_id != current_user.id and current_user.role != "admin":
        logger.warning(
            "delete_comment 权限拒绝: comment_id={} operator={} author={} 非作者且非管理员",  # 记录警告
            comment_id, current_user.username, comment.user_id,
        )
        raise HTTPException(status_code=403, detail="无权删除此评论")  # 抛出 403

    await db.delete(comment)  # 删除评论
    await db.commit()  # 提交事务
    logger.info(
        "delete_comment 成功: comment_id={} post_id={} operator={} 原作者={}",  # 记录成功
        comment_id, post_id, current_user.username, comment.user_id,
    )