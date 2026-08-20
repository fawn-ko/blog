"""
文件上传路由 — Anime Blog
图片上传,支持格式校验、大小限制、缩略图生成
"""
import io  # 字节流处理
import os  # 操作系统接口
import re  # 正则表达式
import uuid  # UUID 生成
from datetime import datetime  # 日期时间处理

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File  # 路由、依赖、异常、上传文件、文件
from PIL import Image  # 图像处理库
from pathlib import Path  # 路径处理

from app.config import settings  # 应用配置
from app.api.deps import get_current_user  # 当前用户依赖
from app.models.user import User  # 用户数据模型

router = APIRouter(prefix="/upload", tags=["上传"])

# 允许的图片格式(已移除 svg — SVG 为 XML 格式,可内嵌 <script> 造成存储型 XSS)
ALLOWED_TYPES = {  # 允许的 MIME 类型(严格限制位图,禁止 SVG/HTML 等矢量或脚本化格式)
    "image/jpeg", "image/png", "image/gif", "image/webp",
}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}  # 允许的文件扩展名(与 MIME 白名单对齐)
ALLOWED_MAGIC_BYTES = {  # 允许的文件魔数头(用于实际内容校验)
    ".jpg": [b'\xff\xd8\xff'],  # JPEG 头
    ".jpeg": [b'\xff\xd8\xff'],  # JPEG 头
    ".png": [b'\x89PNG\r\n\x1a\n'],  # PNG 头
    ".gif": [b'GIF87a', b'GIF89a'],  # GIF 头
    ".webp": [b'RIFF'],  # WebP 头(需额外校验)
}

# 危险文件名模式(路径遍历/控制字符)
_DANGEROUS_FILENAME_PATTERN = re.compile(r'[\\/:*?"<>|\x00-\x1f]')


@router.post("/image")
async def upload_image(
    file: UploadFile = File(..., description="图片文件"),  # 上传的图片文件
    current_user: User = Depends(get_current_user),  # 当前登录用户
):
    """
    上传图片
    - 需登录
    - 支持 jpg/png/gif/webp
    - 最大 10MB
    - 自动生成缩略图
    """
    # 【安全校验 1】文件名路径遍历检测
    original_name = file.filename or ""
    if _DANGEROUS_FILENAME_PATTERN.search(original_name) or ".." in original_name:
        raise HTTPException(status_code=400, detail="文件名包含非法字符或路径遍历风险")

    # 【安全校验 2】MIME 类型白名单
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail="不支持的文件格式")  # 抛出 400

    # 读取文件内容
    content = await file.read()  # 读取文件内容
    max_size = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024  # 转换为字节
    if len(content) > max_size:
        raise HTTPException(status_code=400, detail=f"文件大小超过 {settings.MAX_UPLOAD_SIZE_MB}MB")  # 抛出 400

    # 【安全校验 3】文件扩展名校验(仅取最后一个扩展名,防双重扩展)
    ext = Path(original_name).suffix.lower()  # 获取最后一个扩展名
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="文件扩展名不被允许")  # 抛出 400

    # 【安全校验 4】魔数头校验(实际内容校验,防 MIME 欺骗)
    magic_valid = False
    if ext in ALLOWED_MAGIC_BYTES:
        for magic in ALLOWED_MAGIC_BYTES[ext]:
            if content[:len(magic)] == magic:
                magic_valid = True
                break
        # WebP 需额外校验: RIFF....WEBP
        if ext == ".webp" and magic_valid:
            if content[8:12] != b'WEBP':
                magic_valid = False
    if not magic_valid:
        raise HTTPException(status_code=400, detail="文件内容与扩展名不匹配,可能存在安全风险")

    # 【安全校验 5】PIL 解析验证(尝试用 PIL 打开,能打开说明是合法图片)
    try:
        img_verify = Image.open(io.BytesIO(content))
        img_verify.verify()
    except Exception:
        raise HTTPException(status_code=400, detail="文件无法解析为有效图片")

    # 生成存储路径: uploads/YYYY/MM/uuid.ext
    now = datetime.now()  # 获取当前时间
    relative_dir = f"{now.year}/{now.month:02d}"  # 年月目录
    upload_dir = Path(settings.UPLOAD_DIR) / relative_dir  # 拼接上传目录
    upload_dir.mkdir(parents=True, exist_ok=True)  # 创建目录

    filename = f"{uuid.uuid4().hex}{ext}"  # 生成唯一文件名
    filepath = upload_dir / filename  # 拼接完整路径

    # 写入文件
    with open(filepath, "wb") as f:  # 以二进制写入
        f.write(content)  # 写入文件内容

    # 生成缩略图(仅对静态图有效)
    thumbnail_url = None  # 缩略图 URL
    try:
        img = Image.open(filepath)  # 打开图片
        img.thumbnail((400, 400))  # 缩略图最大 400x400
        thumb_name = f"thumb_{filename}"  # 缩略图文件名
        img.save(upload_dir / thumb_name, quality=85)  # 保存缩略图
        thumbnail_url = f"/uploads/{relative_dir}/{thumb_name}"  # 构造缩略图 URL
    except (OSError, ValueError) as e:
        # 【错误处理改进】捕获具体异常并记录日志(便于排查),而非静默 pass
        # 失败原因通常是动态图(GIF/WebP)不能直接 PIL 处理;此情况不影响原图使用
        logger.warning("缩略图生成失败(可忽略): filename={} error={}", filename, str(e))

    # 返回访问 URL
    url = f"/uploads/{relative_dir}/{filename}"  # 构造文件 URL

    return {
        "url": url,  # 文件 URL
        "thumbnail_url": thumbnail_url,  # 缩略图 URL
        "filename": filename,  # 文件名
        "size": len(content),  # 文件大小
    }
