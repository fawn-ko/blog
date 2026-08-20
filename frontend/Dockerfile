# ===========================================================================
# React 前端 Dockerfile — 多阶段构建
# 第一阶段: 构建静态资源(Node 22 LTS + Vite 8)
# 第二阶段: Nginx 1.27 托管
# ===========================================================================

# ---------- 第一阶段: 构建 ----------
FROM node:22-alpine AS builder

WORKDIR /app

# 复制依赖文件
COPY package*.json ./

# 安装依赖(使用国内镜像加速,可选)
RUN npm install --registry=https://registry.npmmirror.com

# 复制源码
COPY . .

# 构建参数: API 基础路径
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

# 构建生产包(Vite 8 输出到 dist/)
RUN npm run build

# ---------- 第二阶段: Nginx 运行 ----------
FROM nginx:1.27-alpine

# 复制自定义 Nginx 配置(SPA 路由回退 + 静态资源缓存 + 安全头)
RUN echo 'server { \
    listen 80; \
    server_name _; \
    root /usr/share/nginx/html; \
    index index.html; \
    # 安全响应头 \
    add_header X-Frame-Options "SAMEORIGIN" always; \
    add_header X-Content-Type-Options "nosniff" always; \
    add_header Referrer-Policy "strict-origin-when-cross-origin" always; \
    # SPA 路由回退 \
    location / { \
        try_files $uri $uri/ /index.html; \
    } \
    # 静态资源强缓存(1年,immutable) \
    location ~* \.(?:js|css|png|jpg|jpeg|gif|ico|svg|woff2?|eot|ttf)$ { \
        expires 1y; \
        add_header Cache-Control "public, immutable"; \
        access_log off; \
    } \
}' > /etc/nginx/conf.d/default.conf

# 复制构建产物
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
