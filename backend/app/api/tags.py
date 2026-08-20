"""
标签路由 — Anime Blog
标签的查询与创建
"""
from slugify import slugify  # URL slug 生成
from fastapi import APIRouter, Depends, HTTPException  # 路由、依赖、异常
from sqlalchemy import select  # SQL 查询构造
from sqlalchemy.ext.asyncio import AsyncSession  # 异步数据库会话

from app.database import get_db, get_master_db  # 获取从库/主库会话
from app.models.tag import Tag  # 标签数据模型
from app.api.deps import get_current_admin  # 管理员依赖
from app.schemas.post import TagBrief  # 标签 Schema

router = APIRouter(prefix="/tags", tags=["标签"])


# ---------- 标签列表 ----------
@router.get("", response_model=list[TagBrief])
async def list_tags(db: AsyncSession = Depends(get_db)):
    """获取所有标签"""
    result = await db.execute(select(Tag).order_by(Tag.name))  # 按名称排序查询
    return result.scalars().all()  # 返回标签列表


# ---------- 创建标签(管理员) ----------
@router.post("", response_model=TagBrief, status_code=201)
async def create_tag(
    name: str,  # 标签名称(查询参数)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入标签
    _=Depends(get_current_admin),  # 管理员权限(占位变量,不使用)
):
    """创建标签(仅管理员)"""
    slug = slugify(name)  # 生成 URL slug
    existing = await db.execute(select(Tag).where(Tag.slug == slug))  # 查询是否已存在
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="标签已存在")  # 抛出 409

    tag = Tag(name=name, slug=slug)  # 创建标签对象
    db.add(tag)  # 添加到会话
    await db.commit()  # 提交事务
    await db.refresh(tag)  # 刷新对象
    return tag  # 返回创建的标签


# ---------- 删除标签(管理员) ----------
@router.delete("/{tag_id}", status_code=204)
async def delete_tag(
    tag_id: int,  # 标签 ID(路径参数)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入删除
    _=Depends(get_current_admin),  # 管理员权限(占位变量,不使用)
):
    """删除标签(仅管理员)"""
    tag = await db.get(Tag, tag_id)  # 按 ID 查询标签
    if not tag:
        raise HTTPException(status_code=404, detail="标签不存在")  # 抛出 404
    await db.delete(tag)  # 删除标签
    await db.commit()  # 提交事务