"""
管理员初始化脚本 — Anime Blog
首次部署时创建管理员账号
运行: python -m app.services.init_admin
"""
import asyncio  # 异步 IO

from sqlalchemy import select  # SQL 查询构造

from app.database import MasterSessionLocal  # 主库会话
from app.core.security import hash_password  # 密码哈希
from app.models.user import User  # 用户数据模型
from app.config import settings  # 应用配置
from loguru import logger  # 结构化日志


async def init_admin():
    """创建默认管理员账号(若不存在)"""
    async with MasterSessionLocal() as session:  # 使用主库会话
        # 检查管理员是否已存在
        result = await session.execute(
            select(User).where(User.username == settings.ADMIN_USERNAME)  # 按用户名查询
        )
        if result.scalar_one_or_none():
            logger.warning("管理员账号已存在,跳过初始化")  # 记录警告
            return

        # 创建管理员
        admin = User(
            username=settings.ADMIN_USERNAME,  # 用户名
            email=settings.ADMIN_EMAIL,  # 邮箱
            hashed_password=hash_password(settings.ADMIN_PASSWORD),  # 哈希密码
            nickname="管理员",  # 昵称
            role="admin",  # 角色:管理员
            is_active=True,  # 启用状态
        )
        session.add(admin)  # 添加到会话
        await session.commit()  # 提交事务
        logger.info(
            "✅ 管理员创建成功: {} / {}",
            settings.ADMIN_USERNAME,
            settings.ADMIN_EMAIL,
        )


if __name__ == "__main__":
    asyncio.run(init_admin())  # 运行异步初始化函数