"""
快照管理路由 — Anime Blog
提供快照创建、列表、回滚、删除、配置等管理接口
同时提供 AI 模型配置的 API 更新接口
"""
import os
import re
import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from loguru import logger
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db, get_master_db
from app.api.deps import get_current_admin
from app.models.snapshot import Snapshot
from app.models.user import User
from app.schemas.security import (
    AiConfigUpdateRequest,
    AiConfigUpdateResponse,
    SnapshotResponse,
    SnapshotCreateRequest,
    SnapshotListResponse,
    SnapshotRestoreRequest,
    SnapshotRestoreResponse,
    SnapshotDeleteResponse,
    SnapshotConfigResponse,
    SnapshotTestResult,
)
from app.services import snapshot_service
from app.utils.pagination import calc_offset, calc_total_pages

router = APIRouter(prefix="/security", tags=["快照管理"])


# ---------- AI 配置接口(动态更新) ----------

@router.put("/ai-config", response_model=AiConfigUpdateResponse)
async def update_ai_config(
    config_in: AiConfigUpdateRequest,
    admin: User = Depends(get_current_admin),
):
    """通过 API 更新 AI 模型配置"""
    try:
        updated = []

        if config_in.api_key is not None:
            settings.DEEPSEEK_API_KEY = config_in.api_key
            updated.append("api_key")

        if config_in.api_base is not None:
            # 【SSRF 防护】校验 api_base URL
            from app.utils.request import assert_external_url_safe
            assert_external_url_safe(config_in.api_base, "Snapshot AI API Base")
            settings.DEEPSEEK_API_BASE = config_in.api_base
            updated.append("api_base")

        if config_in.model is not None:
            settings.DEEPSEEK_MODEL = config_in.model
            updated.append("model")

        if not updated:
            return AiConfigUpdateResponse(success=False, message="没有需要更新的配置项")

        logger.info(
            "AI 配置已更新: operator={} fields={}",
            admin.username, ",".join(updated),
        )
        return AiConfigUpdateResponse(
            success=True,
            message=f"已更新: {', '.join(updated)}",
        )

    except Exception as e:
        logger.error("AI 配置更新失败: {}", str(e))
        raise HTTPException(status_code=500, detail=f"配置更新失败: {str(e)}")


@router.post("/ai-config/test", response_model=AiConfigUpdateResponse)
async def test_ai_config(
    admin: User = Depends(get_current_admin),
):
    """测试 AI 配置是否可用"""
    if not settings.DEEPSEEK_API_KEY:
        raise HTTPException(status_code=400, detail="请先配置 API Key")

    # 【安全加固:SSRF 防护】校验 AI API Base,防止指向内网/回环/元数据地址
    from app.utils.request import assert_external_url_safe
    assert_external_url_safe(settings.DEEPSEEK_API_BASE, "DEEPSEEK_API_BASE")

    try:
        import httpx
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(
                f"{settings.DEEPSEEK_API_BASE}/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.DEEPSEEK_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.DEEPSEEK_MODEL,
                    "messages": [
                        {"role": "user", "content": "Reply with OK"}
                    ],
                    "max_tokens": 10,
                },
            )

            if response.status_code == 200:
                return AiConfigUpdateResponse(
                    success=True,
                    message=f"连接成功!模型 {settings.DEEPSEEK_MODEL} 可用",
                )
            elif response.status_code == 401:
                return AiConfigUpdateResponse(
                    success=False,
                    message="API Key 无效",
                )
            else:
                return AiConfigUpdateResponse(
                    success=False,
                    message=f"连接失败: HTTP {response.status_code}",
                )

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"连接测试失败: {str(e)}")


# ---------- 快照管理接口 ----------

@router.get("/snapshots", response_model=SnapshotListResponse)
async def list_snapshots(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    snapshot_type: Optional[str] = Query(None, description="按类型筛选"),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """获取快照列表"""
    query = select(Snapshot)
    if snapshot_type:
        query = query.where(Snapshot.snapshot_type == snapshot_type)

    count_query = select(func.count(Snapshot.id))
    if snapshot_type:
        count_query = count_query.where(Snapshot.snapshot_type == snapshot_type)
    total = (await db.execute(count_query)).scalar() or 0

    items = await snapshot_service.list_snapshots(db, snapshot_type)

    return SnapshotListResponse(
        items=[
            SnapshotResponse(
                id=s.id,
                name=s.name,
                description=s.description,
                snapshot_type=s.snapshot_type,
                file_path=s.file_path,
                file_size=s.file_size,
                checksum=s.checksum,
                status=s.status,
                is_auto=s.is_auto,
                created_by=s.created_by,
                created_at=s.created_at,
                expires_at=s.expires_at,
                restored_at=s.restored_at,
                restored_by=s.restored_by,
                metadata=json.loads(s.metadata_json) if s.metadata_json else None,
            )
            for s in items
        ],
        total=total,
    )


@router.post("/snapshots", response_model=SnapshotResponse)
async def create_snapshot(
    snapshot_in: SnapshotCreateRequest,
    db: AsyncSession = Depends(get_master_db),
    admin: User = Depends(get_current_admin),
):
    """创建系统快照"""
    try:
        snap = await snapshot_service.create_snapshot(
            db=db,
            name=snapshot_in.name,
            snapshot_type=snapshot_in.snapshot_type,
            description=snapshot_in.description,
            created_by=admin.username,
        )

        return SnapshotResponse(
            id=snap.id,
            name=snap.name,
            description=snap.description,
            snapshot_type=snap.snapshot_type,
            file_path=snap.file_path,
            file_size=snap.file_size,
            checksum=snap.checksum,
            status=snap.status,
            is_auto=snap.is_auto,
            created_by=snap.created_by,
            created_at=snap.created_at,
            expires_at=snap.expires_at,
            metadata=json.loads(snap.metadata_json) if snap.metadata_json else None,
        )

    except Exception as e:
        logger.error("快照创建失败: {}", str(e))
        raise HTTPException(status_code=500, detail=f"快照创建失败: {str(e)}")


@router.post("/snapshots/{snapshot_id}/restore", response_model=SnapshotRestoreResponse)
async def restore_snapshot(
    snapshot_id: int,
    restore_in: SnapshotRestoreRequest,
    db: AsyncSession = Depends(get_master_db),
    admin: User = Depends(get_current_admin),
):
    """回滚到指定快照"""
    if not restore_in.confirm:
        raise HTTPException(status_code=400, detail="请确认回滚操作")

    try:
        restored = await snapshot_service.restore_snapshot(
            db=db,
            snapshot_id=snapshot_id,
            restored_by=admin.username,
        )

        snap = await snapshot_service.get_snapshot(db, snapshot_id)
        return SnapshotRestoreResponse(
            success=True,
            message="快照回滚完成!应用将重新加载以应用回滚后的状态。",
            restored=restored,
        )

    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error("快照回滚失败: {}", str(e))
        raise HTTPException(status_code=500, detail=f"快照回滚失败: {str(e)}")


@router.delete("/snapshots/{snapshot_id}", response_model=SnapshotDeleteResponse)
async def delete_snapshot(
    snapshot_id: int,
    db: AsyncSession = Depends(get_master_db),
    admin: User = Depends(get_current_admin),
):
    """删除指定快照"""
    try:
        success = await snapshot_service.delete_snapshot(db, snapshot_id)
        if not success:
            raise HTTPException(status_code=404, detail="快照不存在")
        return SnapshotDeleteResponse(success=True, message="快照已删除")
    except HTTPException:
        raise
    except Exception as e:
        logger.error("快照删除失败: {}", str(e))
        raise HTTPException(status_code=500, detail=f"快照删除失败: {str(e)}")


@router.get("/snapshots/config", response_model=SnapshotConfigResponse)
async def get_snapshot_config(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """获取快照配置信息"""
    items = await snapshot_service.list_snapshots(db)
    return SnapshotConfigResponse(
        snapshot_dir=getattr(settings, 'SNAPSHOT_DIR', 'snapshots'),
        max_snapshots=getattr(settings, 'MAX_SNAPSHOTS', 3),
        current_count=len(items),
        retention_days=getattr(settings, 'SNAPSHOT_RETENTION_DAYS', 7),
    )


@router.put("/snapshots/config", response_model=SnapshotConfigResponse)
async def update_snapshot_config(
    snapshot_dir: str = Query(..., description="快照保存目录"),
    max_snapshots: int = Query(..., ge=1, le=10, description="最大快照数量"),
    retention_days: int = Query(7, ge=1, le=365, description="快照保留天数"),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """更新快照配置"""
    # 【路径遍历防护】校验 snapshot_dir,禁止 .. 及危险字符
    if ".." in snapshot_dir or re.search(r'[\\/:*?"<>|\x00-\x1f]', snapshot_dir):
        raise HTTPException(status_code=400, detail="快照目录名包含非法字符")

    # 【路径遍历防护】限制 snapshot_dir 只能是相对路径或指定白名单内路径
    snapshot_dir = os.path.normpath(snapshot_dir)
    if snapshot_dir.startswith("..") or os.path.isabs(snapshot_dir):
        raise HTTPException(status_code=400, detail="快照目录必须为相对路径,禁止绝对路径或路径遍历")

    settings.SNAPSHOT_DIR = snapshot_dir
    settings.MAX_SNAPSHOTS = max_snapshots
    settings.SNAPSHOT_RETENTION_DAYS = retention_days

    # 确保目录存在
    os.makedirs(snapshot_dir, exist_ok=True)

    # 立即执行清理
    await snapshot_service._cleanup_old_snapshots(db)

    items = await snapshot_service.list_snapshots(db)
    return SnapshotConfigResponse(
        snapshot_dir=snapshot_dir,
        max_snapshots=max_snapshots,
        current_count=len(items),
        retention_days=retention_days,
    )


@router.post("/snapshots/cleanup", response_model=SnapshotConfigResponse)
async def force_cleanup_snapshots(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """手动触发快照清理"""
    await snapshot_service._cleanup_old_snapshots(db)
    items = await snapshot_service.list_snapshots(db)
    return SnapshotConfigResponse(
        snapshot_dir=getattr(settings, 'SNAPSHOT_DIR', 'snapshots'),
        max_snapshots=getattr(settings, 'MAX_SNAPSHOTS', 3),
        current_count=len(items),
        retention_days=getattr(settings, 'SNAPSHOT_RETENTION_DAYS', 7),
    )


@router.post("/snapshots/{snapshot_id}/test", response_model=SnapshotTestResult)
async def test_snapshot(
    snapshot_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """测试快照完整性"""
    snap = await snapshot_service.get_snapshot(db, snapshot_id)
    if not snap:
        raise HTTPException(status_code=404, detail="快照不存在")

    details = []
    passed = 0
    failed = 0

    # 测试1: 文件存在性
    file_exists = os.path.exists(snap.file_path)
    if file_exists:
        passed += 1
        details.append({"test": "文件存在", "status": "pass", "message": f"文件路径: {snap.file_path}"})
    else:
        failed += 1
        details.append({"test": "文件存在", "status": "fail", "message": "快照文件不存在"})

    # 测试2: 文件大小验证
    if file_exists:
        actual_size = os.path.getsize(snap.file_path)
        if actual_size == snap.file_size:
            passed += 1
            details.append({"test": "文件大小", "status": "pass", "message": f"大小匹配: {actual_size} bytes"})
        else:
            failed += 1
            details.append({
                "test": "文件大小",
                "status": "fail",
                "message": f"大小不匹配: 记录={snap.file_size}, 实际={actual_size}",
            })

    # 测试3: 校验和验证
    if file_exists and snap.checksum:
        from app.services.snapshot_service import _calc_checksum
        actual_checksum = _calc_checksum(snap.file_path)
        if actual_checksum == snap.checksum:
            passed += 1
            details.append({"test": "校验和", "status": "pass", "message": "SHA256 校验和匹配"})
        else:
            failed += 1
            details.append({"test": "校验和", "status": "fail", "message": "校验和不匹配,文件可能已损坏"})

    # 测试4: 状态检查
    if snap.status == "completed":
        passed += 1
        details.append({"test": "快照状态", "status": "pass", "message": "状态: completed"})
    else:
        failed += 1
        details.append({"test": "快照状态", "status": "fail", "message": f"状态异常: {snap.status}"})

    return SnapshotTestResult(
        passed=passed,
        failed=failed,
        details=details,
    )
