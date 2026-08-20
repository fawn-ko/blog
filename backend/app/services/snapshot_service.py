"""
快照服务 — Anime Blog
提供系统快照的创建、管理、回滚功能
支持自动保留最新 N 个快照,过期自动删除
"""
import os
import json
import re
import shutil
import hashlib
import tempfile
from datetime import datetime, timedelta
from typing import Optional, List

from loguru import logger
from sqlalchemy import select, delete, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.snapshot import Snapshot


def _validate_file_in_snapshot_dir(file_path: str) -> bool:
    """校验文件路径是否在允许的快照目录内(路径遍历防护)"""
    snapshot_dir = os.path.abspath(_get_snapshot_dir())
    abs_path = os.path.abspath(file_path)
    return abs_path.startswith(snapshot_dir + os.sep) or abs_path == snapshot_dir


def _get_max_snapshots() -> int:
    """获取最大快照数量,默认3"""
    return getattr(settings, 'MAX_SNAPSHOTS', 3)


def _get_snapshot_retention_days() -> int:
    """获取快照保留天数,默认7天"""
    return getattr(settings, 'SNAPSHOT_RETENTION_DAYS', 7)


def _calc_expires_at() -> datetime:
    """计算过期时间"""
    return datetime.utcnow() + timedelta(days=_get_snapshot_retention_days())


async def create_snapshot(
    db: AsyncSession,
    name: str,
    snapshot_type: str = "manual",
    description: Optional[str] = None,
    created_by: Optional[str] = None,
    metadata: Optional[dict] = None,
) -> Snapshot:
    """
    创建系统快照
    实际上是复制当前数据库文件作为快照
    """
    # 确定快照保存目录
    snapshot_dir = _get_snapshot_dir()
    os.makedirs(snapshot_dir, exist_ok=True)

    # 生成快照文件名
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    snapshot_file = f"snapshot_{timestamp}.db"
    file_path = os.path.join(snapshot_dir, snapshot_file)

    # 复制数据库文件
    db_source_path = _get_db_path()
    file_size = 0
    checksum = ""

    try:
        if os.path.exists(db_source_path):
            shutil.copy2(db_source_path, file_path)
            file_size = os.path.getsize(file_path)
            checksum = _calc_checksum(file_path)
        else:
            # 如果数据库文件不存在(可能是内存数据库),创建一个空快照标记
            with open(file_path, 'w') as f:
                f.write("MEMORY_DB_SNAPSHOT_PLACEHOLDER")
            file_size = len("MEMORY_DB_SNAPSHOT_PLACEHOLDER")
            checksum = hashlib.sha256(b"MEMORY_DB_SNAPSHOT_PLACEHOLDER").hexdigest()

        snapshot = Snapshot(
            name=name,
            description=description,
            snapshot_type=snapshot_type,
            file_path=file_path,
            file_size=file_size,
            checksum=checksum,
            status="completed",
            is_auto=(snapshot_type != "manual"),
            created_by=created_by,
            expires_at=_calc_expires_at(),
            metadata_json=json.dumps(metadata or {}, ensure_ascii=False),
        )
        db.add(snapshot)
        await db.commit()
        await db.refresh(snapshot)

        # 清理超过限制的旧快照
        await _cleanup_old_snapshots(db)

        logger.info(
            "快照创建成功: id={} name={} size={}bytes operator={}",
            snapshot.id, name, file_size, created_by,
        )
        return snapshot

    except Exception as e:
        # 清理失败的文件
        if os.path.exists(file_path):
            os.remove(file_path)

        snapshot = Snapshot(
            name=name,
            description=description,
            snapshot_type=snapshot_type,
            file_path=file_path,
            status="failed",
            is_auto=(snapshot_type != "manual"),
            created_by=created_by,
            metadata_json=json.dumps({"error": str(e)}, ensure_ascii=False),
        )
        db.add(snapshot)
        await db.commit()

        logger.error("快照创建失败: name={} error={}", name, str(e))
        raise


async def restore_snapshot(
    db: AsyncSession,
    snapshot_id: int,
    restored_by: str,
) -> bool:
    """
    从快照回滚系统状态
    """
    result = await db.execute(
        select(Snapshot).where(Snapshot.id == snapshot_id)
    )
    snapshot = result.scalar_one_or_none()

    if not snapshot:
        raise ValueError(f"快照不存在: {snapshot_id}")

    if snapshot.status != "completed":
        raise ValueError(f"快照状态异常: {snapshot.status}")

    # 【路径遍历防护】校验快照文件路径,确保在允许的快照目录内
    if not _validate_file_in_snapshot_dir(snapshot.file_path):
        raise ValueError(f"快照文件路径非法: {snapshot.file_path}")

    if not os.path.exists(snapshot.file_path):
        raise ValueError(f"快照文件不存在: {snapshot.file_path}")

    # 检查是否为内存数据库占位符
    with open(snapshot.file_path, 'r') as f:
        content = f.read()
        if content == "MEMORY_DB_SNAPSHOT_PLACEHOLDER":
            logger.warning("内存数据库快照无法回滚,仅标记时间点")
            snapshot.restored_at = datetime.utcnow()
            snapshot.restored_by = restored_by
            await db.commit()
            return False

    # 恢复数据库文件
    db_path = _get_db_path()
    os.makedirs(os.path.dirname(db_path) if os.path.dirname(db_path) else ".", exist_ok=True)

    # 先备份当前状态
    if os.path.exists(db_path):
        backup_path = db_path + ".pre_restore"
        shutil.copy2(db_path, backup_path)

    # 恢复快照
    shutil.copy2(snapshot.file_path, db_path)

    snapshot.restored_at = datetime.utcnow()
    snapshot.restored_by = restored_by
    await db.commit()

    logger.info(
        "快照回滚成功: id={} name={} operator={}",
        snapshot.id, snapshot.name, restored_by,
    )
    return True


async def delete_snapshot(db: AsyncSession, snapshot_id: int) -> bool:
    """删除快照"""
    result = await db.execute(
        select(Snapshot).where(Snapshot.id == snapshot_id)
    )
    snapshot = result.scalar_one_or_none()

    if not snapshot:
        return False

    # 【路径遍历防护】校验快照文件路径
    if not _validate_file_in_snapshot_dir(snapshot.file_path):
        logger.warning("快照文件路径非法,跳过删除: id={} path={}", snapshot_id, snapshot.file_path)
        return False

    # 删除文件
    try:
        if os.path.exists(snapshot.file_path):
            os.remove(snapshot.file_path)
    except Exception as e:
        logger.warning("快照文件删除失败: id={} error={}", snapshot_id, str(e))

    await db.delete(snapshot)
    await db.commit()
    return True


async def list_snapshots(
    db: AsyncSession,
    snapshot_type: Optional[str] = None,
) -> List[Snapshot]:
    """获取快照列表"""
    query = select(Snapshot).order_by(Snapshot.created_at.desc())
    if snapshot_type:
        query = query.where(Snapshot.snapshot_type == snapshot_type)
    result = await db.execute(query)
    return list(result.scalars().all())


async def get_snapshot(db: AsyncSession, snapshot_id: int) -> Optional[Snapshot]:
    """获取单个快照"""
    result = await db.execute(
        select(Snapshot).where(Snapshot.id == snapshot_id)
    )
    return result.scalar_one_or_none()


async def _cleanup_old_snapshots(db: AsyncSession):
    """清理过期快照和超出数量限制的旧快照"""
    now = datetime.utcnow()
    max_snapshots = _get_max_snapshots()

    # 1. 删除已过期的快照
    expired_result = await db.execute(
        select(Snapshot).where(
            Snapshot.expires_at.isnot(None),
            Snapshot.expires_at <= now,
            Snapshot.status == "completed",
        )
    )
    expired = list(expired_result.scalars().all())
    for snap in expired:
        try:
            if os.path.exists(snap.file_path):
                os.remove(snap.file_path)
        except Exception:
            pass
        await db.delete(snap)

    if expired:
        logger.info("清理了 {} 个过期快照", len(expired))

    # 2. 检查数量限制,保留最新的 N 个
    result = await db.execute(
        select(Snapshot).where(Snapshot.status == "completed")
        .order_by(Snapshot.created_at.desc())
    )
    all_snapshots = list(result.scalars().all())

    if len(all_snapshots) > max_snapshots:
        to_delete = all_snapshots[max_snapshots:]
        for snap in to_delete:
            try:
                if os.path.exists(snap.file_path):
                    os.remove(snap.file_path)
            except Exception:
                pass
            await db.delete(snap)
        logger.info("清理了 {} 个超出限制的快照", len(to_delete))

    await db.commit()


def _get_snapshot_dir() -> str:
    """获取快照存储目录"""
    return getattr(settings, 'SNAPSHOT_DIR', 'snapshots')


def _get_db_path() -> str:
    """获取当前数据库文件路径"""
    db_url = settings.DATABASE_URL or settings.mysql_url
    if 'sqlite' in db_url:
        path = db_url.replace("sqlite+aiosqlite:///", "").replace("sqlite:///", "")
        if not os.path.isabs(path):
            path = os.path.join(os.getcwd(), path)
        return path
    return ""


def _calc_checksum(file_path: str) -> str:
    """计算文件 SHA256 校验和"""
    sha256 = hashlib.sha256()
    with open(file_path, 'rb') as f:
        for chunk in iter(lambda: f.read(8192), b''):
            sha256.update(chunk)
    return sha256.hexdigest()
