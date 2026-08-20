# 🌸 Anime Blog Fullstack — 二次元开源博客系统

> 一个基于 **React + FastAPI + MySQL + Redis + Nginx** 的二次元风格全栈博客系统，集成看板娘、缓存加速、数据备份与高可用冗余方案。

---

## 一、项目简介

本项目是一个开源的二次元风格博客系统，前后端分离架构，具备完整的文章管理、评论互动、用户系统、看板娘虚拟形象、后台管理等功能，并针对**访问速度、数据安全、服务可用性**做了完整的基础设施设计。

### 核心特性

| 模块 | 能力 |
|------|------|
| 🎨 前端 | React 19 + TypeScript 5.9 + Vite 8 + TailwindCSS，二次元 UI，响应式 |
| ⚡ 后端 | Python 3.12 + FastAPI 0.141，异步高性能，自动 OpenAPI 文档 |
| 💾 数据库 | MySQL 8.4 LTS，主从复制 + 定时备份 |
| 🚀 缓存 | Redis 7.4，热点数据缓存 + 会话 + 限流 |
| 🌐 代理 | Nginx 1.27，反向代理 + 静态资源 + 负载均衡 + HTTPS |
| 🐱 看板娘 | 二次元形象 + 自定义光标,后台在线配置图片/尺寸/偏移 |
| 🛡️ 安全 | PyJWT + bcrypt + RefreshToken + RBAC + CSRF + 限流 + AI 审计 |
| 🤖 AI 审计 | DeepSeek/OpenAI 大模型日志安全审查 + 本地规则引擎回退 |
| 📦 部署 | Docker Compose 一键编排,Node 22 LTS 构建，支持扩缩容 |

---

## 二、技术架构

### 2.1 整体架构图

```
                            ┌─────────────────────────────────┐
                            │          用户浏览器              │
                            │      React SPA + 看板娘特效      │
                            └───────────────┬─────────────────┘
                                            │ HTTPS
                                  ┌─────────▼─────────┐
                                  │   Nginx (80/443)  │  ← 负载均衡 / SSL终端 / 静态资源
                                  │   反向代理 + 缓存  │
                                  └─────┬────────┬────┘
                        ┌──────────────┘        └──────────────┐
                        ▼                                      ▼
              ┌──────────────────┐                   ┌──────────────────┐
              │  FastAPI 后端集群 │                   │  前端静态资源     │
              │  (多实例 8001-N)  │                   │  (Nginx 直接托管) │
              └────────┬─────────┘                   └──────────────────┘
                       │
          ┌────────────┼────────────┐
          ▼            ▼            ▼
   ┌────────────┐ ┌─────────┐ ┌──────────────┐
   │ MySQL 主库  │ │  Redis  │ │  对象存储    │
   │  (3306)    │ │ (6379)  │ │ (图片/附件)  │
   └─────┬──────┘ └─────────┘ └──────────────┘
         │ 主从复制
   ┌─────▼──────┐
   │ MySQL 从库  │  ← 读写分离 / 灾备
   └────────────┘
```

### 2.2 请求流转逻辑

```
1. 用户访问 → Nginx(443) SSL终端 → 判断静态/动态
2. 静态资源(HTML/CSS/JS/图片) → Nginx 直接返回(gzip+缓存)
3. 动态API(/api/*) → Nginx upstream 负载均衡 → FastAPI 实例
4. FastAPI 处理:
   a. 限流中间件(Redis token bucket) → 超限返回 429
   b. JWT 鉴权依赖 → 解析 access_token
   c. 查询缓存(Redis) → 命中直接返回
   d. 未命中 → 查询 MySQL(读走从库,写走主库)
   e. 写入缓存 + 返回响应
5. 看板娘 → 前端特效组件(MikuCursor) + 后端 /api/admin/public/cursor-mascot 配置接口
```

---

## 三、目录结构

```
anime-blog-fullstack/
├── README.md                     # 本文档
├── docker-compose.yml            # 开发环境编排
├── docker-compose.prod.yml       # 生产环境编排(含主从/多实例)
├── docker-compose.local.yml      # 本地开发编排(SQLite+fakeredis)
├── .env.example                  # 环境变量模板
├── Makefile                      # 常用命令快捷方式
│
├── backend/                      # 🐍 FastAPI 后端
│   ├── Dockerfile
│   ├── requirements.txt          # 生产依赖
│   ├── requirements-dev.txt      # 测试依赖(pytest/fakeredis/aiosqlite)
│   ├── requirements-local.txt    # 本地开发依赖
│   ├── alembic.ini               # 数据库迁移配置
│   ├── alembic/                  # 迁移脚本
│   ├── pytest.ini                # 测试配置
│   └── app/
│       ├── main.py               # 应用入口 + 中间件注册
│       ├── config.py             # 配置管理(pydantic-settings)
│       ├── database.py           # MySQL 异步连接池(读写分离)
│       ├── redis_client.py       # Redis 连接
│       ├── models/               # SQLAlchemy ORM 模型
│       ├── schemas/              # Pydantic 请求/响应模型
│       ├── api/                  # 路由层(按业务划分)
│       ├── core/                 # 安全/缓存/限流
│       ├── services/             # 业务逻辑层(含 AI 审计服务)
│       └── utils/                # 工具函数
│
├── frontend/                     # ⚛️ React 前端
│   ├── Dockerfile
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── index.html
│   └── src/
│       ├── main.tsx              # 入口
│       ├── App.tsx               # 路由配置
│       ├── api/                  # Axios 请求封装(类型安全)
│       ├── components/           # 可复用组件(admin/common/editor/layout/effects)
│       ├── pages/                # 页面(含 admin/ 管理后台)
│       ├── plugins/              # 插件加载器
│       ├── store/                # Zustand 状态管理
│       └── styles/               # 全局样式
│
├── plugins/                      # 🔌 插件目录
│   └── hello-widget/             # 示例插件
│
├── docs/                         # 📖 文档
│   └── PLUGIN_DEVELOPMENT.md     # 插件开发指南
│
├── nginx/                        # 🌐 Nginx 配置
│   ├── nginx.conf                # 主配置
│   └── conf.d/                   # 站点配置
│
├── mysql/                        # 💾 MySQL 配置
│   ├── my.cnf / master.cnf / slave.cnf  # 性能调优
│   └── init/init.sql             # 初始化数据库和账号
│
├── redis/                        # 🚀 Redis 配置
│   ├── redis.conf                # 持久化 + 内存策略
│   └── sentinel.conf             # 哨兵模式配置
│
└── scripts/                      # 🔧 运维脚本
    ├── backup.sh                 # 数据库定时备份
    ├── restore.sh                # 数据恢复
    ├── healthcheck.sh            # 健康检查
    ├── deploy.sh                 # 部署脚本(Linux)
    └── deploy.ps1                # 部署脚本(Windows)
```

---

## 四、实现逻辑详解

### 4.1 后端分层架构

```
API层(api/)      → 接收请求,参数校验,调用Service,返回响应
   ↓
Service层(services/) → 业务逻辑,组合多个Model操作,事务控制
   ↓
Model层(models/)  → SQLAlchemy ORM,定义表结构和关系
   ↓
Database(database.py) → 异步连接池(AIOMySQL),读写分离
```

**关键设计：**
- **读写分离**：`Depends(get_db)` 走从库读，`Depends(get_master_db)` 走主库写
- **缓存策略**：文章列表/详情缓存到 Redis，TTL 10 分钟，发布/更新时主动失效
- **异步全链路**：FastAPI + AIOMySQL + aioredis，单实例可承 5k+ QPS

### 4.2 认证与安全

```
登录流程:
1. POST /api/auth/login {username, password}
2. 后端校验密码(bcrypt) → 生成 access_token(30min) + refresh_token(7d)
3. refresh_token 存入 Redis(绑定用户IP/UA指纹)
4. 返回 token → 前端存入 httpOnly Cookie(防 XSS)

请求鉴权:
1. 前端请求携带 Authorization: Bearer <access_token>
2. 后端 get_current_user 依赖解析 JWT → 查询用户
3. token 过期 → 前端用 refresh_token 调 /api/auth/refresh 续期
4. refresh_token 失效 → 重新登录

安全措施:
- 密码 bcrypt 哈希(成本因子 12)
- JWT 使用 HS256,密钥环境变量注入
- 登录限流:5次/15分钟(防爆破)
- 注册限流:3次/小时(防批量)
- CORS 白名单 + CSRF 双重提交 Cookie
- SQL 注入:ORM 参数化查询
- XSS:前端 DOMPurify 净化评论内容
```

### 4.3 缓存设计

| 缓存键 | 内容 | TTL | 失效时机 |
|--------|------|-----|----------|
| `posts:list:{page}` | 文章列表 | 10min | 发布/删除文章 |
| `post:detail:{id}` | 文章详情 | 30min | 更新/删除文章 |
| `post:views:{id}` | 浏览量(计数器) | 永久 | 每10分钟回写DB |
| `user:session:{uid}` | 会话信息 | 7d | 登出/改密 |
| `rate:login:{ip}` | 登录限流 | 15min | 滑动窗口 |
| `hot:posts` | 热门文章 | 1h | 定时任务刷新 |

### 4.4 高可用与冗余方案

```
┌─────────────── 服务器宕机冗余 ───────────────┐
│
│ 1. FastAPI 多实例 + Nginx 负载均衡(least_conn)
│    → 单实例崩溃自动剔除,流量转移到健康实例
│    → 健康检查: /health 接口,间隔5s,失败3次摘除
│
│ 2. MySQL 主从复制 + MHA 故障转移
│    → 主库写,从库读,主库宕机自动提升从库为主
│    → 数据同步:半同步复制(至少1个从库确认)
│
│ 3. Redis 哨兵模式(Sentinel) + AOF持久化
│    → 主节点宕机自动选举从节点
│    → AOF + RDB 双持久化,最多丢1秒数据
│
│ 4. Nginx Keepalived 双机热备(VIP漂移)
│    → 主Nginx宕机,VIP自动漂移到备机
│
└──────────────────────────────────────────────┘

┌─────────────── 数据备份方案 ───────────────┐
│
│ 1. MySQL 定时备份(crontab):
│    - 每日 03:00 全量备份(mysqldump)
│    - 每小时 增量备份(binlog)
│    - 保留:7天日备 + 4周周备 + 12月月备
│
│ 2. 备份文件上传对象存储(异地容灾):
│    - 本地保留最近7天
│    - 7天前上传至 OSS/S3
│
│ 3. 备份完整性校验:
│    - 自动解压校验 + 定期恢复演练
│
└──────────────────────────────────────────────┘

┌─────────────── 访问加速方案 ───────────────┐
│
│ 1. Nginx 层:
│    - gzip 压缩(文本类,level 6)
│    - 静态资源强缓存(Cache-Control: max-age=31536000)
│    - HTTP/2 多路复用
│    - Brotli 压缩(优于gzip)
│
│ 2. Redis 层:
│    - 热点数据缓存(文章列表/详情)
│    - 浏览量异步累计(避免频繁写DB)
│
│ 3. 前端层:
│    - Vite 构建 + 代码分割(lazy loading)
│    - 图片懒加载 + WebP 格式
│    - CDN 加速静态资源(生产环境)
│    - Service Worker 离线缓存(PWA)
│
│ 4. 数据库层:
│    - 索引优化(联合索引 + 覆盖索引)
│    - 慢查询监控(>1s记录)
│    - 连接池复用
│
└──────────────────────────────────────────────┘
```

---

## 五、快速开始

### 5.1 环境要求

- Docker 24+ & Docker Compose v2
- Node.js 22 LTS+（前端开发）
- Python 3.12+（后端开发）

### 5.2 一键启动（Docker）

```bash
# 1. 复制环境变量
cp .env.example .env

# 2. 启动所有服务
docker compose up -d

# 3. 初始化数据库
docker compose exec backend python -m alembic upgrade head

# 4. 创建管理员
docker compose exec backend python -m app.services.init_admin

# 访问 http://localhost
# API 文档 http://localhost/api/docs
```

### 5.3 管理员初始账号

首次启动并通过 `init_admin` 创建管理员后，使用以下默认账号登录后台（`http://localhost/admin`）：

| 项目 | 默认值 | 来源 |
|------|--------|------|
| 用户名 | `admin` | `.env` 中 `ADMIN_USERNAME` |
| 密码 | `.env` 中 `ADMIN_PASSWORD` 字段值 | `.env` 中 `ADMIN_PASSWORD`（占位符,务必在 `cp .env.example .env` 后立即修改） |
| 邮箱 | `.env` 中 `ADMIN_EMAIL` 字段值 | `.env` 中 `ADMIN_EMAIL` |

> ⚠️ **安全提示**：`.env.example` 中的所有密码仅作占位示例,真实部署前**必须**逐项替换为强随机值:
> - `MYSQL_PASSWORD` / `MYSQL_ROOT_PASSWORD` / `REDIS_PASSWORD` / `MYSQL_SLAVE_PASSWORD`
> - `JWT_SECRET_KEY` (建议 `openssl rand -hex 32` 生成)
> - `ADMIN_PASSWORD` (后端在 `APP_ENV=production` 下会强制校验,弱密码/默认密码将直接拒绝启动)
>
> 修改方式见 `.env.example` 注释与 `deploy.md`。也可在管理后台「用户 → 修改密码」中修改管理员密码(需提供原密码验证)。

### 5.4 本地开发

```bash
# 后端
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 前端
cd frontend
npm install
npm run dev
```

### 5.5 运行测试

后端使用 pytest + pytest-asyncio，测试数据库用 SQLite 内存引擎，Redis 用 fakeredis 模拟，**无需任何外部服务**即可运行。

```bash
cd backend

# 安装测试依赖(含 pytest/aiosqlite/fakeredis)
pip install -r requirements-dev.txt

# 运行全部测试(含覆盖率报告)
pytest

# 运行单个测试文件
pytest tests/test_auth.py

# 运行单个测试类/方法
pytest tests/test_posts.py::TestCreatePost::test_create_post_success

# 只看覆盖率(不跑测试细节)
pytest --tb=no -q
```

测试覆盖率报告生成在 `backend/htmlcov/index.html`。

#### 测试架构说明

| 文件 | 覆盖范围 | 测试数 |
|------|----------|--------|
| `conftest.py` | 测试夹具: SQLite内存DB / fakeredis / HTTP客户端 / 用户令牌 | — |
| `test_security.py` | 密码哈希 / JWT生成与解码 / 令牌篡改检测 | 15 |
| `test_auth.py` | 注册/登录/刷新/登出/获取用户 / 权限/重复校验 | 19 |
| `test_posts.py` | 文章列表/详情/创建/更新/删除 / 分页/草稿隔离/缓存 | 24 |
| `test_comments.py` | 评论列表/发表/删除/回复 / XSS净化/所有权 | 16 |
| `test_categories.py` | 分类与标签 CRUD / 管理员权限 / 唯一性 | 16 |
| `test_database.py` | ORM 模型直接操作 / 级联删除/多对多关系 | 14 |

**测试隔离策略：**
- 每个测试函数独立创建/销毁数据库表（`scope="function"`）
- Redis 数据在每个测试后 `flushall()` 清空
- 数据库依赖通过 `app.dependency_overrides` 覆盖为测试会话
- Redis 通过 `monkeypatch` 全链路 mock 为 fakeredis

---

## 六、管理后台功能

| 模块 | 功能说明 |
|------|----------|
| 📊 仪表盘 | 可视化数据看板,支持拖拽布局,插件扩展 |
| 📝 文章管理 | Markdown 富文本编辑,草稿/发布,分类标签 |
| 👤 用户管理 | 用户 CRUD,角色管理,密码重置(改自己密码需原密码验证) |
| 📜 审计日志 | 三级风险定性(严重/中等/低等),可视化图表,AI 智能分析 |
| 🤖 AI 大模型 | 配置 DeepSeek/OpenAI API Key,在线测试连接,启用/禁用 |
| 💾 数据库管理 | 主备状态监控,手动主备切换 |
| 🌐 Nginx 管理 | 状态监控,重载/重启操作 |
| 🚀 Redis 管理 | 缓存状态,键值浏览,一键清空 |
| 🐱 看板娘配置 | 自定义光标/看板娘图片上传,尺寸与偏移设置,启用/禁用 |
| 🔌 插件系统 | 动态加载,仪表盘扩展,插槽渲染 |

### AI 审计引擎

- **双引擎架构**: AI 大模型(优先) + 本地规则引擎(回退)
- **风险定性规则**:
  - 🔴 **严重**: 删除用户/重置设置/5xx错误/403越权尝试
  - 🟡 **中等**: 修改用户角色/删除内容/4xx错误/敏感时段操作
  - 🟢 **低等**: 正常创建/更新/2xx成功响应
- **可视化**: 风险等级饼图 + 模块堆叠柱状图 + 时间序列趋势
- **AI 诊断**: 架构问题诊断 + 修复建议 + 数据洞察
- **配置方式**: 环境变量 `DEEPSEEK_API_KEY` 或管理后台在线配置(数据库存储)

---

## 七、API 概览

| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| POST | /api/auth/register | 用户注册 | 否 |
| POST | /api/auth/login | 用户登录 | 否 |
| POST | /api/auth/refresh | 刷新令牌 | 否 |
| GET | /api/posts | 文章列表(分页) | 否 |
| GET | /api/posts/{slug} | 文章详情 | 否 |
| POST | /api/posts | 创建文章 | 管理员 |
| PUT | /api/posts/{id} | 更新文章 | 管理员 |
| DELETE | /api/posts/{id} | 删除文章 | 管理员 |
| GET | /api/posts/{id}/comments | 评论列表 | 否 |
| POST | /api/posts/{id}/comments | 发表评论 | 是 |
| GET | /api/categories | 分类列表 | 否 |
| GET | /api/tags | 标签列表 | 否 |
| POST | /api/upload | 上传图片 | 是 |
| GET | /api/admin/public/cursor-mascot | 看板娘公开配置 | 否 |
| GET | /health | 健康检查 | 否 |

---
## 八、License

MIT License — 自由使用、修改、分发。

网站相关密码：手册查看或配置