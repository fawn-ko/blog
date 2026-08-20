"""
分类路由 — Anime Blog
分类的 CRUD 操作
"""
from slugify import slugify  # URL slug 生成
from fastapi import APIRouter, Depends, HTTPException  # 路由、依赖、异常
from sqlalchemy import select, func  # SQL 查询、函数
from sqlalchemy.ext.asyncio import AsyncSession  # 异步数据库会话

from app.database import get_db, get_master_db  # 获取从库/主库会话
from app.models.category import Category, post_categories  # 分类数据模型
from app.models.post import Post  # 文章数据模型
from app.api.deps import get_current_admin  # 管理员依赖
from app.schemas.post import CategoryBrief  # 分类 Schema

router = APIRouter(prefix="/categories", tags=["分类"])


# ---------- 分类列表 ----------
@router.get("", response_model=list[CategoryBrief])
async def list_categories(db: AsyncSession = Depends(get_db)):
    """获取所有分类"""
    result = await db.execute(select(Category).order_by(Category.name))  # 按名称排序查询
    return result.scalars().all()  # 返回分类列表


# ---------- 创建分类(管理员) ----------
@router.post("", response_model=CategoryBrief, status_code=201)
async def create_category(
    name: str,  # 分类名称(查询参数)
    description: str | None = None,  # 分类描述(查询参数)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入分类
    _=Depends(get_current_admin),  # 管理员权限(占位变量,不使用)
):
    """创建分类(仅管理员)"""
    slug = slugify(name)  # 生成 URL slug
    # 校验唯一性(同时检查 name 和 slug)
    existing = await db.execute(
        select(Category).where(
            (Category.slug == slug) | (Category.name == name)
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="分类名称或标识已存在")  # 抛出 409

    category = Category(name=name, slug=slug, description=description)  # 创建分类对象
    db.add(category)  # 添加到会话
    await db.commit()  # 提交事务
    await db.refresh(category)  # 刷新对象
    return category  # 返回创建的分类


# ---------- 删除分类(管理员) ----------
@router.delete("/{category_id}", status_code=204)
async def delete_category(
    category_id: int,  # 分类 ID(路径参数)
    db: AsyncSession = Depends(get_master_db),  # 主库:需写入删除
    _=Depends(get_current_admin),  # 管理员权限(占位变量,不使用)
):
    """删除分类(仅管理员)"""
    category = await db.get(Category, category_id)  # 按 ID 查询分类
    if not category:
        raise HTTPException(status_code=404, detail="分类不存在")  # 抛出 404
    await db.delete(category)  # 删除分类
    await db.commit()  # 提交事务