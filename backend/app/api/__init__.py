"""
API 路由层包 — Anime Blog

文件功能描述:
    本包为 FastAPI 应用的表现层(路由层),汇总所有业务模块的 APIRouter。
    子模块包括:auth(认证)、posts(文章)、comments(评论)、categories(分类)、
    tags(标签)、upload(上传)、admin(管理后台)、plugins(插件)。
    各路由由 main.py 统一以 /api 前缀挂载到应用上。

依赖关系:
    - 本包内各子模块 import app.api.deps 中的依赖注入函数(get_current_user/get_current_admin)
    - 各子模块依赖 app.models(数据模型)、app.schemas(响应模型)、app.services(业务服务)、
      app.core(安全/缓存/限流)、app.database(会话)、app.redis_client(Redis 客户端)
    - 被 main.py 导入并以 /api 前缀挂载

架构作用:
    表现层:接收 HTTP 请求 → 调用 service/schema/model → 返回 JSON。
    仅负责参数校验、调用服务层、组装响应,不直接持有业务状态。
"""
