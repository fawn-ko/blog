# Anime Blog 部署操作清单

> 直接照着做，每步完成后打 ✅。完整说明见 [deploy.md](deploy.md)。

---

## ☐ 阶段 1：环境准备（约 15 分钟）

### 1.1 服务器准备

- [ ] 准备一台 Linux 服务器（Ubuntu 22.04 推荐，≥2GB 内存）
- [ ] 域名已解析到服务器 IP（A 记录）
- [ ] 开放端口：80（HTTP）、443（HTTPS）、22（SSH）

### 1.2 安装 Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
# 退出重新登录
docker --version          # ✅ 确认输出版本号
docker compose version    # ✅ 确认输出 v2.x
```

### 1.3 拉取项目

```bash
git clone <your-repo-url> /opt/anime-blog
cd /opt/anime-blog
```

---

## ☐ 阶段 2：配置环境变量（约 5 分钟）

```bash
cp .env.example .env
```

编辑 `.env`，**逐项修改**：

- [ ] `JWT_SECRET_KEY` → 执行 `openssl rand -hex 32` 填入
- [ ] `MYSQL_PASSWORD` → 改为强密码（≥16位含大小写数字）
- [ ] `MYSQL_ROOT_PASSWORD` → 改为强密码
- [ ] `REDIS_PASSWORD` → 改为强密码
- [ ] `ADMIN_PASSWORD` → 改为强密码
- [ ] `BACKEND_CORS_ORIGINS` → 改为 `["https://你的域名"]`
- [ ] 确认文件中**无** `REPLACE_WITH_` 或 `ChangeMe` 占位符字样

```bash
grep -E "REPLACE_WITH_|ChangeMe" .env        # ✅ 应无输出
```

---

## ☐ 阶段 3：SSL 证书申请（约 10 分钟）

### 3.1 安装 acme.sh

```bash
curl https://get.acme.sh | sh
source ~/.bashrc
```

### 3.2 DNS 验证方式申请（推荐）

```bash
# Cloudflare 为例（需 API Token）
export CF_Token="你的CF_API_Token"
export CF_Zone_ID="你的Zone_ID"

acme.sh --issue --dns dns_cf -d blog.yourdomain.com
# ✅ 确认输出 "Cert success!"
```

### 3.3 安装证书到 Nginx

```bash
mkdir -p nginx/ssl

acme.sh --install-cert -d blog.yourdomain.com \
    --key-file       nginx/ssl/privkey.pem \
    --fullchain-file nginx/ssl/fullchain.pem \
    --reloadcmd      "docker exec blog-nginx nginx -s reload"
# ✅ 确认证书文件已生成
ls -la nginx/ssl/
# fullchain.pem  privkey.pem
```

### 3.4 启用 SSL 配置

```bash
# 用 SSL 配置替换默认配置
cp nginx/conf.d/ssl.example.conf nginx/conf.d/blog.conf
sed -i 's/blog.example.com/blog.你的域名.com/g' nginx/conf.d/blog.conf

# 备份默认 HTTP 配置（避免冲突）
mv nginx/conf.d/default.conf nginx/conf.d/default.conf.bak
```

- [ ] 确认 `nginx/conf.d/blog.conf` 中 `server_name` 为你的域名
- [ ] 确认 `nginx/ssl/` 下有 `fullchain.pem` 和 `privkey.pem`

---

## ☐ 阶段 4：一键部署（约 5-10 分钟）

### 4.1 赋予脚本执行权限

```bash
chmod +x scripts/deploy.sh
```

### 4.2 启动全部服务

```bash
./scripts/deploy.sh
```

脚本会自动完成：
1. ✅ 检查 Docker 环境
2. ✅ 校验 .env 密码
3. ✅ 构建并启动所有容器
4. ✅ 等待健康检查通过
5. ✅ 验证端点可达性
6. ✅ 显示服务状态

### 4.3 验证部署

- [ ] `curl https://你的域名/health` → 输出 `ok`
- [ ] `curl https://你的域名/health/backend` → 输出 `{"status":"healthy"}`
- [ ] 浏览器打开 `https://你的域名` → 看到首页
- [ ] 浏览器打开 `https://你的域名/admin` → 跳转登录页
- [ ] 用 admin / 你设置的密码登录 → 进入仪表盘
- [ ] 仪表盘显示 4 个可视化图表
- [ ] 浏览器地址栏显示 🔒 锁标志（SSL 生效）

---

## ☐ 阶段 5：数据库迁移（首次部署必做）

```bash
docker exec -it blog-backend-1 alembic upgrade head
# ✅ 确认输出 "Running upgrade" 无报错
```

---

## ☐ 阶段 6：设置自动备份（约 5 分钟）

```bash
mkdir -p backups
crontab -e
```

添加以下定时任务：

```cron
# 每天凌晨3点备份MySQL
0 3 * * * docker exec blog-mysql-master mysqldump -u root -p你的ROOT密码 --single-transaction anime_blog | gzip > /opt/anime-blog/anime-blog-fullstack/backups/db_$(date +\%Y\%m\%d).sql.gz
# 每周清理7天前备份
0 4 * * * find /opt/anime-blog/anime-blog-fullstack/backups -name "*.sql.gz" -mtime +7 -delete
```

- [ ] `crontab -l` 确认定时任务已添加

---

## ☐ 阶段 7：域名绑定最终确认

- [ ] DNS A 记录：`blog` → 服务器 IP（TTL 600s）
- [ ] `dig blog.yourdomain.com` → 返回服务器 IP
- [ ] Nginx `server_name` 与 DNS 记录一致
- [ ] `BACKEND_CORS_ORIGINS` 包含 `https://blog.yourdomain.com`
- [ ] 浏览器访问 `https://blog.yourdomain.com` 正常
- [ ] HSTS 生效（浏览器开发者工具 → Network → 响应头含 `Strict-Transport-Security`）

---

## 🚀 常用运维命令速查

| 操作 | 命令 |
|------|------|
| 查看状态 | `./scripts/deploy.sh --status` |
| 查看日志 | `./scripts/deploy.sh --logs` |
| 停止服务 | `./scripts/deploy.sh --down` |
| 重启单个服务 | `docker compose -f docker-compose.prod.yml restart backend-1` |
| 重载 Nginx 配置 | `docker exec blog-nginx nginx -s reload` |
| 进入 MySQL | `docker exec -it blog-mysql-master mysql -u root -p` |
| 进入 Redis | `docker exec -it blog-redis redis-cli -a 你的REDIS密码` |
| 手动备份 | `docker exec blog-mysql-master mysqldump -u root -p密码 --single-transaction anime_blog > backups/manual.sql` |
| 续期证书 | 自动（acme.sh 默认60天续期），手动：`acme.sh --renew -d blog.yourdomain.com` |

---

## 🖥️ Windows 本地验证

如果要在 Windows 上用 Docker Desktop 验证：

```powershell
# 1. 安装 Docker Desktop: https://www.docker.com/products/docker-desktop/
# 2. 启动 Docker Desktop,等待右下角图标变绿

# 3. 进入项目目录
cd <你的项目路径>

# 4. 创建本地环境变量
Copy-Item .env.local.example .env.local

# 5. 一键启动(自动构建+健康检查)
.\scripts\deploy.ps1 -Mode local

# 6. 访问
# 前台: http://localhost
# 后台: http://localhost/admin (admin / .env.local 中的密码)

# 7. 停止
.\scripts\deploy.ps1 -Mode local -Action down
```

---

## ❓ 故障速查

| 症状 | 排查 | 解决 |
|------|------|------|
| 502 Bad Gateway | `docker compose logs backend-1` | 后端未就绪，等 30s；或 MySQL/Redis 未启动 |
| 登录返回 500 | `docker compose logs backend-1 \| grep ERROR` | bcrypt 版本冲突,确认 `bcrypt==4.3.0`(项目已迁移到直接使用 bcrypt,不依赖 passlib) |
| 前端白屏 | F12 控制台 | 检查 API 404 或 CORS 配置 |
| SSL 不生效 | `docker exec blog-nginx nginx -t` | 证书路径错误或 `blog.conf` 未启用 |
| 429 限流 | `docker exec blog-nginx tail /var/log/nginx/error.log` | 调大 `nginx.conf` 中 `limit_req_zone` 的 rate |
| MySQL 连接失败 | `docker exec blog-mysql-master mysql -u root -p -e "SELECT 1"` | 检查密码、网络、磁盘空间 |
