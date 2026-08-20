"""
AI 审计分析服务 — Anime Blog
================================
提供审计日志的安全分析能力,支持两种引擎:
1. 本地规则引擎(默认,无外部依赖)
   - 基于预定义的危险行为规则,对每条日志定性为 critical/medium/low
   - 输出风险等级统计、模块分布、时间序列、修复建议
2. DeepSeek AI 大模型(可选,配置 DEEPSEEK_API_KEY 后启用)
   - 通过 API 调用 AI 大模型,对日志摘要进行深度安全审查
   - 失败时自动回退到本地规则引擎

风险等级定义:
- critical(严重): 删除用户/重置设置/500错误/403越权尝试/批量删除
- medium(中等):   删除内容/4xx错误/修改用户角色/敏感时段操作
- low(低等):      正常创建/更新操作/2xx成功响应
"""
from __future__ import annotations  # 启用延迟类型注解解析

import json  # JSON 解析与序列化
from collections import Counter, defaultdict  # 计数器与默认字典,用于统计聚合
from datetime import datetime  # 日期时间处理
from typing import Any  # 通用类型标注

import httpx  # 异步 HTTP 客户端,用于调用 AI API
from loguru import logger  # 结构化日志记录

from app.config import settings  # 应用配置(含数据库、AI 等设置)
from app.utils.request import is_internal_url  # SSRF 防护: 检查 URL 是否指向内网/回环/元数据


# ===========================================================================
# 风险等级常量
# ===========================================================================
CRITICAL = "critical"  # 严重风险等级
MEDIUM = "medium"  # 中等风险等级
LOW = "low"  # 低等风险等级


# ===========================================================================
# 本地规则引擎 — 风险定性规则
# ===========================================================================
# 每条规则: (规则ID, 等级, 描述, 匹配函数)
def _rule_delete_users(log: dict) -> bool:
    """删除用户操作"""
    return log.get("action") == "DELETE" and log.get("module") == "users"  # 动作=删除 且 模块=用户


def _rule_delete_settings(log: dict) -> bool:
    """修改/删除站点设置"""
    return log.get("action") in ("DELETE", "UPDATE") and log.get("module") == "settings"  # 动作=删除/更新 且 模块=设置


def _rule_server_error(log: dict) -> bool:
    """服务器内部错误(5xx)"""
    return log.get("status_code", 0) >= 500  # 状态码 >= 500 视为服务器错误


def _rule_forbidden_attempt(log: dict) -> bool:
    """403 越权尝试(潜在提权攻击)"""
    return log.get("status_code", 0) == 403  # 状态码 = 403 视为越权


def _rule_mass_delete(log: dict) -> bool:
    """批量删除(由调用方聚合后判定,这里检查 action)"""
    return log.get("action") == "DELETE" and log.get("module") in ("posts", "comments")  # 文章或评论的删除操作


def _rule_user_role_change(log: dict) -> bool:
    """修改用户角色/状态(权限变更)"""
    return log.get("action") == "UPDATE" and log.get("module") == "users"  # 更新用户模块的操作


def _rule_client_error(log: dict) -> bool:
    """客户端错误(4xx,排除 403)"""
    code = log.get("status_code", 0)  # 获取状态码
    return 400 <= code < 500 and code != 403  # 4xx 范围但排除 403


def _rule_off_hours(log: dict) -> bool:
    """敏感时段操作(凌晨 0-5 点)"""
    ts = log.get("created_at")  # 获取时间戳
    if not ts:
        return False  # 无时间戳则不判定
    try:
        if isinstance(ts, str):
            dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))  # 字符串转时间对象
        else:
            dt = ts  # 已是 datetime 对象直接使用
        return 0 <= dt.hour < 5  # 凌晨 0-5 点为敏感时段
    except (ValueError, TypeError):
        return False  # 解析失败则跳过


# 规则表(按优先级排序,先匹配 critical 再 medium)
CRITICAL_RULES = [  # 严重风险规则列表
    ("delete_users", "删除用户账号", _rule_delete_users),  # 规则:删除用户
    ("delete_settings", "重置/修改站点设置", _rule_delete_settings),  # 规则:修改设置
    ("server_error", "服务器内部错误(5xx)", _rule_server_error),  # 规则:服务器错误
    ("forbidden_attempt", "403 越权尝试(潜在提权攻击)", _rule_forbidden_attempt),  # 规则:越权尝试
]

MEDIUM_RULES = [  # 中等风险规则列表
    ("user_role_change", "修改用户角色/状态(权限变更)", _rule_user_role_change),  # 规则:角色变更
    ("mass_delete", "删除文章/评论", _rule_mass_delete),  # 规则:批量删除
    ("client_error", "客户端错误(4xx)", _rule_client_error),  # 规则:客户端错误
    ("off_hours_op", "敏感时段操作(凌晨 0-5 点)", _rule_off_hours),  # 规则:敏感时段
]


def classify_log_risk(log: dict) -> str:
    """
    对单条日志进行风险定性
    :return: critical / medium / low
    """
    # 先匹配 critical 规则
    for _rid, _desc, fn in CRITICAL_RULES:  # 遍历所有严重规则
        try:
            if fn(log):
                return CRITICAL  # 匹配到严重规则,返回 critical
        except Exception:
            continue  # 规则执行异常则跳过
    # 再匹配 medium 规则
    for _rid, _desc, fn in MEDIUM_RULES:  # 遍历所有中等规则
        try:
            if fn(log):
                return MEDIUM  # 匹配到中等规则,返回 medium
        except Exception:
            continue  # 规则执行异常则跳过
    return LOW  # 无匹配规则,默认为低等


def _build_issue(rule_id: str, desc: str, severity: str, log: dict) -> dict:
    """构造风险问题项"""
    return {
        "type": rule_id,  # 风险类型(规则ID)
        "severity": severity,  # 风险等级
        "message": f"{desc} - 操作人:{log.get('operator_username', '-')} "  # 风险描述(含操作人信息)
                   f"模块:{log.get('module', '-')} 状态码:{log.get('status_code', '-')}",  # 模块与状态码
        "log_id": log.get("id"),  # 关联日志ID
        "operator": log.get("operator_username"),  # 操作人用户名
        "timestamp": str(log.get("created_at", "")),  # 时间戳
    }


# ===========================================================================
# 本地规则引擎分析
# ===========================================================================
def local_rule_analysis(logs: list, focus: str = "security") -> dict:
    """
    本地规则引擎分析审计日志
    :param logs: AuditLog ORM 对象列表
    :param focus: 分析焦点(security/performance/all)
    """
    # ---------- 转为字典便于处理 ----------
    log_dicts: list[dict] = []  # 存储转换后的字典列表
    for log in logs:  # 遍历每条日志
        log_dicts.append({  # 将 ORM 对象转为字典
            "id": getattr(log, "id", None),  # 日志ID
            "operator_id": getattr(log, "operator_id", None),  # 操作人ID
            "operator_username": getattr(log, "operator_username", ""),  # 操作人用户名
            "action": getattr(log, "action", ""),  # 动作(DELETE/UPDATE/CREATE)
            "module": getattr(log, "module", ""),  # 操作模块
            "target_type": getattr(log, "target_type", ""),  # 目标类型
            "target_id": getattr(log, "target_id", None),  # 目标ID
            "ip": getattr(log, "ip", ""),  # 操作IP
            "user_agent": getattr(log, "user_agent", ""),  # 用户代理
            "status_code": getattr(log, "status_code", 0),  # 状态码
            "created_at": getattr(log, "created_at", None),  # 创建时间
            "detail": getattr(log, "detail", None),  # 详情
        })

    total = len(log_dicts)  # 日志总数
    issues: list[dict] = []  # 收集的风险问题列表
    level_counter = Counter()  # 风险等级计数
    module_level: dict[str, Counter] = defaultdict(Counter)  # 各模块的风险等级分布
    timeline: dict[str, Counter] = defaultdict(Counter)  # 按日期的风险时间序列
    operator_counter: Counter = Counter()  # 操作人操作次数计数
    module_counter: Counter = Counter()  # 模块操作次数计数
    action_counter: Counter = Counter()  # 动作类型计数
    error_count = 0  # 错误计数

    # ---------- 逐条定性 ----------
    for log in log_dicts:  # 遍历每条日志
        risk = classify_log_risk(log)  # 对日志进行风险定性
        level_counter[risk] += 1  # 累加风险等级计数
        module_level[log["module"]][risk] += 1  # 累加模块的风险等级分布
        operator_counter[log["operator_username"]] += 1  # 累加操作人计数
        module_counter[log["module"]] += 1  # 累加模块计数
        action_counter[log["action"]] += 1  # 累加动作计数
        if log["status_code"] >= 400:
            error_count += 1  # 状态码 >= 400 计入错误
        # 时间序列(按日期)
        ts = log.get("created_at")  # 获取时间戳
        if ts:
            try:
                dt = ts if isinstance(ts, datetime) else datetime.fromisoformat(str(ts).replace("Z", "+00:00"))  # 解析时间
                day_key = dt.strftime("%Y-%m-%d")  # 提取日期作为键
                timeline[day_key][risk] += 1  # 累加当日该风险等级计数
            except (ValueError, TypeError):
                pass  # 解析失败则跳过

        # 收集 critical/medium 问题
        if risk == CRITICAL:  # 严重风险
            for rid, desc, fn in CRITICAL_RULES:  # 遍历严重规则
                try:
                    if fn(log):  # 匹配规则
                        issues.append(_build_issue(rid, desc, CRITICAL, log))  # 构建问题项
                        break  # 每条日志只匹配第一个规则
                except Exception:
                    continue  # 规则异常则跳过
        elif risk == MEDIUM:  # 中等风险
            for rid, desc, fn in MEDIUM_RULES:  # 遍历中等规则
                try:
                    if fn(log):  # 匹配规则
                        issues.append(_build_issue(rid, desc, MEDIUM, log))  # 构建问题项
                        break  # 每条日志只匹配第一个规则
                except Exception:
                    continue  # 规则异常则跳过

    # ---------- 聚合:批量删除检测 ----------
    delete_count = action_counter.get("DELETE", 0)  # 获取删除操作总数
    if delete_count >= 5:  # 删除次数 >= 5 视为可疑
        issues.append({
            "type": "mass_delete_aggregated",  # 聚合型批量删除
            "severity": CRITICAL if delete_count >= 20 else MEDIUM,  # 20次以上为严重
            "message": f"检测到 {delete_count} 次删除操作,可能为批量清理,请确认是否为预期行为",  # 提示信息
            "log_id": None,  # 无关联单条日志
            "operator": None,  # 无特定操作人
            "timestamp": None,  # 无特定时间
        })

    # ---------- 重复 IP 检测(潜在爆破) ----------
    ip_counter: Counter = Counter()  # IP 计数器
    for log in log_dicts:
        ip_counter[log.get("ip", "")] += 1  # 统计每个 IP 的操作次数
    for ip, cnt in ip_counter.items():  # 遍历所有 IP
        if ip and cnt >= 15:  # 同一 IP 操作 >= 15 次
            issues.append({
                "type": "high_freq_ip",  # 高频 IP
                "severity": MEDIUM,  # 中等风险
                "message": f"IP {ip} 在选定时间段内发起 {cnt} 次操作,可能为自动化脚本或爆破尝试",  # 警告信息
                "log_id": None,  # 无关联单条日志
                "operator": None,  # 无特定操作人
                "timestamp": None,  # 无特定时间
            })

    # ---------- 整体风险等级 ----------
    error_rate = (error_count / total) if total > 0 else 0  # 计算错误率
    if level_counter[CRITICAL] >= 3 or error_rate > 0.3:  # 严重 >= 3 或错误率 > 30%
        overall_risk = "critical"  # 整体风险:严重
    elif level_counter[CRITICAL] >= 1 or level_counter[MEDIUM] >= 5 or error_rate > 0.15:  # 有严重/较多中等/错误率偏高
        overall_risk = "high"  # 整体风险:高
    elif level_counter[MEDIUM] >= 1 or error_rate > 0.05:  # 有中等风险/错误率略高
        overall_risk = "medium"  # 整体风险:中
    else:
        overall_risk = "low"  # 整体风险:低

    # ---------- 模块分布 ----------
    module_breakdown = []  # 模块分布列表
    for mod, counter in sorted(module_level.items(), key=lambda x: sum(x[1].values()), reverse=True):  # 按总操作数降序
        module_breakdown.append({
            "module": mod,  # 模块名
            "critical": counter.get(CRITICAL, 0),  # 严重数
            "medium": counter.get(MEDIUM, 0),  # 中等数
            "low": counter.get(LOW, 0),  # 低等数
            "total": sum(counter.values()),  # 总数
        })

    # ---------- 时间序列 ----------
    timeline_list = []  # 时间序列列表
    for day, counter in sorted(timeline.items()):  # 按日期升序
        timeline_list.append({
            "date": day,  # 日期
            "critical": counter.get(CRITICAL, 0),  # 严重数
            "medium": counter.get(MEDIUM, 0),  # 中等数
            "low": counter.get(LOW, 0),  # 低等数
        })

    # ---------- 数据洞察 ----------
    top_module = max(module_counter, key=module_counter.get) if module_counter else "-"  # 高频模块
    top_operator = max(operator_counter, key=operator_counter.get) if operator_counter else "-"  # 高频操作人
    data_insights = [  # 数据洞察列表
        f"审计日志共 {total} 条,其中严重 {level_counter[CRITICAL]} 条、中等 {level_counter[MEDIUM]} 条、低等 {level_counter[LOW]} 条",  # 总量统计
        f"高频模块: {top_module}(共 {module_counter.get(top_module, 0)} 次操作)",  # 高频模块
        f"活跃操作人: {top_operator},共 {len(operator_counter)} 位管理员参与操作",  # 活跃操作人
        f"错误率: {error_rate:.1%}({error_count}/{total})",  # 错误率
    ]

    # ---------- 架构诊断 ----------
    architecture_diagnostics: list[str] = []  # 架构诊断列表
    if not settings.MYSQL_SLAVE_HOST and not settings.DATABASE_URL:  # 未配置从库
        architecture_diagnostics.append("未配置 MySQL 从库,建议启用读写分离以提升数据库性能与容灾能力")
    if settings.USE_FAKE_REDIS:  # 使用 fakeredis
        architecture_diagnostics.append("当前使用 fakeredis,生产环境请切换到真实 Redis 服务以保障缓存可靠性")
    if not settings.DEEPSEEK_API_KEY:  # 未配置 AI Key
        architecture_diagnostics.append("未配置 DEEPSEEK_API_KEY,AI 审计使用本地规则引擎,建议接入大模型以提升深度分析能力")
    if level_counter[CRITICAL] > 0:  # 存在严重风险
        architecture_diagnostics.append("检测到严重风险事件,建议立即排查并启用实时告警机制(邮件/Webhook)")

    # ---------- 修复建议 ----------
    recommendations: list[str] = []  # 修复建议列表
    if level_counter[CRITICAL] > 0:  # 有严重风险
        recommendations.append("【紧急】立即排查严重风险事件,重点检查删除用户/修改设置/越权访问相关操作")
    if level_counter[MEDIUM] > 0:  # 有中等风险
        recommendations.append("【重要】对中等风险操作增加二次确认与操作日志原因字段,便于事后追溯")
    if delete_count >= 5:  # 删除次数多
        recommendations.append("对高频删除操作增加软删除保护与回收站机制,避免误删数据")
    recommendations.append("定期归档审计日志(>90 天)并建立离线分析流水线")  # 通用建议
    recommendations.append("对关键模块(用户/设置)增加 IP 白名单与操作人原因字段")  # 通用建议
    recommendations.append("配置 DEEPSEEK_API_KEY 启用 AI 大模型深度审查,识别规则引擎难以覆盖的隐蔽风险")  # AI 建议

    # ---------- 摘要 ----------
    summary = (  # 生成分析摘要
        f"在选定时间范围内共分析 {total} 条审计日志。"
        f"风险分布:严重 {level_counter[CRITICAL]} 条、中等 {level_counter[MEDIUM]} 条、低等 {level_counter[LOW]} 条。"
        f"整体风险等级 {overall_risk},错误率 {error_rate:.1%}。"
        f"高频模块为 {top_module},高频操作人 {top_operator}。"
        f"分析引擎:本地规则引擎(共 {len(CRITICAL_RULES) + len(MEDIUM_RULES)} 条规则)。"
    )

    return {
        "summary": summary,  # 摘要
        "risk_level": overall_risk,  # 整体风险等级
        "issues": issues,  # 风险问题列表
        "recommendations": recommendations,  # 修复建议
        "data_insights": data_insights,  # 数据洞察
        "architecture_diagnostics": architecture_diagnostics,  # 架构诊断
        "engine": "rule",  # 使用的引擎(规则引擎)
        "ai_model": "",  # AI 模型名(规则引擎为空)
        "level_counts": {  # 各级别计数
            "critical": level_counter[CRITICAL],  # 严重数
            "medium": level_counter[MEDIUM],  # 中等数
            "low": level_counter[LOW],  # 低等数
        },
        "total_logs": total,  # 日志总数
        "module_breakdown": module_breakdown,  # 模块分布
        "timeline": timeline_list,  # 时间序列
    }


# ===========================================================================
# DeepSeek AI 大模型调用
# ===========================================================================
def _format_logs_for_ai(logs: list, max_chars: int = 12000) -> str:
    """将日志格式化为 AI 可读的文本摘要(控制长度避免超出 token 限制)"""
    lines = []  # 存储格式化后的日志行
    total_chars = 0  # 已用字符数
    for log in logs:  # 遍历日志
        line = (  # 格式化单条日志
            f"[{log.created_at}] id={log.id} 操作人={log.operator_username} "
            f"动作={log.action} 模块={log.module} 目标={log.target_type}#{log.target_id} "
            f"状态码={log.status_code} IP={log.ip}"
        )
        if total_chars + len(line) > max_chars:  # 超出最大字符限制
            lines.append(f"... (剩余 {len(logs) - len(lines)} 条日志省略)")  # 省略提示
            break  # 停止添加
        lines.append(line)  # 添加日志行
        total_chars += len(line)  # 累加字符数
    return "\n".join(lines)  # 返回拼接后的文本


def _build_ai_prompt(logs_text: str, focus: str, total: int, level_counts: dict) -> str:
    """构造给 AI 的提示词"""
    focus_desc = {  # 分析焦点描述映射
        "security": "重点从安全角度审查,识别越权、提权、数据泄露、暴力破解等威胁",  # 安全焦点
        "performance": "重点从性能角度分析,识别慢查询、资源瓶颈、异常流量",  # 性能焦点
        "all": "综合安全与性能两个维度进行全面审查",  # 综合焦点
    }.get(focus, "综合安全与性能")  # 默认综合

    return f"""你是资深的安全审计专家。请分析以下 {total} 条系统审计日志,{focus_desc}。

本地规则引擎的初步统计:严重 {level_counts['critical']} 条、中等 {level_counts['medium']} 条、低等 {level_counts['low']} 条。

审计日志:
{logs_text}

请按以下 JSON 格式输出分析结果(仅返回 JSON,不要其他内容):
{{
  "summary": "对日志整体情况的中文摘要(2-3 句话)",
  "risk_level": "low 或 medium 或 high 或 critical",
  "issues": [
    {{"type": "风险类型", "severity": "critical 或 medium 或 low", "message": "具体风险描述"}}
  ],
  "recommendations": ["修复建议1", "修复建议2"],
  "data_insights": ["数据洞察1", "数据洞察2"],
  "architecture_diagnostics": ["架构问题诊断1", "架构问题诊断2"]
}}

要求:
1. issues 中的 severity 必须使用 critical/medium/low 三种等级
2. 重点识别规则引擎可能遗漏的隐蔽风险模式(如时间序列异常、行为模式偏离)
3. recommendations 要具体可执行
4. 如果日志无明显风险,issues 返回空数组,risk_level 设为 low"""  # 返回完整提示词


async def call_deepseek_analysis(
    logs: list,  # 审计日志列表
    local_result: dict,  # 本地规则引擎分析结果
    focus: str = "security",  # 分析焦点
    ai_config: dict | None = None,  # AI 配置(为 None 时从 DB 加载)
) -> dict | None:
    """
    调用 DeepSeek API 进行深度审计分析
    :param ai_config: AI 配置(含 api_key, api_base, model, timeout);为 None 时从 DB 加载
    :return: 成功返回 dict,失败返回 None(由调用方回退到本地结果)
    """
    # ---------- 加载 AI 配置(优先从参数,回退到 DB,再回退到环境变量) ----------
    if ai_config is None:  # 未传入配置
        try:
            from app.services.site_settings import get_all_settings  # 延迟导入避免循环依赖
            settings_dict = await get_all_settings()  # 从 DB 获取站点设置
            ai_config = {  # 构建 AI 配置
                "api_key": settings_dict.get("ai_api_key", settings.DEEPSEEK_API_KEY or ""),  # API Key(DB优先)
                "api_base": settings_dict.get("ai_api_base", settings.DEEPSEEK_API_BASE),  # API 基础地址
                "model": settings_dict.get("ai_model", settings.DEEPSEEK_MODEL),  # 模型名
                "enabled": settings_dict.get("ai_enabled", "true") == "true",  # 是否启用
                "timeout": int(settings_dict.get("ai_timeout", str(settings.AI_AUDIT_TIMEOUT))),  # 超时时间
            }
        except Exception as e:
            logger.warning("加载 AI 配置失败,回退到环境变量: {}", e)  # 记录警告
            ai_config = {  # 回退到环境变量配置
                "api_key": settings.DEEPSEEK_API_KEY,  # API Key
                "api_base": settings.DEEPSEEK_API_BASE,  # API 基础地址
                "model": settings.DEEPSEEK_MODEL,  # 模型名
                "enabled": settings.AI_AUDIT_ENABLED,  # 是否启用
                "timeout": settings.AI_AUDIT_TIMEOUT,  # 超时时间
            }

    api_key = ai_config.get("api_key", "")  # 获取 API Key
    if not api_key:
        return None  # 无 API Key 则返回 None
    if not ai_config.get("enabled", True):
        return None  # AI 未启用则返回 None

    api_base = ai_config.get("api_base", settings.DEEPSEEK_API_BASE)  # API 基础地址
    model = ai_config.get("model", settings.DEEPSEEK_MODEL)  # 模型名
    timeout = ai_config.get("timeout", settings.AI_AUDIT_TIMEOUT)  # 超时时间

    # 【安全加固:SSRF 防护】调用前校验 api_base,防止内网/回环/元数据地址请求
    if is_internal_url(api_base):
        logger.warning(
            "AI 审计请求被 SSRF 防护阻断(api_base={}),回退到本地规则引擎",
            api_base,
        )
        return None  # 视作失败,由调用方回退到本地规则引擎(不抛异常,保障功能可用)

    total = len(logs)  # 日志总数
    if total == 0:
        return None  # 无日志则返回 None

    logs_text = _format_logs_for_ai(logs)  # 格式化日志为文本
    prompt = _build_ai_prompt(  # 构造 AI 提示词
        logs_text, focus, total, local_result["level_counts"]  # 传入日志文本、焦点、总数、等级计数
    )

    headers = {  # 请求头
        "Authorization": f"Bearer {api_key}",  # Bearer 认证
        "Content-Type": "application/json",  # JSON 内容类型
    }
    payload = {  # 请求体
        "model": model,  # 使用的模型
        "messages": [  # 对话消息
            {"role": "system", "content": "你是专业的安全审计 AI 助手,擅长分析系统日志并识别安全风险。"},  # 系统提示
            {"role": "user", "content": prompt},  # 用户提示(审计日志)
        ],
        "temperature": 0.3,  # 温度参数(低随机性)
        "max_tokens": 2000,  # 最大 token 数
        "response_format": {"type": "json_object"},  # 响应格式(JSON 对象)
    }

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:  # 创建异步 HTTP 客户端
            resp = await client.post(  # 发送 POST 请求到 AI API
                f"{api_base}/v1/chat/completions",  # API 端点
                headers=headers,  # 请求头
                json=payload,  # 请求体
            )
            resp.raise_for_status()  # 检查响应状态码(非 2xx 抛出异常)
            data = resp.json()  # 解析响应 JSON
            content = data["choices"][0]["message"]["content"]  # 提取 AI 返回的内容
            ai_result = json.loads(content)  # 解析 AI 返回的 JSON 结果

        # 合并:保留本地统计字段,使用 AI 的分析结论
        return {
            "summary": ai_result.get("summary", local_result["summary"]),  # 摘要(AI 优先)
            "risk_level": ai_result.get("risk_level", local_result["risk_level"]),  # 风险等级(AI 优先)
            "issues": ai_result.get("issues", local_result["issues"]),  # 问题列表(AI 优先)
            "recommendations": ai_result.get("recommendations", local_result["recommendations"]),  # 修复建议(AI 优先)
            "data_insights": ai_result.get("data_insights", local_result["data_insights"]),  # 数据洞察(AI 优先)
            "architecture_diagnostics": ai_result.get(  # 架构诊断(AI 优先)
                "architecture_diagnostics", local_result["architecture_diagnostics"]
            ),
            "engine": "ai",  # 使用的引擎(AI)
            "ai_model": model,  # AI 模型名
            # 统计字段保留本地结果(AI 不负责精确计数)
            "level_counts": local_result["level_counts"],  # 等级计数(保留本地)
            "total_logs": local_result["total_logs"],  # 日志总数(保留本地)
            "module_breakdown": local_result["module_breakdown"],  # 模块分布(保留本地)
            "timeline": local_result["timeline"],  # 时间序列(保留本地)
        }
    except httpx.TimeoutException:  # 超时异常
        logger.warning("DeepSeek API 调用超时({}s),回退到本地规则引擎", timeout)  # 记录警告
        return None  # 返回 None 触发回退
    except httpx.HTTPStatusError as e:  # HTTP 状态错误
        logger.warning("DeepSeek API 返回错误状态 {}: {}", e.response.status_code, e.response.text[:200])  # 记录警告
        return None  # 返回 None 触发回退
    except (json.JSONDecodeError, KeyError, IndexError) as e:  # JSON 解析或键错误
        logger.warning("DeepSeek API 响应解析失败: {}", e)  # 记录警告
        return None  # 返回 None 触发回退
    except Exception as e:  # 其他异常
        logger.warning("DeepSeek API 调用异常: {}", e)  # 记录警告
        return None  # 返回 None 触发回退


# ===========================================================================
# 统一入口
# ===========================================================================
async def analyze_audit_logs(
    logs: list,  # 审计日志列表(AuditLog ORM 对象)
    focus: str = "security",  # 分析焦点
    use_local_only: bool = False,  # 强制使用本地规则引擎
) -> dict:
    """
    审计日志分析统一入口
    :param logs: AuditLog ORM 对象列表
    :param focus: 分析焦点
    :param use_local_only: 强制使用本地规则引擎
    :return: 分析结果 dict(符合 AuditAIAnalysisResponse 结构)
    """
    # 1. 始终先运行本地规则引擎(提供统计数据)
    local_result = local_rule_analysis(logs, focus=focus)  # 执行本地规则分析

    # 2. 若强制使用本地,直接返回
    if use_local_only:
        logger.info("强制使用本地规则引擎(logs={})", len(logs))  # 记录日志
        return local_result  # 返回本地结果

    # 3. 从 DB 加载 AI 配置(优先 log_ai_system_ 审计专用配置,回退到 ai_ 通用配置,再回退到环境变量)
    try:
        from app.services.site_settings import get_all_settings  # 延迟导入避免循环依赖
        settings_dict = await get_all_settings()  # 获取站点设置

        # 优先使用审计日志专用 AI 配置 (log_ai_system_ 前缀)
        log_ai_enabled = settings_dict.get("log_ai_system_enabled", "").lower()
        log_ai_key = settings_dict.get("log_ai_system_api_key", "")
        log_ai_base = settings_dict.get("log_ai_system_api_base", "")
        log_ai_model = settings_dict.get("log_ai_system_model", "")
        log_ai_timeout = int(settings_dict.get("log_ai_system_timeout", "0") or "0")

        # 通用 AI 配置 (ai_ 前缀)
        ai_enabled = settings_dict.get("ai_enabled", "").lower()
        ai_key = settings_dict.get("ai_api_key", "")
        ai_base = settings_dict.get("ai_api_base", "")
        ai_model = settings_dict.get("ai_model", "")
        ai_timeout = int(settings_dict.get("ai_timeout", "0") or "0")

        # 决策:优先使用 log_ai_system_ 配置,如果启用且有 key
        if log_ai_enabled in ("true", "1", "yes") and log_ai_key:
            ai_enabled = True
            has_api_key = True
            ai_config_override = {
                "api_key": log_ai_key,
                "api_base": log_ai_base or settings.DEEPSEEK_API_BASE,
                "model": log_ai_model or settings.DEEPSEEK_MODEL,
                "enabled": True,
                "timeout": log_ai_timeout or settings.AI_AUDIT_TIMEOUT,
            }
        elif ai_enabled in ("true", "1", "yes") and ai_key:
            ai_enabled = True
            has_api_key = True
            ai_config_override = None  # 使用通用配置
        else:
            ai_enabled = (ai_enabled == "true") if ai_enabled else settings.AI_AUDIT_ENABLED
            has_api_key = bool(ai_key or settings.DEEPSEEK_API_KEY)
            ai_config_override = None
    except Exception as e:
        logger.warning("加载 AI 配置失败,使用环境变量: {}", e)  # 记录警告
        ai_enabled = settings.AI_AUDIT_ENABLED  # 回退到环境变量
        has_api_key = bool(settings.DEEPSEEK_API_KEY)  # 回退到环境变量

    # 4. 若启用 AI 且有 API Key,尝试调用 DeepSeek
    if ai_enabled and has_api_key:  # AI 已启用且有 Key
        ai_result = await call_deepseek_analysis(logs, local_result, focus=focus, ai_config=ai_config_override)  # 调用 AI 分析(传入DB配置)
        if ai_result is not None:  # AI 调用成功
            logger.info(
                "AI 审计分析完成(引擎=ai, logs={})",
                len(logs),
            )
            return ai_result  # 返回 AI 结果
        logger.info("AI 调用失败,回退到本地规则引擎")  # AI 失败,记录日志
    elif not has_api_key:  # 未配置 API Key
        logger.info("未配置 AI API Key,使用本地规则引擎(logs={})", len(logs))  # 记录日志
    else:  # AI 未启用
        logger.info("AI 审计未启用,使用本地规则引擎(logs={})", len(logs))  # 记录日志

    return local_result  # 返回本地规则引擎结果