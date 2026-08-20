"""
插件模型 — Anime Blog
存储可插拔组件包的元数据、配置、启用状态
插件物理文件位于 /plugins/<name>/,数据库仅保存注册信息和用户配置
"""
from datetime import datetime  # 日期时间类型

from sqlalchemy import String, Text, DateTime, Boolean, Integer, ForeignKey, func  # SQLAlchemy 列类型及外键
from sqlalchemy.orm import Mapped, mapped_column  # ORM 映射(此模型无关联关系)

from app.database import Base  # 数据库基类


class Plugin(Base):
    """已安装插件表(KV 元数据 + 用户配置)"""

    __tablename__ = "plugins"  # 数据库表名

    # ---------- 主键 ----------
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)  # 主键,自增ID

    # ---------- 标识与元信息 ----------
    # 插件唯一标识(slug 风格,如 "weather-widget"),与 /plugins/<name>/ 目录名一致
    name: Mapped[str] = mapped_column(  # 插件唯一标识
        String(100), unique=True, index=True,  # 唯一,加索引
        comment="插件唯一标识(对应目录名)",  # 说明
    )
    display_name: Mapped[str] = mapped_column(String(200), comment="显示名称")  # 前端显示的友好名称
    # 语义化版本号(1.0.0),用于升级检测与兼容性校验
    version: Mapped[str] = mapped_column(String(50), default="0.1.0", comment="语义化版本号")  # 默认初始版本
    description: Mapped[str] = mapped_column(Text, nullable=True, comment="插件描述")  # 插件功能描述
    author: Mapped[str] = mapped_column(String(200), nullable=True, comment="作者")  # 插件作者信息
    homepage: Mapped[str] = mapped_column(  # 插件主页
        String(500), nullable=True, comment="插件主页/仓库地址"  # 可空
    )

    # ---------- 加载信息 ----------
    # 前端入口(相对于插件根目录,如 "frontend/index.tsx")
    entry_point: Mapped[str] = mapped_column(  # 前端入口文件
        String(500), default="frontend/index.tsx", comment="前端入口文件路径"  # 默认路径
    )
    # 后端入口(可选,相对路径,如 "backend/hooks.py"),留空表示纯前端插件
    backend_entry: Mapped[str] = mapped_column(  # 后端入口文件
        String(500), nullable=True, comment="后端入口文件(可选)"  # 纯前端插件可空
    )

    # ---------- 插槽声明 ----------
    # 插件可挂载的插槽列表(JSON 数组字符串),如 ["dashboard","sidebar","post_footer"]
    widget_slots: Mapped[str] = mapped_column(  # 可挂载插槽
        Text, default="[]", comment="可挂载插槽 JSON 数组",  # JSON 数组存储
    )
    # 插件所需权限(JSON 数组字符串),如 ["read_posts","write_posts"]
    permissions: Mapped[str] = mapped_column(  # 所需权限
        Text, default="[]", comment="所需权限 JSON 数组",  # JSON 数组存储
    )

    # ---------- 配置 ----------
    # 配置 schema(JSON 字符串),描述用户可调参数的表单结构
    config_schema: Mapped[str] = mapped_column(  # 配置表单结构
        Text, default="{}", comment="配置表单 schema JSON",  # JSON 对象存储
    )
    # 默认配置(JSON 字符串),首次安装时初始化
    default_config: Mapped[str] = mapped_column(  # 默认配置
        Text, default="{}", comment="默认配置 JSON",  # JSON 对象存储
    )
    # 用户当前配置(JSON 字符串),实际生效值
    user_config: Mapped[str] = mapped_column(  # 用户自定义配置
        Text, default="{}", comment="用户配置 JSON",  # JSON 对象存储
    )

    # ---------- 状态 ----------
    enabled: Mapped[bool] = mapped_column(  # 是否启用
        Boolean, default=False, index=True, comment="是否启用"  # 默认关闭,加索引
    )
    # 安装来源: local(本地目录)/upload(上传压缩包)/market(插件市场,预留)
    install_source: Mapped[str] = mapped_column(  # 安装来源
        String(20), default="local", comment="安装来源"  # 默认本地安装
    )

    # ---------- 时间戳 ----------
    installed_at: Mapped[datetime] = mapped_column(  # 安装时间
        DateTime, server_default=func.now(), comment="安装时间"  # 数据库服务器默认当前时间
    )
    updated_at: Mapped[datetime] = mapped_column(  # 更新时间
        DateTime, server_default=func.now(), onupdate=func.now(), comment="更新时间"  # 自动更新
    )
    # 安装人ID(管理员)
    installed_by: Mapped[int] = mapped_column(  # 安装人外键
        ForeignKey("users.id", ondelete="SET NULL"),  # 置空删除
        nullable=True, comment="安装人ID",  # 说明
    )

    def __repr__(self):  # 调试友好的字符串表示
        return f"<Plugin {self.name}@{self.version} enabled={self.enabled}>"