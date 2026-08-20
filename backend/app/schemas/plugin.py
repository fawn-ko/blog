"""
插件相关数据模型 — 请求与响应结构
供 /api/admin/plugins/* 与 /api/plugins/* 路由使用
"""
import json  # JSON 解析
from datetime import datetime  # 日期时间类型
from typing import Optional, Any  # 可选类型与任意类型

from pydantic import BaseModel, ConfigDict, Field, field_validator  # Pydantic 基础模型、配置、字段、验证器


# ---------- 通用 JSON 字符串 → list/dict 解析器 ----------
def _parse_json_or_default(value: Any, default: Any) -> Any:
    """将 DB 中的 JSON 字符串字段解析为 list/dict,解析失败用默认值兜底"""
    if value is None:  # 空值返回默认值
        return default
    if isinstance(value, (list, dict)):  # 已是目标类型直接返回
        return value
    if isinstance(value, str):  # 尝试解析JSON字符串
        try:
            return json.loads(value)  # 解析成功返回结果
        except (json.JSONDecodeError, ValueError):  # 解析失败用默认值兜底
            return default
    return default  # 其他类型返回默认值


# ---------- 插件响应 ----------
class PluginResponse(BaseModel):
    """插件信息响应(管理后台列表/详情用)"""
    model_config = ConfigDict(from_attributes=True)  # 允许从ORM模型构造

    id: int  # 插件ID
    name: str  # 插件唯一标识
    display_name: str  # 显示名称
    version: str  # 语义化版本号
    description: Optional[str] = None  # 插件描述,可空
    author: Optional[str] = None  # 作者,可空
    homepage: Optional[str] = None  # 插件主页,可空
    entry_point: str  # 前端入口文件路径
    backend_entry: Optional[str] = None  # 后端入口文件,可空
    # 插槽列表(parse 后的数组,前端无需再 JSON.parse)
    widget_slots: list[str] = []  # 可挂载插槽列表,默认空
    permissions: list[str] = []  # 所需权限列表,默认空
    config_schema: dict[str, Any] = {}  # 配置表单schema,默认空对象
    default_config: dict[str, Any] = {}  # 默认配置,默认空对象
    user_config: dict[str, Any] = {}  # 用户配置,默认空对象
    enabled: bool  # 是否启用
    install_source: str  # 安装来源
    installed_at: datetime  # 安装时间
    updated_at: datetime  # 更新时间
    installed_by: Optional[int] = None  # 安装人ID,可空

    # ---------- 字段验证器: 把 DB 中的 JSON 字符串解析为对应类型 ----------
    @field_validator("widget_slots", "permissions", mode="before")  # 前置验证模式
    @classmethod
    def _parse_list_field(cls, v):  # 解析列表字段
        return _parse_json_or_default(v, [])  # 失败返回空列表

    @field_validator("config_schema", "default_config", "user_config", mode="before")  # 前置验证模式
    @classmethod
    def _parse_dict_field(cls, v):  # 解析字典字段
        return _parse_json_or_default(v, {})  # 失败返回空对象


# ---------- 前端公开响应(精简,只暴露渲染所需字段) ----------
class PluginWidgetResponse(BaseModel):
    """前端动态加载 widget 用的精简响应"""
    name: str  # 插件唯一标识
    display_name: str  # 显示名称
    version: str  # 语义化版本号
    entry_point: str  # 前端入口文件路径
    # 插件所在插槽(前端按插槽分组渲染)
    slot: str  # 所在插槽名
    # 用户配置(已合并默认值)
    config: dict[str, Any] = {}  # 合并后的用户配置,默认空


# ---------- 请求 ----------
class PluginInstallRequest(BaseModel):
    """安装本地已发现的插件(按 name 注册)"""
    name: str = Field(..., description="插件目录名(对应 /plugins/<name>/)")  # 插件目录名,必填


class PluginUpdateRequest(BaseModel):
    """更新插件元信息(启用/禁用)"""
    enabled: Optional[bool] = Field(None, description="是否启用")  # 是否启用,可选


class PluginConfigUpdate(BaseModel):
    """更新插件用户配置"""
    config: dict[str, Any] = Field(..., description="用户配置 JSON")  # 用户配置,必填


# ---------- 插件清单(磁盘 manifest.json 解析后的结构) ----------
class PluginManifest(BaseModel):
    """磁盘插件清单文件结构(/plugins/<name>/manifest.json)"""
    name: str  # 插件唯一标识
    display_name: str  # 显示名称
    version: str = "0.1.0"  # 语义化版本号,默认0.1.0
    description: Optional[str] = None  # 插件描述,可空
    author: Optional[str] = None  # 作者,可空
    homepage: Optional[str] = None  # 插件主页,可空
    entry_point: str = "frontend/index.tsx"  # 前端入口,默认路径
    backend_entry: Optional[str] = None  # 后端入口,可空
    widget_slots: list[str] = []  # 可挂载插槽列表,默认空
    permissions: list[str] = []  # 所需权限列表,默认空
    config_schema: dict[str, Any] = {}  # 配置表单schema,默认空对象
    default_config: dict[str, Any] = {}  # 默认配置,默认空对象


# ---------- 发现结果 ----------
class DiscoveredPlugin(BaseModel):
    """磁盘扫描发现的插件(尚未注册到 DB)"""
    name: str  # 插件唯一标识
    display_name: str  # 显示名称
    version: str  # 语义化版本号
    description: Optional[str] = None  # 插件描述,可空
    author: Optional[str] = None  # 作者,可空
    # 是否已注册到数据库
    registered: bool  # 是否已注册到数据库
    # 是否已在 DB 中启用
    enabled: bool = False  # 是否已启用,默认False