"""
用户数据模型 — 请求与响应结构
"""
from datetime import datetime  # 日期时间类型
from typing import Optional  # 可选类型

from pydantic import BaseModel, EmailStr, Field, ConfigDict  # Pydantic 基础模型、邮箱类型、字段、配置


class UserBase(BaseModel):
    """用户基础信息(共享字段)"""
    username: str = Field(..., min_length=3, max_length=50, description="用户名")  # 用户名,3-50位,必填
    email: EmailStr = Field(..., description="邮箱")  # 邮箱,必须为合法邮箱格式


class UserCreate(UserBase):
    """注册请求"""
    password: str = Field(..., min_length=8, max_length=128, description="密码")  # 密码,8-128位,必填


class UserLogin(BaseModel):
    """登录请求"""
    username: str = Field(..., description="用户名或邮箱")  # 登录凭证,必填
    password: str = Field(..., description="密码")  # 登录密码,必填


class UserUpdate(BaseModel):
    """更新用户资料"""
    nickname: Optional[str] = Field(None, max_length=50)  # 昵称,最多50字,可选
    avatar: Optional[str] = Field(None, max_length=500)  # 头像URL,最多500字,可选
    bio: Optional[str] = Field(None, max_length=500)  # 个人简介,最多500字,可选


class UserResponse(BaseModel):
    """用户信息响应(不含密码)"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造

    id: int  # 用户ID
    username: str  # 用户名
    email: str  # 邮箱
    nickname: Optional[str] = None  # 昵称,可空
    avatar: Optional[str] = None  # 头像URL,可空
    bio: Optional[str] = None  # 个人简介,可空
    role: str  # 角色: admin/user
    is_active: bool  # 是否激活
    created_at: datetime  # 注册时间
    last_login: Optional[datetime] = None  # 最后登录时间,可空
    last_login_ip: Optional[str] = None  # 最后登录IP,可空