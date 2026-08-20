"""
操作审计中间件 — Anime Blog
自动记录所有写操作(POST/PUT/PATCH/DELETE)到 audit_logs 表
- 异步非阻塞: 日志写入用 asyncio.create_task,不延迟业务响应
- 不读请求体: detail 仅记查询参数,避免敏感信息泄露与流消费问题
- 操作人识别: 纯 JWT 解码(无 DB 查询),解码失败记为匿名
"""
import json  # JSON 序列化
import asyncio  # 异步 IO，用于创建后台任务

from starlette.middleware.base import BaseHTTPMiddleware  # Starlette 基础 HTTP 中间件
from loguru import logger  # 日志库

from app.core.security import decode_token  # JWT 令牌解码
from app.database import MasterSessionLocal  # 主库会话工厂（写操作用）
from app.models.audit_log import AuditLog  # 审计日志 ORM 模型
from app.utils.request import get_client_ip, get_user_agent  # 获取客户端 IP 和 User-Agent


# ---------- 动作映射 ----------
ACTION_MAP = {  # HTTP 方法 → 业务动作映射
    "POST": "CREATE",  # 新增
    "PUT": "UPDATE",  # 全量更新
    "PATCH": "UPDATE",  # 部分更新
    "DELETE": "DELETE",  # 删除
}

# ---------- 白名单(由 LoginLog 覆盖或非管理员操作,避免重复) ----------
WHITELIST_PATHS = {  # 不需要审计的 API 路径
    "/api/auth/login",  # 登录（由 LoginLog 单独记录）
    "/api/auth/refresh",  # 令牌刷新
    "/api/auth/logout",  # 登出
    "/api/auth/register",  # 注册
    "/api/upload",  # 上传由专门日志/审计模块处理,避免高频记录
}


# ---------- 路径解析: 返回 (module, target_type, target_id) ----------
def parse_path(path: str) -> tuple[str, str, str | None]:
    """解析 API 路径,识别操作模块、资源类型与目标ID"""
    # 去掉 /api/ 前缀
    p = path[5:] if path.startswith("/api/") else path  # 裁剪 API 前缀
    parts = [x for x in p.split("/") if x]  # 按斜杠分割并移除空段
    if not parts:
        return ("unknown", "Unknown", None)  # 空路径返回默认值

    # ---------- /api/admin/* 管理员路由 ----------
    if parts[0] == "admin" and len(parts) > 1:  # 管理员路由且有子路径
        module = parts[1]  # users / settings / login-logs / audit-logs
        type_map = {
            "users": "User",  # 用户管理
            "settings": "SiteSetting",  # 站点设置
            "login-logs": "LoginLog",  # 登录日志
            "audit-logs": "AuditLog",  # 审计日志
        }
        target_type = type_map.get(module, module.capitalize())  # 资源类型，未知则首字母大写
        target_id = parts[2] if len(parts) > 2 else None  # 资源 ID（可选）
        return (module, target_type, target_id)

    # ---------- /api/posts/{pid}/comments[/{cid}] 评论子资源 ----------
    if parts[0] == "posts" and len(parts) >= 3 and parts[2] == "comments":  # 评论子路由
        return ("comments", "Comment", parts[3] if len(parts) > 3 else None)

    # ---------- 常规模块 ----------
    module_map = {
        "posts": ("posts", "Post"),  # 文章
        "categories": ("categories", "Category"),  # 分类
        "tags": ("tags", "Tag"),  # 标签
        "comments": ("comments", "Comment"),  # 评论
        "auth": ("auth", "Auth"),  # 认证
    }
    if parts[0] in module_map:  # 命中已知模块
        module, target_type = module_map[parts[0]]  # 获取模块名和资源类型
        # 资源ID: 路径第二段(如 /api/posts/123 中的 123)
        target_id = parts[1] if len(parts) > 1 else None  # 资源 ID（可选）
        return (module, target_type, target_id)

    # ---------- 未知模块 ----------
    return (parts[0], parts[0].capitalize(), parts[1] if len(parts) > 1 else None)


# ---------- 操作人识别(纯 JWT 解码,无 DB 查询) ----------
def extract_operator(request) -> tuple[int | None, str]:
    """从 Authorization 头解码 JWT,返回 (user_id, username)"""
    auth = request.headers.get("authorization", "")  # 获取 Authorization 请求头
    if not auth.startswith("Bearer "):  # 非 Bearer Token
        return (None, "anonymous")  # 返回匿名用户
    token = auth[7:]  # 截取 Token 字符串（去掉 "Bearer " 前缀）
    payload = decode_token(token)  # 解码 JWT
    if payload is None or payload.get("type") != "access":  # 解码失败或非 access 令牌
        return (None, "anonymous")  # 返回匿名用户
    sub = payload.get("sub")  # 获取主题（用户 ID）
    username = payload.get("username") or (f"user#{sub}" if sub else "anonymous")  # 用户名
    user_id = int(sub) if sub else None  # 用户 ID（转换为整数）
    return (user_id, username)


class AuditLogMiddleware(BaseHTTPMiddleware):
    """操作审计中间件: 记录所有写操作"""

    async def dispatch(self, request, call_next):
        method = request.method  # 获取 HTTP 方法
        path = request.url.path  # 获取请求路径

        # ---------- 只拦写操作且 /api/ 开头 ----------
        if method not in ACTION_MAP or not path.startswith("/api/"):  # 非写操作或非 API 路径
            return await call_next(request)  # 直接放行

        # ---------- 白名单放行 ----------
        if path in WHITELIST_PATHS:  # 在白名单中的路径
            return await call_next(request)  # 直接放行

        # ---------- 执行业务请求 ----------
        response = await call_next(request)  # 执行业务逻辑并获取响应

        # ---------- 异步记录审计日志(不阻塞响应) ----------
        asyncio.create_task(self._record_audit(request, response, method, path))  # 后台异步写入
        return response  # 返回响应（不等待日志写入完成）

    async def _record_audit(self, request, response, method: str, path: str):
        """异步写入审计日志(失败仅 warning,不影响业务)"""
        try:
            # 操作人识别
            operator_id, operator_username = extract_operator(request)  # 提取操作人信息
            # 模块/动作识别
            module, target_type, target_id = parse_path(path)  # 解析路径获取模块信息
            action = ACTION_MAP[method]  # 根据 HTTP 方法获取业务动作
            # detail: 仅查询参数(不读请求体,避免敏感信息与流消费)
            detail = json.dumps(  # 序列化查询参数为 JSON
                {"query_params": dict(request.query_params)},  # 仅记录 URL 查询参数
                ensure_ascii=False,  # 保留中文
            )
            ip = get_client_ip(request)  # 获取客户端 IP
            ua = get_user_agent(request)  # 获取 User-Agent

            log = AuditLog(  # 构建审计日志记录
                operator_id=operator_id,  # 操作人 ID
                operator_username=operator_username,  # 操作人用户名
                action=action,  # 业务动作（CREATE/UPDATE/DELETE）
                module=module,  # 操作模块
                target_type=target_type,  # 目标资源类型
                target_id=target_id,  # 目标资源 ID
                detail=detail,  # 操作详情（查询参数）
                ip=ip,  # 客户端 IP
                user_agent=ua,  # User-Agent
                status_code=response.status_code,  # 响应状态码
            )
            async with MasterSessionLocal() as session:  # 获取主库会话
                session.add(log)  # 添加日志记录
                await session.commit()  # 提交事务
            logger.debug(
                "审计日志已记录: {} {} module={} action={} operator={} status={}",
                method, path, module, action, operator_username, response.status_code,
            )
        except Exception as e:
            logger.warning("审计日志写入失败: {} (path={})", e, path)  # 写入失败仅警告
