# Anime Blog 部署指南

> 本文档涵盖从零到生产的完整部署流程，包括 SSL 证书、Nginx 负载均衡、Redis 高可用、MySQL 主从、备份恢复与监控。

---

## 目录

1. [环境准备](#1-环境准备)
2. [SSL 证书申请（acme.sh 自动续期）](#2-ssl-证书申请acmesh-自动续期)
3. [生产环境一键部署](#3-生产环境一键部署)
4. [扩缩容](#4-扩缩容)
5. [备份与恢复](#5-备份与恢复)
6. [监控](#6-监控)
7. [故障排查](#7-故障排查)
8. [Windows 本地 Docker 验证](#8-windows-本地-docker-验证)

---

## 1. 环境准备

### 1.1 系统要求

| 组件 | 最低版本 | 推荐 |
|------|---------|------|
| OS | Linux (Ubuntu 22.04 / CentOS 8+) | Ubuntu 24.04 LTS |
| Docker | 24.0+ | 27.0+ |
| Docker Compose | v2.20+ | v2.29+ |
| 内存 | 2GB | 4GB+ |
| 磁盘 | 20GB | 50GB+ (含 MySQL 数据) |
| 域名 | 已备案 | 已备案 + DNS 解析 |

### 1.1.1 技术栈版本(2026-08 更新)

| 组件 | 版本 | 说明 |
|------|------|------|
| Python | 3.12-slim | 后端运行时 |
| Node.js | 22-alpine LTS | 前端构建 |
| MySQL | 8.4 LTS | 长期支持版(支持到2032年) |
| Redis | 7.4-alpine | 稳定版 |
| Nginx | 1.27-alpine | 主线稳定版 |
| FastAPI | 0.141.1 | 异步 Web 框架 |
| React | 19.2.8 | 前端 UI |
| Vite | 8.2.1 | 构建工具(基于 rolldown) |

### 1.2 安装 Docker

```bash
# Ubuntu/Debian
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
# 重新登录使 docker 组生效

# 验证
docker --version
docker compose version
```

### 1.3 克隆项目

```bash
git clone <your-repo-url> /opt/anime-blog
cd /opt/anime-blog
```

### 1.4 配置环境变量

```bash
cp .env.example .env
```

编辑 `.env`，**必须修改**以下项：

```bash
# 生成 JWT 密钥(64位十六进制)
openssl rand -hex 32
# 将输出填入 JWT_SECRET_KEY=

# 修改所有密码(将 REPLACE_WITH_*_PASSWORD 占位符替换为强密码)
MYSQL_PASSWORD=YourStrongPassword_2026
MYSQL_ROOT_PASSWORD=YourStrongRootPassword_2026
REDIS_PASSWORD=YourRedisPassword_2026
ADMIN_PASSWORD=YourAdminPassword_2026

# 修改域名
BACKEND_CORS_ORIGINS=["https://blog.yourdomain.com"]
```

> ⚠️ **安全警告**：生产环境必须修改所有默认密码，`JWT_SECRET_KEY` 必须为随机值。

---

## 2. SSL 证书申请（acme.sh 自动续期）

### 2.1 安装 acme.sh

```bash
curl https://get.acme.sh | sh
source ~/.bashrc
```

### 2.2 申请 Let's Encrypt 证书

**方式一：DNS 验证（推荐，支持泛域名）**

```bash
# 以 Cloudflare DNS 为例(需先导出 API Token)
export CF_Token="your_cloudflare_api_token"
export CF_Zone_ID="your_zone_id"

# 申请证书
acme.sh --issue --dns dns_cf -d blog.yourdomain.com -d www.yourdomain.com
```

**方式二：HTTP 验证（需先启动 Nginx）**

```bash
# 先用 HTTP 模式启动 Nginx(不启 SSL)
docker compose -f docker-compose.prod.yml up -d nginx

# 申请证书
acme.sh --issue -d blog.yourdomain.com --webroot /opt/anime-blog/nginx/ssl/
```

### 2.3 安装证书到 Nginx

```bash
# 创建证书目录
mkdir -p nginx/ssl

# 安装证书(自动重载 Nginx)
acme.sh --install-cert -d blog.yourdomain.com \
    --key-file       nginx/ssl/privkey.pem \
    --fullchain-file nginx/ssl/fullchain.pem \
    --reloadcmd      "docker exec blog-nginx nginx -s reload"
```

### 2.4 启用 SSL 配置

```bash
# 用 SSL 配置替换默认配置
cp nginx/conf.d/ssl.example.conf nginx/conf.d/blog.conf
# 编辑 blog.conf,将 blog.example.com 替换为实际域名
sed -i 's/blog.example.com/blog.yourdomain.com/g' nginx/conf.d/blog.conf

# 移除默认的 HTTP 配置(避免冲突)
mv nginx/conf.d/default.conf nginx/conf.d/default.conf.bak

# 重载 Nginx
docker exec blog-nginx nginx -s reload
```

acme.sh 会自动续期（默认 60 天），续期后自动重载 Nginx。

---

## 3. 生产环境一键部署

### 3.1 启动全部服务

```bash
# 构建并启动(首次约 5-10 分钟)
docker compose -f docker-compose.prod.yml up -d --build

# 查看启动状态
docker compose -f docker-compose.prod.yml ps

# 等待所有服务健康
docker compose -f docker-compose.prod.yml logs -f
```

### 3.2 验证部署

```bash
# 1. 健康检查
curl http://localhost/health
# 期望输出: ok

# 2. 后端健康检查
curl http://localhost/health/backend
# 期望输出: {"status":"healthy"}

# 3. 前端渲染
curl -I http://localhost/
# 期望: HTTP/1.1 200 OK

# 4. API 可用性
curl http://localhost/api/posts
# 期望: {"items":[],"total":0,...}

# 5. 管理员登录
curl -X POST http://localhost/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"username":"admin","password":"YourAdminPassword_2026"}'
# 期望: {"access_token":"...","refresh_token":"..."}
```

### 3.3 数据库迁移（生产环境）

首次部署或版本升级时，需执行 Alembic 迁移：

```bash
# 进入后端容器执行迁移
docker exec -it blog-backend-1 alembic upgrade head

# 查看当前版本
docker exec -it blog-backend-1 alembic current
```

> 开发模式（`AUTO_CREATE_TABLES=true`）会自动建表，生产环境必须用 Alembic 迁移。

---

## 4. 扩缩容

### 4.1 扩展后端实例

编辑 `docker-compose.prod.yml`，添加更多后端实例：

```yaml
  backend-3:
    build: ./backend
    container_name: blog-backend-3
    restart: always
    env_file: .env
    environment:
      - MYSQL_HOST=mysql-master
      - MYSQL_SLAVE_HOST=mysql-slave
      - REDIS_HOST=redis
      - APP_ENV=production
    volumes:
      - uploads:/app/uploads
    depends_on:
      mysql-master:
        condition: service_healthy
      redis:
        condition: service_healthy
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
    networks:
      - blog-network
```

在 `nginx/nginx.conf` 的 upstream 中添加：

```nginx
upstream backend_api {
    least_conn;
    server backend-1:8000 max_fails=3 fail_timeout=30s;
    server backend-2:8000 max_fails=3 fail_timeout=30s;
    server backend-3:8000 max_fails=3 fail_timeout=30s;   # 新增
    proxy_next_upstream error timeout http_502 http_503 http_504;
    keepalive 32;
}
```

```bash
# 启动新实例 + 重载 Nginx
docker compose -f docker-compose.prod.yml up -d backend-3
docker exec blog-nginx nginx -s reload
```

### 4.2 MySQL 读写分离

当前架构已支持读写分离：
- **写操作** → `mysql-master`（主库）
- **读操作** → `mysql-slave`（从库，通过 `MYSQL_SLAVE_HOST` 配置）

从库自动同步主库数据（binlog 复制），详见 `mysql/slave.cnf`。

### 4.3 Redis 高可用（Sentinel 哨兵）

取消 `docker-compose.prod.yml` 中 `redis-slave` 和 `redis-sentinel-*` 的注释：

```bash
# 1. 编辑 sentinel.conf,将 master IP 改为容器名
#    sentinel monitor blog-redis redis 6379 2
sed -i 's/192.168.1.100/redis/g' redis/sentinel.conf

# 2. 启动全部 Redis 服务
docker compose -f docker-compose.prod.yml up -d redis-slave redis-sentinel-1 redis-sentinel-2 redis-sentinel-3

# 3. 后端需改造为 Sentinel 模式(使用 redis-py 的 Sentinel 客户端)
#    见: https://redis-py.readthedocs.io/en/stable/connections.html#sentinel-client
```

---

## 5. 备份与恢复

### 5.1 MySQL 备份

**手动备份（mysqldump）：**

```bash
# 全量备份(含建表语句 + 数据)
docker exec blog-mysql-master \
    mysqldump -u root -p${MYSQL_ROOT_PASSWORD} \
    --single-transaction --routines --triggers \
    anime_blog > backups/anime_blog_$(date +%Y%m%d_%H%M%S).sql

# 压缩备份
docker exec blog-mysql-master \
    mysqldump -u root -p${MYSQL_ROOT_PASSWORD} \
    --single-transaction anime_blog | gzip > \
    backups/anime_blog_$(date +%Y%m%d_%H%M%S).sql.gz
```

**自动备份（crontab）：**

```bash
# 编辑 crontab
crontab -e

# 每天凌晨 3 点自动备份
0 3 * * * docker exec blog-mysql-master mysqldump -u root -pYOUR_PASSWORD --single-transaction anime_blog | gzip > /opt/anime-blog/anime-blog-fullstack/backups/anime_blog_$(date +\%Y\%m\%d).sql.gz

# 每周清理 7 天前的备份
0 4 * * * find /opt/anime-blog/anime-blog-fullstack/backups -name "*.sql.gz" -mtime +7 -delete
```

### 5.2 MySQL 恢复

```bash
# 恢复全量备份
gunzip < backups/anime_blog_20260805_030000.sql.gz | \
    docker exec -i blog-mysql-master \
    mysql -u root -p${MYSQL_ROOT_PASSWORD} anime_blog
```

### 5.3 基于时间点恢复（binlog）

```bash
# 1. 查看可用 binlog
docker exec blog-mysql-master mysql -u root -p${MYSQL_ROOT_PASSWORD} -e "SHOW BINLOG EVENTS"

# 2. 导出指定时间段的 binlog
docker exec blog-mysql-master \
    mysqlbinlog --start-datetime="2026-08-05 10:00:00" \
                --stop-datetime="2026-08-05 11:00:00" \
    /var/lib/mysql/mysql-bin.000123 > /tmp/binlog_restore.sql

# 3. 执行恢复
docker exec -i blog-mysql-master \
    mysql -u root -p${MYSQL_ROOT_PASSWORD} < /tmp/binlog_restore.sql
```

### 5.4 Redis 备份

```bash
# 触发 RDB 快照
docker exec blog-redis redis-cli -a ${REDIS_PASSWORD} BGSAVE

# 复制 RDB 文件
docker cp blog-redis:/data/dump.rdb backups/redis_$(date +%Y%m%d).rdb
```

### 5.5 上传文件备份

```bash
# 备份上传目录
docker cp blog-backend-1:/app/uploads backups/uploads_$(date +%Y%m%d).tar.gz
```

---

## 6. 监控

### 6.1 健康检查端点

| 端点 | 说明 | 用途 |
|------|------|------|
| `GET /health` | Nginx 健康 | Docker healthcheck |
| `GET /health/backend` | 后端健康（代理到 `/api/health`） | 外部监控 |
| `GET /api/posts` | API 可用性 | 烟雾测试 |

### 6.2 日志收集

```bash
# 查看所有服务日志
docker compose -f docker-compose.prod.yml logs -f

# 查看特定服务日志
docker compose -f docker-compose.prod.yml logs -f backend-1
docker compose -f docker-compose.prod.yml logs -f nginx

# Nginx 访问日志(含响应时间 rt)
tail -f nginx/logs/access.log

# 后端应用日志(loguru 格式,含 IP/操作人/缓存命中)
docker compose -f docker-compose.prod.yml logs -f backend-1 | grep -E "(INFO|WARNING|ERROR)"
```

### 6.3 容器资源监控

```bash
# 实时资源占用
docker stats

# 查看特定容器
docker stats blog-backend-1 blog-mysql-master blog-redis
```

### 6.4 审计与登录日志

在管理后台查看：
- **登录日志**：`/admin/login-logs` — 所有登录尝试（含 IP/UA/成功失败）
- **审计日志**：`/admin/audit-logs` — 所有管理员写操作（含操作人/模块/状态码）
- **仪表盘**：`/admin` — 活跃用户/文章增长/点赞榜/评论登录趋势

---

## 7. 故障排查

### 7.1 服务无法启动

```bash
# 查看启动失败的容器
docker compose -f docker-compose.prod.yml ps -a

# 查看失败容器日志
docker compose -f docker-compose.prod.yml logs --tail=100 backend-1
```

**常见原因**：
- `.env` 中密码含特殊字符（`$`/`!`/`#`）→ 用单引号包裹或转义
- `JWT_SECRET_KEY` 未修改 → 生成随机值
- `BACKEND_CORS_ORIGINS` 格式错误 → 必须为 JSON 数组 `["https://..."]`
- bcrypt 版本冲突 → 项目已迁移到直接使用 bcrypt(无需 passlib),`requirements.txt` 中固定 `bcrypt==4.3.0`

### 7.2 502 Bad Gateway

```bash
# 1. 检查后端是否健康
curl http://localhost/health/backend

# 2. 检查后端容器状态
docker compose -f docker-compose.prod.yml ps backend-1 backend-2

# 3. 查看后端日志
docker compose -f docker-compose.prod.yml logs --tail=50 backend-1
```

**常见原因**：
- 后端未启动完成（等待 10-30 秒）
- 数据库连接失败（检查 MySQL 容器是否健康）
- Redis 连接失败（检查 Redis 容器 + 密码配置）

### 7.3 数据库连接失败

```bash
# 检查 MySQL 容器
docker exec blog-mysql-master mysql -u root -p${MYSQL_ROOT_PASSWORD} -e "SELECT 1"

# 检查从库同步状态(MySQL 8.4 使用 SHOW REPLICA STATUS,旧版 SHOW SLAVE STATUS 已弃用)
docker exec blog-mysql-slave mysql -u root -p${MYSQL_ROOT_PASSWORD} -e "SHOW REPLICA STATUS\G"
# 关注: Replica_IO_Running: Yes / Replica_SQL_Running: Yes
```

### 7.4 Redis 连接失败

```bash
# 检查 Redis
docker exec blog-redis redis-cli -a ${REDIS_PASSWORD} ping
# 期望: PONG

# 检查密码配置
docker exec blog-redis redis-cli -a ${REDIS_PASSWORD} CONFIG GET requirepass
```

### 7.5 前端白屏

```bash
# 1. 检查前端构建产物
docker exec blog-nginx ls /usr/share/nginx/html/

# 2. 检查浏览器控制台(F12)
#    常见: CSP 阻止、API 404、CORS 错误

# 3. 检查 Nginx 日志
docker exec blog-nginx tail -f /var/log/nginx/error.log
```

### 7.6 限流触发（429 Too Many Requests）

```bash
# Nginx 限流日志
docker exec blog-nginx tail -f /var/log/nginx/error.log | grep "limiting"

# 调整限流(编辑 nginx.conf)
# limit_req_zone $binary_remote_addr zone=api:10m rate=20r/s;  ← 调大 rate
```

---

## 8. Windows 本地 Docker 验证

> 此栈使用 SQLite + fakeredis，不启动 MySQL/Redis 真实实例，适合在 Windows Docker Desktop 上快速验证全栈功能。

### 8.1 准备

```powershell
# 确认 Docker Desktop 已启动
docker --version
docker compose version

# 进入项目目录
cd <你的项目路径>

# 创建本地环境变量
Copy-Item .env.local.example .env.local
```

编辑 `.env.local`，修改 `JWT_SECRET_KEY` 为任意值（本地验证无需强密码）。

### 8.2 启动

```powershell
# 构建并启动(首次约 3-5 分钟)
docker compose -f docker-compose.local.yml --env-file .env.local up -d --build

# 查看启动状态
docker compose -f docker-compose.local.yml ps

# 等待后端健康
docker compose -f docker-compose.local.yml logs -f backend
# 看到 "🎉 启动完成,监听端口 8000" 表示成功
```

### 8.3 验证

```powershell
# 1. 健康检查
curl http://localhost/health
# 期望: ok

# 2. 浏览器访问
# 打开 http://localhost
# 应看到 Anime Blog 首页

# 3. 管理员登录
# 点击右上角"登录"
# 用户名: admin
# 密码: (在 .env.local 的 ADMIN_PASSWORD 中)

# 4. 管理后台
# 登录后点击头像 → 管理后台
# 或直接访问 http://localhost/admin
```

### 8.4 测试全流程

1. **写文章**：管理后台 → 写文章 → 填写标题/内容 → 发布
2. **评论**：打开文章 → 发表评论
3. **审计日志**：管理后台 → 审计日志 → 应看到刚才的创建/评论操作
4. **登录日志**：管理后台 → 登录日志 → 应看到登录记录（含 IP/时间）
5. **仪表盘**：管理后台 → 仪表盘 → 应看到活跃用户/文章增长等图表
6. **站点设置**：管理后台 → 站点设置 → 修改 site_name → 前台 Header 应更新

### 8.5 停止与清理

```powershell
# 停止服务(保留数据)
docker compose -f docker-compose.local.yml down

# 停止并删除数据(完全清理)
docker compose -f docker-compose.local.yml down -v
```

### 8.6 常见问题

**Q: `docker compose` 命令找不到**
A: 安装 Docker Desktop 4.0+，或安装 Docker Compose v2 插件。

**Q: 端口 80 被占用**
A: 修改 `docker-compose.local.yml` 中 nginx 的端口映射（如 `"8080:80"`），访问 `http://localhost:8080`。

**Q: 后端启动报 `bcrypt` 错误**
A: 项目已迁移到直接使用 bcrypt(不再依赖 passlib)。确认 `backend/requirements.txt` 中 `bcrypt==4.3.0`,且未安装 passlib。

**Q: 前端构建失败（npm install 超时）**
A: Dockerfile 已配置国内镜像源（npmmirror.com），如仍超时，检查网络或配置代理。

---

## 附录：架构图

```
                    ┌─────────────┐
                    │   用户浏览器  │
                    └──────┬──────┘
                           │ HTTPS
                    ┌──────▼──────┐
                    │    Nginx    │  负载均衡 + SSL + 静态资源缓存
                    │  (80/443)   │
                    └──┬───┬───┬──┘
           ┌───────────┘   │   └───────────┐
           │               │               │
    ┌──────▼──────┐ ┌──────▼──────┐ ┌──────▼──────┐
    │  backend-1  │ │  backend-2  │ │  backend-3  │  FastAPI 多实例
    │  (uvicorn)  │ │  (uvicorn)  │ │  (uvicorn)  │
    └──────┬──────┘ └──────┬──────┘ └──────┬──────┘
           │               │               │
           ├───────────────┼───────────────┤
           │               │               │
    ┌──────▼──────┐ ┌──────▼──────┐
    │ MySQL Master│ │ MySQL Slave │  读写分离
    │   (写)      │←│   (读)      │  binlog 同步
    └─────────────┘ └─────────────┘
           │
    ┌──────▼──────┐
    │    Redis    │  缓存 + 限流 + 会话
    │  (主从+哨兵) │
    └─────────────┘
```
