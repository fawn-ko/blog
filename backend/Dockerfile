# ===========================================================================
# FastAPI 后端 Dockerfile — Anime Blog
# 多阶段构建: 减小最终镜像体积
# 基础镜像: Python 3.12-slim(稳定且性能优化,与最新 FastAPI/Pydantic 兼容)
# ===========================================================================

# ---------- 第一阶段: 依赖安装 ----------
FROM python:3.12-slim AS builder

# 设置工作目录
WORKDIR /app

# 设置 Python 环境变量(不生成 pyc,实时输出日志)
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# 安装系统依赖(MySQL 客户端编译需要)
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    default-libmysqlclient-dev \
    pkg-config \
    && rm -rf /var/lib/apt/lists/*

# 先复制依赖文件(利用 Docker 缓存层)
COPY requirements.txt .

# 安装依赖到指定目录(便于多阶段复制)
RUN pip install --no-cache-dir --user -r requirements.txt

# ---------- 第二阶段: 运行环境 ----------
FROM python:3.12-slim

WORKDIR /app

# 安装运行时依赖(MySQL 客户端运行库)
RUN apt-get update && apt-get install -y --no-install-recommends \
    default-libmysqlclient-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

# 从 builder 复制已安装的 Python 依赖
COPY --from=builder /root/.local /root/.local

# 确保 Python 能找到用户安装的包
ENV PATH=/root/.local/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# 复制项目代码
COPY . .

# 创建上传目录
RUN mkdir -p /app/uploads

# 暴露端口
EXPOSE 8000

# 健康检查(每30秒检查一次,使用 curl 替代 python 内置 urllib 更稳定)
HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=15s \
    CMD curl -fsS http://localhost:8000/health || exit 1

# 启动命令(生产环境用 gunicorn 管理 uvicorn worker)
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
