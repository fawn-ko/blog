"""
文章数据模型 — 请求与响应结构
"""
from datetime import datetime  # 日期时间类型
from typing import Optional, List  # 可选类型与列表类型

from pydantic import BaseModel, Field, ConfigDict  # Pydantic 基础模型、字段、配置


class CategoryBrief(BaseModel):
    """分类简要信息"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造
    id: int  # 分类ID
    name: str  # 分类名称
    slug: str  # URL标识


class TagBrief(BaseModel):
    """标签简要信息"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造
    id: int  # 标签ID
    name: str  # 标签名称
    slug: str  # URL标识


class PostBase(BaseModel):
    """文章基础字段"""
    title: str = Field(..., min_length=1, max_length=200, description="标题")  # 标题,1-200字,必填
    summary: Optional[str] = Field(None, max_length=500, description="摘要")  # 摘要,最多500字,可选
    content: str = Field(..., description="Markdown 正文")  # Markdown正文,必填
    cover: Optional[str] = Field(None, max_length=500, description="封面图URL")  # 封面URL,最多500字,可选
    status: str = Field("draft", pattern="^(draft|published)$", description="状态")  # 状态,正则限制为draft/published


class PostCreate(PostBase):
    """创建文章请求"""
    slug: Optional[str] = Field(None, max_length=200, description="URL标识(留空自动生成)")  # URL标识,最多200字,可选
    category_ids: List[int] = Field(default=[], description="分类ID列表")  # 分类ID列表,默认为空
    tag_ids: List[int] = Field(default=[], description="标签ID列表")  # 标签ID列表,默认为空


class PostUpdate(PostBase):
    """更新文章请求(所有字段可选)"""
    title: Optional[str] = Field(None, min_length=1, max_length=200)  # 标题,可选,1-200字
    content: Optional[str] = None  # Markdown正文,可选
    status: Optional[str] = Field(None, pattern="^(draft|published)$")  # 状态,可选,正则限制
    is_pinned: Optional[bool] = None  # 是否置顶,可选
    category_ids: Optional[List[int]] = None  # 分类ID列表,可选
    tag_ids: Optional[List[int]] = None  # 标签ID列表,可选


class PostResponse(BaseModel):
    """文章详情响应"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造

    id: int  # 文章ID
    title: str  # 标题
    slug: str  # URL标识
    summary: Optional[str] = None  # 摘要,可空
    content: str  # Markdown正文
    content_html: Optional[str] = None  # 渲染后的HTML,可空
    cover: Optional[str] = None  # 封面图URL,可空
    status: str  # 状态
    is_pinned: bool  # 是否置顶
    views: int  # 浏览量
    likes: int  # 点赞数
    author_id: int  # 作者ID
    created_at: datetime  # 创建时间
    updated_at: datetime  # 更新时间
    categories: List[CategoryBrief] = []  # 分类列表,默认为空
    tags: List[TagBrief] = []  # 标签列表,默认为空


class PostListItem(BaseModel):
    """文章列表项(精简字段,不含正文)"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造

    id: int  # 文章ID
    title: str  # 标题
    slug: str  # URL标识
    summary: Optional[str] = None  # 摘要,可空
    cover: Optional[str] = None  # 封面图URL,可空
    views: int  # 浏览量
    likes: int  # 点赞数
    author_id: int  # 作者ID
    created_at: datetime  # 创建时间
    categories: List[CategoryBrief] = []  # 分类列表,默认为空
    tags: List[TagBrief] = []  # 标签列表,默认为空


class PaginatedPosts(BaseModel):
    """分页文章列表"""
    items: List[PostListItem]  # 文章列表
    total: int            # 总数
    page: int             # 当前页
    page_size: int        # 每页数量
    total_pages: int      # 总页数