"""
评论数据模型 — 请求与响应结构
"""
from datetime import datetime  # 日期时间类型
from typing import Optional, List  # 可选类型与列表类型

from pydantic import BaseModel, Field, ConfigDict  # Pydantic 基础模型、字段、配置


class CommentCreate(BaseModel):
    """发表评论请求"""
    content: str = Field(..., min_length=1, max_length=2000, description="评论内容")  # 评论内容,1-2000字,必填
    parent_id: Optional[int] = Field(None, description="父评论ID(回复时传入)")  # 父评论ID,可选


class CommentResponse(BaseModel):
    """评论响应(含回复树)"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造

    id: int  # 评论ID
    post_id: int  # 文章ID
    user_id: int  # 评论者ID
    content: str  # 评论内容
    status: str  # 状态: pending/approved/spam
    created_at: datetime  # 评论时间
    parent_id: Optional[int] = None  # 父评论ID,顶级评论为空
    replies: List["CommentResponse"] = []  # 子回复列表,默认为空


# 允许自引用前向引用
CommentResponse.model_rebuild()  # 重新构建模型以支持自引用类型