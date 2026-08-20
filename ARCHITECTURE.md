# Anime Blog 项目架构文档

## 技术栈
- **后端**: Python 3.12 + FastAPI 0.141 + SQLAlchemy 2.0 + SQLite
- **前端**: React 19 + TypeScript 5.9 + Vite 8 + Tailwind CSS
- **数据库**: SQLite (开发) / MySQL 8.4 LTS (生产)
- **缓存**: Redis 7.4 (生产) / fakeredis (开发)
- **认证**: PyJWT + bcrypt(直接调用,不再依赖 passlib)
- **容器**: Docker Compose + Nginx 1.27 + Node 22 LTS

---

## 后端目录结构 (`backend/app/`)

```
app/
├── main.py                 # 应用入口:注册中间件、路由、生命周期
├── config.py               # 配置管理:环境变量、数据库连接、密钥等
├── database.py             # 数据库引擎:异步连接池、会话工厂
├── redis_client.py         # Redis 客户端:支持 fakeredis 回退
│
├── core/                   # 核心基础设施
│   ├── security.py         #   密码哈希(bcrypt)、JWT 令牌生成/校验
│   ├── rate_limit.py       #   接口限流(滑动窗口,基于 Redis)
│   └── cache.py            #   内存缓存(站点设置 30 秒缓存)
│
├── middleware/             # HTTP 中间件
│   ├── audit.py            #   审计日志中间件:记录写操作到 audit_logs
│   ├── auth_protection.py  #   认证保护:登录/注册限流、防爆破
│   ├── advanced_rate_limit.py # 高级限流(按端点分级)
│   ├── ai_security_guard.py #  AI 安全防护(恶意载荷拦截)
│   ├── security_headers.py #   安全响应头(基础)
│   ├── enhanced_security_headers.py # 增强安全响应头(CSP 等)
│   ├── error_sanitization.py #  错误信息脱敏(防泄露堆栈)
│   ├── sql_injection_detector.py # SQL 注入检测
│   └── xss_filter.py       #   XSS 过滤
│
├── models/                 # ORM 数据模型(SQLAlchemy)
│   ├── user.py             #   用户表(用户名/邮箱/密码/角色)
│   ├── post.py             #   文章表(标题/内容/作者/状态)
│   ├── comment.py          #   评论表(嵌套树状结构)
│   ├── category.py         #   分类表(多对多关联文章)
│   ├── tag.py              #   标签表(多对多关联文章)
│   ├── audit_log.py        #   审计日志(管理员写操作记录)
│   ├── login_log.py        #   登录日志(成功/失败均记录)
│   ├── security_log.py     #   安全日志(攻击/拦截记录)
│   ├── security_scan.py    #   安全扫描结果
│   ├── snapshot.py         #   站点快照
│   ├── site_setting.py     #   站点设置(键值对存储,含看板娘配置)
│   └── plugin.py           #   插件表(插件注册与配置)
│
├── schemas/                # API 数据校验模型(Pydantic)
│   ├── user.py             #   用户注册/登录/响应模型
│   ├── post.py             #   文章创建/更新/查询模型
│   ├── comment.py          #   评论创建/审核模型
│   ├── token.py            #   JWT 令牌响应/刷新请求模型
│   ├── admin.py            #   管理员操作/AI 配置/看板娘配置模型
│   ├── security.py         #   安全模块请求/响应模型
│   └── plugin.py           #   插件相关请求/响应模型
│
├── api/                    # API 路由处理层
│   ├── deps.py             #   依赖注入:获取当前用户/管理员
│   ├── auth.py             #   认证:注册/登录/刷新/登出
│   ├── posts.py            #   文章:CRUD + 发布/草稿切换
│   ├── comments.py         #   评论:创建/审核/删除
│   ├── categories.py       #   分类:CRUD
│   ├── tags.py             #   标签:CRUD
│   ├── upload.py           #   文件上传:图片处理
│   ├── admin.py            #   管理员:用户/审计/Redis/Nginx/DB/AI配置/看板娘配置
│   ├── security.py         #   安全管理:日志/扫描/引擎状态
│   ├── snapshot.py         #   站点快照:创建/恢复/列表
│   └── plugins.py          #   插件:管理端 + 公开端路由
│
├── services/               # 业务逻辑服务层
│   ├── ai_audit.py         #   AI 审计:调用大模型分析日志 + 本地规则引擎
│   ├── security_engine.py  #   安全引擎:限流规则/风险定性
│   ├── vulnerability_fixer.py # 漏洞修复建议
│   ├── snapshot_service.py #   快照服务:备份/恢复站点数据
│   ├── plugin_manager.py   #   插件管理:加载/注册/版本升级
│   ├── site_settings.py    #   站点设置:读取/缓存/失效(含看板娘配置)
│   ├── init_admin.py       #   初始化:创建默认管理员
│   └── views_sync.py       #   浏览量同步:定时任务回写
│
└── utils/                  # 工具函数
    ├── request.py          #   客户端 IP/User-Agent 解析
    └── pagination.py       #   分页参数解析 + 响应格式化
```

---

## 前端目录结构 (`frontend/src/`)

```
src/
├── main.tsx                # 应用入口:挂载 React、配置 React Query、Toast
├── App.tsx                 # 根组件:路由配置 + 认证初始化
├── vite-env.d.ts           # Vite 类型声明
│
├── store/                  # 全局状态管理(Zustand)
│   └── auth.ts             #   认证状态:token 存取/登录/登出/用户信息
│
├── api/                    # HTTP API 层(Axios 封装)
│   ├── client.ts           #   核心客户端:拦截器/401 自动刷新/错误提示
│   ├── auth.ts             #   认证 API:login/register/logout/getMe
│   ├── posts.ts            #   文章 API:CRUD + 搜索
│   ├── admin.ts            #   管理员 API:用户/审计/Redis/DB/Nginx/看板娘
│   ├── security.ts         #   安全 API:安全日志/扫描
│   └── plugins.ts          #   插件 API:列表/启停
│
├── lib/
│   └── utils.ts            # 通用工具函数(clsx 类名合并)
│
├── utils/
│   └── blockSerializer.ts  # 块编辑器序列化/反序列化
│
├── plugins/
│   └── PluginLoader.tsx    # 插件动态加载器(import.meta.glob)
│
├── components/             # 可复用组件
│   ├── ProtectedRoute.tsx #   路由守卫:未登录重定向/角色检查
│   ├── common/
│   │   └── Carousel.tsx   #   轮播图组件(箭头+圆点导航)
│   ├── layout/
│   │   ├── Layout.tsx     #   前台主布局(Header + Footer)
│   │   ├── Header.tsx     #   导航栏(Logo/菜单/搜索/用户)
│   │   └── Footer.tsx     #   页脚(版权/链接)
│   ├── effects/            #   视觉特效组件
│   │   ├── ParticleBackground.tsx # 星空粒子背景(视差/流星/银河)
│   │   ├── MikuCursor.tsx #   看板娘光标 + 跟随形象 + 点击气泡
│   │   └── ClickEffect.tsx #  点击涟漪 + 粒子爆裂特效
│   ├── editor/
│   │   ├── types.ts       #   编辑器类型定义
│   │   ├── blockRegistry.ts #  块类型注册表
│   │   ├── BlockEditor.tsx #   块编辑器主组件
│   │   └── BlockRenderer.tsx # 块渲染器
│   └── admin/
│       ├── AdminLayout.tsx #   管理后台布局
│       ├── AdminSidebar.tsx #  侧边栏导航
│       ├── DashboardGrid.tsx # 仪表盘网格(react-grid-layout)
│       └── widgets/        #   仪表盘小组件
│           ├── WidgetRegistry.ts
│           ├── ActiveUsersChart.tsx
│           ├── PostsGrowthChart.tsx
│           ├── TrendsChart.tsx
│           └── TopLikedPosts.tsx
│
├── pages/                  # 页面组件
│   ├── Home.tsx            #   首页(轮播图+文章列表)
│   ├── PostDetail.tsx      #   文章详情(正文+评论)
│   ├── Login.tsx           #   登录页
│   ├── Register.tsx        #   注册页
│   ├── Profile.tsx         #   个人资料
│   ├── About.tsx           #   关于页
│   ├── NotFound.tsx        #   404 页
│   ├── ChangePassword.tsx  #   密码修改(管理员自助)
│   └── admin/              #   管理后台页面
│       ├── Dashboard.tsx   #     仪表盘
│       ├── PostManager.tsx #     文章管理
│       ├── PostEditor.tsx  #     文章编辑器
│       ├── CategoryManager.tsx # 分类管理
│       ├── TagManager.tsx  #     标签管理
│       ├── UserManager.tsx #    用户管理
│       ├── LoginLogs.tsx   #     登录日志
│       ├── AuditLogs.tsx   #     审计日志 + AI 分析
│       ├── SystemLogs.tsx  #     系统日志
│       ├── SecurityManager.tsx # 安全管理(日志/扫描/引擎)
│       ├── DatabaseManager.tsx # 数据库管理
│       ├── NginxManager.tsx #    Nginx 管理
│       ├── RedisManager.tsx #   Redis 管理
│       ├── MediaManager.tsx #   媒体库管理
│       ├── SnapshotManager.tsx # 站点快照管理
│       ├── CursorMascotManager.tsx # 看板娘/光标配置
│       ├── Settings.tsx    #     站点设置
│       └── Plugins.tsx     #     插件管理
│
└── styles/
    └── global.css          #   全局样式
```

---

## 数据流

### 认证流程
```
前端 Login.tsx → api/auth.ts:login()
  → api/client.ts (Axios + 拦截器)
    → 后端 /api/auth/login (auth.py:login)
      → deps.py (get_current_admin)
      → core/security.py (verify_password, create_access_token)
      → models/user.py (User ORM)
      → 数据库 dev.db (SQLite)
      → 记录 login_logs (models/login_log.py)
      → 刷新令牌存入 Redis
    ← 返回 access_token + refresh_token
  → tokenStorage.set() (localStorage)
  → 跳转到首页
```

### 审计流程
```
后端请求 → middleware/audit.py ( AuditLogMiddleware )
  → 拦截写操作 (POST/PUT/PATCH/DELETE)
  → 记录操作者、模块、动作、状态码
  → 写入 audit_logs 表

前端 AuditLogs.tsx → api/admin.ts
  → GET /api/admin/audit-logs (admin.py)
  → 返回日志列表 + 风险等级
  → 调用 /api/admin/audit/analyze (AI 分析)
    → services/ai_audit.py
      → 本地规则引擎 (8 条预定义规则)
      → 或 AI 大模型 (DeepSeek API)
    → 返回分析报告 + 建议
```

### 插件系统
```
后端启动 → services/plugin_manager.py
  → 扫描 plugins/ 目录
  → 注册到 plugins 表

前端 PluginLoader.tsx
  → import.meta.glob 动态加载插件前端
  → 挂载到 AdminLayout 侧边栏

后端路由注册 → app/main.py
  → plugins.admin_router (受 requireAdmin 保护)
  → plugins.public_router (公开访问)
```

---

## 关键配置说明

| 配置 | 文件 | 说明 |
|------|------|------|
| 数据库连接 | `.env` → `config.py` | SQLite: `sqlite+aiosqlite:///./dev.db` |
| Redis | `.env` → `config.py` | 本地开发用 fakeredis |
| CORS | `config.py` | `BACKEND_CORS_ORIGINS` 数组 |
| JWT 密钥 | `.env` → `config.py` | 生产环境必须修改默认值 |
| bcrypt 版本 | `requirements.txt` | 固定 4.3.0(已迁移到直接使用 bcrypt,不再依赖 passlib) |
