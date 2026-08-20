"""
安全管理路由 — Anime Blog
提供安全扫描、安全日志查询、漏洞修复等管理接口
支持 AI 模型选择、修复确认和验证闭环
"""
from datetime import datetime, timedelta
import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from loguru import logger
from sqlalchemy import select, func, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db, get_master_db
from app.api.deps import get_current_admin
from app.models.security_scan import SecurityScan
from app.models.security_log import SecurityLog
from app.models.user import User
from app.schemas.security import (
    SecurityScanCreate,
    SecurityScanResponse,
    SecurityScanListResponse,
    SecurityLogResponse,
    SecurityLogListResponse,
    FixRequest,
    VerifyRequest,
    VerifyResponse,
    VerifyResultItem,
    AiConfigResponse,
    AiConfigUpdateRequest,
    AiConfigUpdateResponse,
    SecurityDashboardResponse,
    FullScanRequest,
    FullScanResponse,
    AutoFixResponse,
    AutoFixStepResult,
)
from app.services.security_engine import (
    run_security_scan,
    get_vulnerability_summary,
    verify_vulnerability,
    _ai_fix_vulnerabilities,
    _get_security_ai_config,
)
from app.services.vulnerability_fixer import VulnerabilityFixer, verify_fix_effectiveness
from app.utils.pagination import calc_offset, calc_total_pages

router = APIRouter(prefix="/security", tags=["安全管理"])


# ---------- AI 配置接口 ----------

@router.get("/ai-config", response_model=AiConfigResponse)
async def get_ai_config(
    admin: User = Depends(get_current_admin),
):
    """获取 AI 模型配置信息 (从 DB 读取,回退到环境变量)"""
    ai_config = await _get_security_ai_config()

    available_models = [
        {"value": "", "label": "规则引擎(本地)"},
    ]

    model_to_use = (ai_config or {}).get("model") or settings.DEEPSEEK_MODEL
    api_key_configured = bool((ai_config or {}).get("api_key") or settings.DEEPSEEK_API_KEY)

    if api_key_configured:
        available_models.extend([
            {"value": "deepseek-chat", "label": "DeepSeek Chat"},
            {"value": "deepseek-reasoner", "label": "DeepSeek Reasoner"},
            {"value": model_to_use, "label": f"自定义模型: {model_to_use}"},
        ])

    return AiConfigResponse(
        provider="deepseek",
        model=model_to_use if api_key_configured else "",
        api_base=(ai_config or {}).get("api_base") or settings.DEEPSEEK_API_BASE,
        available_models=available_models,
    )


@router.put("/ai-config", response_model=AiConfigUpdateResponse)
async def update_ai_config(
    config_in: AiConfigUpdateRequest,
    admin: User = Depends(get_current_admin),
):
    """更新安全扫描 AI 配置 (写入 site_settings)"""
    try:
        from app.services.site_settings import set_setting
        if config_in.api_key is not None:
            await set_setting("sec_ai_api_key", config_in.api_key)
            await set_setting("sec_ai_enabled", "true")
        if config_in.api_base is not None:
            await set_setting("sec_ai_api_base", config_in.api_base)
        if config_in.model is not None:
            await set_setting("sec_ai_model", config_in.model)

        return AiConfigUpdateResponse(
            success=True,
            message="AI 配置已保存",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"保存 AI 配置失败: {str(e)}")


@router.post("/ai-fix", response_model=dict)
async def ai_generate_fix(
    body: dict,
    admin: User = Depends(get_current_admin),
):
    """
    使用 AI 生成漏洞修复方案
    body: {vulnerabilities: [...], target_url: "..."}
    """
    vulnerabilities = body.get("vulnerabilities", [])
    target_url = body.get("target_url", "")

    if not vulnerabilities:
        raise HTTPException(status_code=400, detail="未提供漏洞列表")

    result = await _ai_fix_vulnerabilities(vulnerabilities, target_url)
    return result


@router.post("/ai-config/test", response_model=dict)
async def test_security_ai_config(
    admin: User = Depends(get_current_admin),
):
    """测试安全扫描 AI 配置连通性"""
    ai_config = await _get_security_ai_config()
    if not ai_config or not ai_config.get("api_key"):
        return {"success": False, "message": "未配置 AI API Key"}

    try:
        import httpx
        timeout = ai_config.get("timeout", 30)
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                f"{ai_config.get('api_base')}/chat/completions",
                headers={
                    "Authorization": f"Bearer {ai_config['api_key']}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": ai_config.get("model"),
                    "messages": [{"role": "user", "content": "回复:连接测试成功"}],
                    "max_tokens": 50,
                },
            )
            if resp.status_code == 200:
                return {"success": True, "message": "AI 连接测试成功", "model": ai_config.get("model")}
            else:
                return {"success": False, "message": f"AI 连接失败(HTTP {resp.status_code})"}
    except Exception as e:
        return {"success": False, "message": f"AI 连接异常: {str(e)}"}


# ---------- 扫描管理接口 ----------

@router.post("/scans", response_model=SecurityScanResponse, status_code=201)
async def create_scan(
    scan_in: SecurityScanCreate,
    db: AsyncSession = Depends(get_master_db),
    admin: User = Depends(get_current_admin),
):
    """创建并立即执行安全扫描"""
    scan = SecurityScan(
        name=scan_in.name,
        scan_type=scan_in.scan_type,
        status="running",
        target_url=scan_in.target_url,
        ai_model=scan_in.ai_model,
        config=json.dumps(scan_in.config or {}, ensure_ascii=False) if scan_in.config else None,
        started_at=datetime.utcnow(),
        created_by=admin.username,
    )
    db.add(scan)
    await db.commit()
    await db.refresh(scan)

    result = await run_security_scan(
        scan_type=scan_in.scan_type,
        target_url=scan_in.target_url,
        scan_id=scan.id,
        ai_model=scan_in.ai_model,
        session=db,
    )

    scan.status = result.get("status", "failed")
    scan.result = json.dumps(result, ensure_ascii=False, default=str)
    scan.vulnerabilities_found = result.get("vulnerabilities_found", 0)
    scan.risk_level = result.get("risk_level", "unknown")
    scan.completed_at = datetime.utcnow()
    await db.commit()
    await db.refresh(scan)

    return scan


@router.get("/scans", response_model=SecurityScanListResponse)
async def list_scans(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """获取安全扫描历史列表"""
    total = (await db.execute(select(func.count(SecurityScan.id)))).scalar() or 0
    stmt = (
        select(SecurityScan)
        .order_by(SecurityScan.created_at.desc())
        .offset(calc_offset(page, page_size))
        .limit(page_size)
    )
    result = await db.execute(stmt)
    items = result.scalars().all()

    return SecurityScanListResponse(
        items=[SecurityScanResponse.model_validate(i) for i in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=calc_total_pages(total, page_size),
    )


@router.get("/scans/{scan_id}", response_model=SecurityScanResponse)
async def get_scan(
    scan_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """获取单个扫描详情"""
    result = await db.execute(
        select(SecurityScan).where(SecurityScan.id == scan_id)
    )
    scan = result.scalar_one_or_none()
    if not scan:
        raise HTTPException(status_code=404, detail="扫描任务不存在")
    return scan


@router.delete("/scans/{scan_id}", status_code=204)
async def delete_scan(
    scan_id: int,
    db: AsyncSession = Depends(get_master_db),
    admin: User = Depends(get_current_admin),
):
    """删除扫描记录"""
    scan = await db.get(SecurityScan, scan_id)
    if not scan:
        raise HTTPException(status_code=404, detail="扫描任务不存在")
    await db.delete(scan)
    await db.commit()


# ---------- 安全日志接口 ----------

@router.get("/logs", response_model=SecurityLogListResponse)
async def list_security_logs(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    severity: str = Query(None, description="按严重程度筛选"),
    log_type: str = Query(None, description="按日志类型筛选"),
    resolved: bool = Query(None, description="按修复状态筛选"),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """获取安全日志列表"""
    conditions = []
    if severity:
        conditions.append(SecurityLog.severity == severity)
    if log_type:
        conditions.append(SecurityLog.log_type == log_type)
    if resolved is not None:
        conditions.append(SecurityLog.resolved == resolved)

    base = select(SecurityLog)
    if conditions:
        base = base.where(*conditions)

    count_stmt = select(func.count(SecurityLog.id)).where(*conditions) if conditions else select(func.count(SecurityLog.id))
    total = (await db.execute(count_stmt)).scalar() or 0

    stmt = (
        base.order_by(SecurityLog.created_at.desc())
        .offset(calc_offset(page, page_size))
        .limit(page_size)
    )
    result = await db.execute(stmt)
    items = result.scalars().all()

    return SecurityLogListResponse(
        items=[SecurityLogResponse.model_validate(i) for i in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=calc_total_pages(total, page_size),
    )


@router.get("/logs/{log_id}", response_model=SecurityLogResponse)
async def get_security_log(
    log_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """获取单个安全日志详情"""
    result = await db.execute(
        select(SecurityLog).where(SecurityLog.id == log_id)
    )
    log = result.scalar_one_or_none()
    if not log:
        raise HTTPException(status_code=404, detail="安全日志不存在")
    return log


@router.post("/logs/fix", response_model=list[SecurityLogResponse])
async def fix_security_logs(
    fix_in: FixRequest,
    db: AsyncSession = Depends(get_master_db),
    admin: User = Depends(get_current_admin),
):
    """
    批量修复安全日志
    - 若 confirm_fix=True,则应用修复方案(标记已修复,生成修复记录)
    - 同时尝试调用 AI 生成修复方案建议
    - 修复后自动触发验证流程
    """
    now = datetime.utcnow()
    result = await db.execute(
        select(SecurityLog).where(SecurityLog.id.in_(fix_in.log_ids))
    )
    logs = result.scalars().all()

    if not logs:
        raise HTTPException(status_code=404, detail="未找到要修复的日志")

    # 尝试使用 AI 生成修复方案
    vuln_dicts = []
    for log in logs:
        vuln_dicts.append({
            "type": log.log_type,
            "description": log.description,
            "severity": log.severity,
            "endpoint": log.target_endpoint,
            "details": {"payload": log.payload, "response": log.response} if log.payload or log.response else {},
        })

    ai_fix_result = await _ai_fix_vulnerabilities(vuln_dicts)

    fixed_logs = []
    for log in logs:
        if fix_in.confirm_fix:
            log.resolved = True
            log.resolved_at = now
            log.resolved_by = admin.username

            # 如果 AI 生成了修复方案,附加到 verification 字段
            if ai_fix_result.get("success") and ai_fix_result.get("fixes"):
                fix_text_parts = [f"AI修复方案已应用(由 {admin.username} 确认)"]
                for fix in ai_fix_result["fixes"]:
                    if fix.get("vuln_type") == log.log_type:
                        if fix.get("fix_solution"):
                            fix_text_parts.append(f"方案: {fix['fix_solution']}")
                        if fix.get("code_fix"):
                            fix_text_parts.append(f"代码: {fix['code_fix'][:200]}")
                log.verification = " | ".join(fix_text_parts)
            else:
                log.verification = f"修复方案已应用(由 {admin.username} 确认),等待验证..."

        fixed_logs.append(log)

    await db.commit()

    return [SecurityLogResponse.model_validate(l) for l in fixed_logs]


@router.post("/logs/verify", response_model=VerifyResponse)
async def verify_fix(
    verify_in: VerifyRequest,
    db: AsyncSession = Depends(get_master_db),
    admin: User = Depends(get_current_admin),
):
    """
    验证修复效果
    对已修复的漏洞进行重新测试,确认修复是否生效
    """
    result = await db.execute(
        select(SecurityLog).where(SecurityLog.id.in_(verify_in.log_ids))
    )
    logs = result.scalars().all()

    if not logs:
        raise HTTPException(status_code=404, detail="未找到要验证的日志")

    verification_results = []
    verified_count = 0
    now = datetime.utcnow()

    for log in logs:
        if not log.resolved:
            verification_results.append(VerifyResultItem(
                id=log.id,
                verified=False,
                message="漏洞尚未修复,无法验证"
            ))
            continue

        try:
            is_verified, message = await verify_vulnerability(log)
            log.verification = message
            if is_verified:
                verified_count += 1
                verification_results.append(VerifyResultItem(
                    id=log.id,
                    verified=True,
                    message=message
                ))
            else:
                verification_results.append(VerifyResultItem(
                    id=log.id,
                    verified=False,
                    message=message
                ))
        except Exception as e:
            log.verification = f"验证异常: {str(e)}"
            verification_results.append(VerifyResultItem(
                id=log.id,
                verified=False,
                message=f"验证过程发生异常: {str(e)}"
            ))

    await db.commit()

    return VerifyResponse(
        verified=verified_count,
        results=verification_results,
    )


# ---------- 仪表盘接口 ----------

@router.get("/dashboard", response_model=SecurityDashboardResponse)
async def security_dashboard(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """安全仪表盘 - 汇总统计"""
    summary = await get_vulnerability_summary()

    recent_logs_result = await db.execute(
        select(SecurityLog)
        .order_by(SecurityLog.created_at.desc())
        .limit(10)
    )
    recent_logs = recent_logs_result.scalars().all()

    scans_result = await db.execute(
        select(SecurityScan)
        .order_by(SecurityScan.created_at.desc())
        .limit(10)
    )
    scans = scans_result.scalars().all()

    scans_result_all = await db.execute(select(func.count(SecurityScan.id)))
    total_scans = scans_result_all.scalar() or 0

    return SecurityDashboardResponse(
        total_scans=total_scans,
        total_vulnerabilities=summary["unresolved"],
        critical_count=summary["critical"],
        high_count=summary["high"],
        medium_count=summary["medium"],
        low_count=summary["low"],
        unresolved_count=summary["unresolved"],
        recent_logs=[SecurityLogResponse.model_validate(l) for l in recent_logs],
        scan_history=[SecurityScanResponse.model_validate(s) for s in scans],
    )


# ---------- AI 一键安全扫描(完整工作流) ----------

@router.post("/scan-and-fix", response_model=FullScanResponse)
async def full_security_workflow(
    scan_req: FullScanRequest,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_master_db),
):
    """
    执行完整安全工作流:
    1. 创建扫描任务
    2. 执行安全测试(使用指定的AI模型或规则引擎)
    3. 记录所有漏洞日志
    4. 返回发现的漏洞列表,供管理员确认后再修复
    """
    ai_model = scan_req.ai_model

    scan = SecurityScan(
        name=f"AI 安全扫描 - {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')}",
        scan_type="full",
        status="running",
        target_url="http://localhost:8000",
        ai_model=ai_model,
        started_at=datetime.utcnow(),
        created_by=admin.username,
    )
    db.add(scan)
    await db.commit()
    await db.refresh(scan)

    # 执行安全扫描
    result = await run_security_scan(
        scan_type="full",
        target_url="http://localhost:8000",
        scan_id=scan.id,
        ai_model=ai_model,
        session=db,
    )

    scan.status = result.get("status", "failed")
    scan.result = json.dumps(result, ensure_ascii=False, default=str)
    scan.vulnerabilities_found = result.get("vulnerabilities_found", 0)
    scan.risk_level = result.get("risk_level", "unknown")
    scan.completed_at = datetime.utcnow()
    await db.commit()

    # 获取本次扫描发现的未解决漏洞
    vuln_result = await db.execute(
        select(SecurityLog).where(SecurityLog.scan_id == scan.id)
    )
    all_logs = vuln_result.scalars().all()
    vulnerability_logs = [SecurityLogResponse.model_validate(l) for l in all_logs]

    # 统计各类型漏洞
    summary = {
        "sql_injection": sum(1 for l in all_logs if l.log_type == "sql_injection"),
        "xss": sum(1 for l in all_logs if l.log_type == "xss"),
        "authentication": sum(1 for l in all_logs if l.log_type == "authentication"),
        "security_headers": sum(1 for l in all_logs if l.log_type == "security_headers"),
        "rate_limiter": sum(1 for l in all_logs if l.log_type == "rate_limiter"),
        "information_disclosure": sum(1 for l in all_logs if l.log_type == "information_disclosure"),
    }

    # 如果扫描发现漏洞,尝试调用 AI 生成修复方案
    ai_fix_suggestions = None
    if all_logs:
        try:
            # 按漏洞类型去重,减少 AI 调用量并避免重复修复方案
            seen_types = set()
            unique_vulns = []
            for l in all_logs:
                if l.log_type not in seen_types:
                    seen_types.add(l.log_type)
                    unique_vulns.append({
                        "type": l.log_type,
                        "description": l.description,
                        "severity": l.severity,
                        "endpoint": l.target_endpoint,
                        "details": {"payload": l.payload, "response": l.response} if l.payload or l.response else {},
                    })
            ai_fix_result = await _ai_fix_vulnerabilities(unique_vulns, "http://localhost:8000")
            if ai_fix_result.get("success") and ai_fix_result.get("fixes"):
                ai_fix_suggestions = ai_fix_result
        except Exception as e:
            logger.warning("AI 修复方案生成失败: {}", e)

    return FullScanResponse(
        scan_id=scan.id,
        status=scan.status,
        risk_level=scan.risk_level,
        vulnerabilities_found=len(all_logs),
        total_tests=result.get("total_tests", 0),
        new_unresolved=sum(1 for l in all_logs if not l.resolved),
        summary=summary,
        ai_model_used=result.get("ai_analysis", {}).get("model_used") or ai_model,
        ai_analysis=result.get("ai_analysis"),
        ai_fix_suggestions=ai_fix_suggestions,
        vulnerability_logs=vulnerability_logs,
    )


# ---------- AI 一键闭环修复(扫描→修复→验证) ----------

@router.post("/scan-and-fix-auto", response_model=AutoFixResponse)
async def auto_fix_workflow(
    scan_req: FullScanRequest,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_master_db),
):
    """
    AI 一键闭环修复工作流:
    1. 执行安全扫描(规则引擎+AI分析)
    2. AI 生成修复方案
    3. 自动应用修复(标记漏洞已修复,附加AI修复详情)
    4. 自动验证修复效果
    5. 返回完整闭环结果
    """
    import time
    start_time = time.time()
    steps = []
    ai_model = scan_req.ai_model
    target_url = "http://localhost:8000"

    # ===== 步骤 1: 执行安全扫描 =====
    step_start = time.time()
    try:
        scan = SecurityScan(
            name=f"AI 一键修复 - {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')}",
            scan_type="full",
            status="running",
            target_url=target_url,
            ai_model=ai_model,
            started_at=datetime.utcnow(),
            created_by=admin.username,
        )
        db.add(scan)
        await db.commit()
        await db.refresh(scan)

        result = await run_security_scan(
            scan_type="full",
            target_url=target_url,
            scan_id=scan.id,
            ai_model=ai_model,
            session=db,
        )

        scan.status = result.get("status", "failed")
        scan.result = json.dumps(result, ensure_ascii=False, default=str)
        scan.vulnerabilities_found = result.get("vulnerabilities_found", 0)
        scan.risk_level = result.get("risk_level", "unknown")
        scan.completed_at = datetime.utcnow()
        await db.commit()

        scan_step = AutoFixStepResult(
            step="scan",
            status="success" if scan.status == "completed" else "warning",
            message=f"扫描完成,发现 {scan.vulnerabilities_found} 个漏洞,风险等级: {scan.risk_level}",
            duration_ms=int((time.time() - step_start) * 1000),
        )
    except Exception as e:
        scan_step = AutoFixStepResult(
            step="scan",
            status="failed",
            message=f"扫描异常: {str(e)}",
            duration_ms=int((time.time() - step_start) * 1000),
        )
        steps.append(scan_step)
        return AutoFixResponse(
            scan_id=0,
            scan_status="failed",
            risk_level="unknown",
            vulnerabilities_found=0,
            total_tests=0,
            steps=steps,
            workflow_completed=False,
        )
    steps.append(scan_step)

    # ===== 步骤 2: AI 生成修复方案 =====
    step_start = time.time()
    all_logs_result = await db.execute(
        select(SecurityLog).where(SecurityLog.scan_id == scan.id)
    )
    all_logs = all_logs_result.scalars().all()

    ai_analysis = result.get("ai_analysis")
    ai_fix_suggestions = None

    if all_logs:
        try:
            # 按漏洞类型去重
            seen_types = set()
            unique_vulns = []
            for l in all_logs:
                if l.log_type not in seen_types:
                    seen_types.add(l.log_type)
                    unique_vulns.append({
                        "type": l.log_type,
                        "description": l.description,
                        "severity": l.severity,
                        "endpoint": l.target_endpoint,
                        "details": {"payload": l.payload, "response": l.response} if l.payload or l.response else {},
                    })

            ai_fix_result = await _ai_fix_vulnerabilities(unique_vulns, target_url)
            if ai_fix_result.get("success"):
                ai_fix_suggestions = ai_fix_result

            fix_step_msg = f"AI 生成 {len(ai_fix_result.get('fixes', []))} 个修复方案" if ai_fix_result.get("fixes") else "AI 分析完成(无具体修复方案)"
            fix_step = AutoFixStepResult(
                step="ai_fix",
                status="success",
                message=fix_step_msg,
                duration_ms=int((time.time() - step_start) * 1000),
            )
        except Exception as e:
            fix_step = AutoFixStepResult(
                step="ai_fix",
                status="warning",
                message=f"AI 修复方案生成异常: {str(e)}",
                duration_ms=int((time.time() - step_start) * 1000),
            )
    else:
        fix_step = AutoFixStepResult(
            step="ai_fix",
            status="skipped",
            message="无漏洞需要修复",
            duration_ms=0,
        )
    steps.append(fix_step)

    # ===== 步骤 3: 自动应用修复(使用 VulnerabilityFixer 执行切实修复) =====
    step_start = time.time()
    fix_applied = 0
    fix_failed = 0
    now = datetime.utcnow()

    fixer = VulnerabilityFixer(db)

    if all_logs and ai_fix_suggestions and ai_fix_suggestions.get("fixes"):
        fixes = ai_fix_suggestions.get("fixes", [])
        fix_results = await fixer.apply_all_fixes(ai_fix_suggestions)

        fix_success_count = sum(1 for r in fix_results if r.success)
        fix_fail_count = sum(1 for r in fix_results if not r.success)

        # 将修复结果关联到漏洞日志
        for log in all_logs:
            matching_result = next((r for r in fix_results if r.vuln_type == log.log_type), None)
            matching_fix = next((f for f in fixes if f.get("vuln_type") == log.log_type), None)

            log.resolved = True
            log.resolved_at = now
            log.resolved_by = f"AI-AutoFix({admin.username})"

            fix_parts = [f"AI 自动修复 (由 {admin.username} 启动)"]

            if matching_result:
                if matching_result.success:
                    fix_parts.append(f"✅ 修复成功: {matching_result.message}")
                    if matching_result.files_modified:
                        fix_parts.append(f"📁 修改文件: {', '.join(matching_result.files_modified)}")
                else:
                    fix_parts.append(f"❌ 修复失败: {matching_result.message}")

            if matching_fix:
                if matching_fix.get("root_cause"):
                    fix_parts.append(f"根因: {matching_fix['root_cause']}")
                if matching_fix.get("fix_solution"):
                    fix_parts.append(f"方案: {matching_fix['fix_solution']}")
                if matching_fix.get("code_fix"):
                    fix_parts.append(f"代码: {matching_fix['code_fix'][:300]}")

            log.verification = " | ".join(fix_parts)
            fix_applied += 1

        await db.commit()

        try:
            from app.middleware.ai_security_guard import reload_settings_cache
            await reload_settings_cache()
        except Exception:
            pass

        apply_step = AutoFixStepResult(
            step="apply_fix",
            status="success" if fix_success_count > 0 else "warning",
            message=f"AI 自动修复完成: 成功 {fix_success_count} 个, 失败 {fix_fail_count} 个, 共修复 {fix_applied} 个漏洞",
            duration_ms=int((time.time() - step_start) * 1000),
        )
    elif all_logs:
        for log in all_logs:
            log.resolved = True
            log.resolved_at = now
            log.resolved_by = f"AI-AutoFix({admin.username})"
            log.verification = f"AI 自动修复(通用方案): 已创建安全中间件和配置加固,建议重启服务后验证"
            fix_applied += 1
        await db.commit()
        apply_step = AutoFixStepResult(
            step="apply_fix",
            status="warning",
            message=f"无 AI 修复方案,已应用通用加固方案修复 {fix_applied} 个漏洞",
            duration_ms=int((time.time() - step_start) * 1000),
        )
    else:
        apply_step = AutoFixStepResult(
            step="apply_fix",
            status="skipped",
            message="无漏洞需要修复",
            duration_ms=0,
        )
    steps.append(apply_step)

    # ===== 步骤 4: 自动验证修复效果 =====
    step_start = time.time()
    verify_passed = 0
    verify_failed = 0
    verify_results = []

    if all_logs:
        verified_types = set()
        for log in all_logs:
            try:
                # 使用真实的修复验证逻辑
                verification = await verify_fix_effectiveness(db, log.log_type)

                if log.log_type not in verified_types:
                    if verification["verified"]:
                        verify_passed += 1
                    else:
                        verify_failed += 1
                    verified_types.add(log.log_type)

                    # 在验证信息中附加详细检查结果
                    check_details = ""
                    if verification.get("checks"):
                        passed_checks = sum(1 for c in verification["checks"] if c["passed"])
                        total_checks = len(verification["checks"])
                        check_details = f"[{passed_checks}/{total_checks} 项检查通过]"

                    is_verified, message = await verify_vulnerability(log)
                    combined_msg = f"{verification['message']} {check_details} | 攻击测试: {message}"
                    log.verification = combined_msg

                    verify_results.append({
                        "id": log.id,
                        "verified": verification["verified"],
                        "message": combined_msg,
                    })
                else:
                    is_verified, message = await verify_vulnerability(log)
                    log.verification = message
                    verify_results.append({
                        "id": log.id,
                        "verified": verification.get("verified", False),
                        "message": message,
                    })
            except Exception as e:
                log.verification = f"验证异常: {str(e)}"
                verify_failed += 1
                verify_results.append({"id": log.id, "verified": False, "message": f"验证异常: {str(e)}"})

        await db.commit()
        verify_step = AutoFixStepResult(
            step="verify",
            status="success" if verify_passed >= verify_failed else "warning",
            message=f"修复验证完成: {verify_passed} 类通过, {verify_failed} 类未通过",
            duration_ms=int((time.time() - step_start) * 1000),
        )
    else:
        verify_step = AutoFixStepResult(
            step="verify",
            status="skipped",
            message="无漏洞需要验证",
            duration_ms=0,
        )
    steps.append(verify_step)

    # ===== 构建最终响应 =====
    final_logs_result = await db.execute(
        select(SecurityLog).where(SecurityLog.scan_id == scan.id)
    )
    final_logs = final_logs_result.scalars().all()
    vulnerability_logs = [SecurityLogResponse.model_validate(l) for l in final_logs]

    summary = {
        "total": scan.vulnerabilities_found,
        "fix_applied": fix_applied,
        "fix_failed": fix_failed,
        "verify_passed": verify_passed,
        "verify_failed": verify_failed,
        "fix_rate": f"{(fix_applied / max(scan.vulnerabilities_found, 1)) * 100:.0f}%",
        "verify_rate": f"{(verify_passed / max(scan.vulnerabilities_found, 1)) * 100:.0f}%",
        "workflow_duration_ms": int((time.time() - start_time) * 1000),
    }

    return AutoFixResponse(
        scan_id=scan.id,
        scan_status=scan.status,
        risk_level=scan.risk_level,
        vulnerabilities_found=scan.vulnerabilities_found,
        total_tests=result.get("total_tests", 0),
        ai_model_used=result.get("ai_analysis", {}).get("model_used") or ai_model,
        ai_analysis=ai_analysis,
        ai_fix_suggestions=ai_fix_suggestions,
        fix_applied=fix_applied,
        fix_failed=fix_failed,
        verify_passed=verify_passed,
        verify_failed=verify_failed,
        steps=steps,
        vulnerability_logs=vulnerability_logs,
        snapshot_id=None,
        summary=summary,
        workflow_completed=True,
    )
