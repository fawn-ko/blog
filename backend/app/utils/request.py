"""
请求工具函数 — Anime Blog

功能分类:
  - get_client_ip / get_user_agent: 客户端识别工具
  - is_internal_url / assert_external_url_safe: SSRF 防护(禁止请求内网/元数据地址)

被全局引用,与 app.core.security 权限体系、中间件和管理员 API 协同。
"""
import ipaddress  # IP 地址解析与网段判定
import socket  # DNS 解析(获取主机所有 A/AAAA 记录)
from urllib.parse import urlparse  # URL 解析

from fastapi import Request  # FastAPI 请求对象


def get_client_ip(request: Request) -> str:
    """从请求中提取客户端真实 IP(仅在请求来自可信代理时才信任 X-Forwarded-For)"""
    # 只有当直连客户端是可信的代理(本机/内网)时,才信任 X-Forwarded-For 头
    direct_ip = request.client.host if request.client else None
    if direct_ip:
        try:
            import ipaddress
            addr = ipaddress.ip_address(direct_ip)
            if addr.is_loopback or addr.is_private or addr.is_link_local:
                # 来自可信代理,取 X-Forwarded-For 首个 IP
                forwarded = request.headers.get("x-forwarded-for")
                if forwarded:
                    # 只取第一个 IP,过滤掉非法字符
                    first_ip = forwarded.split(",")[0].strip()
                    # 简单校验 IP 格式
                    try:
                        ipaddress.ip_address(first_ip.split(":")[0] if ":" in first_ip else first_ip)
                        return first_ip
                    except ValueError:
                        return direct_ip
                return direct_ip
        except (ValueError, TypeError):
            pass

    # 非可信代理:直接使用直连 IP,忽略 X-Forwarded-For(防止伪造)
    return direct_ip or "unknown"


def get_user_agent(request: Request, max_length: int = 500) -> str:
    """从请求中提取 User-Agent(截断至指定长度)"""
    ua = request.headers.get("user-agent", "")  # 获取 User-Agent 头
    return ua[:max_length] if ua else ""  # 截断到最大长度


# ======================================================================
# SSRF 防护(统一由所有发起对外 HTTP 请求的模块调用,如 ai_audit、admin、security、snapshot)
# ======================================================================
def is_internal_url(url: str) -> bool:
    """
    判断 URL 是否指向内网/回环/链路本地/元数据等危险地址(SSRF 黑名单校验)。

    策略:
      1. 仅允许 http / https 协议; gopher / file / dict / ftp 等一律拒绝;
      2. hostname 非空,不是 localhost / *.local / *.internal / metadata 等元数据域名;
      3. 将 hostname 解析为 IP 后,任一命中危险网段即拒绝(127/8、::1、10/8、172.16/12、
         192.168/16、169.254/16、0/8、100.64/10 CGNAT、fd00::/7 ULA、fe80::/10 链路本地,
         以及 is_loopback/is_link_local/is_multicast/is_unspecified/is_reserved/is_private)。
      4. 任何异常(URL 解析失败 / DNS 失败 / IP 解析失败) → 保守策略视为危险地址。

    :param url: 待检测 URL 字符串
    :return: True=内部/危险地址(应当阻断),False=外部/安全地址(允许请求)
    """
    if not isinstance(url, str) or not url.strip():
        return True  # 空 URL 视为危险,禁止请求
    try:
        parsed = urlparse(url)
    except Exception:
        return True
    # 1) 协议校验
    if parsed.scheme not in {"http", "https"}:
        return True
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        return True
    # 2) 元数据 / 回环域名黑名单
    if hostname in {"localhost", "metadata", "metadata.google.internal"} or \
       any(hostname.endswith(suf) for suf in (".localhost", ".local", ".internal")):
        return True

    def _check_ip(ip_str: str) -> bool:
        """单 IP 判定,命中黑名单返回 True(禁止)"""
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            return True  # IP 解析失败 → 禁止(保守策略)
        # Python 标准库命中的危险分类
        if ip.is_loopback or ip.is_link_local or ip.is_multicast or \
           ip.is_unspecified or ip.is_reserved or ip.is_private:
            return True
        # 补充标准库未覆盖的网段: 0.0.0.0/8、100.64.0.0/10(共享地址空间,可映射到本地服务)
        if isinstance(ip, ipaddress.IPv4Address):
            packed = int(ip)
            if (packed >> 24) == 0:  # 0.0.0.0/8
                return True
            if (packed & 0xffc00000) == 0x64400000:  # 100.64.0.0/10
                return True
        return False

    try:
        # 先尝试作为纯 IP 字符串直接校验
        try:
            ipaddress.ip_address(hostname)
            return _check_ip(hostname)
        except ValueError:
            pass  # 非 IP → 走 DNS 解析
        # DNS 解析所有 A/AAAA 记录,任一命中黑名单即禁止(防止 DNS 轮询 / 多记录绕过)
        try:
            infos = socket.getaddrinfo(hostname, None)
        except socket.gaierror:
            return True  # DNS 解析失败 → 禁止(保守策略,避免 DNS rebinding 首次安全后切换内网)
        for info in infos:
            ip_str = info[4][0]
            if _check_ip(ip_str):
                return True
        return False
    except Exception:
        return True  # 任何异常 → 保守禁止


def assert_external_url_safe(url: str, field_name: str = "URL") -> None:
    """
    SSRF 断言包装: 若 URL 命中内网/回环/元数据黑名单,抛出 400 HTTPException。
    供调用方直接使用(无需写 if raise 样板)。
    """
    from fastapi import HTTPException  # 延迟导入,避免 utils 层依赖 fastapi

    if is_internal_url(url):
        raise HTTPException(
            status_code=400,
            detail=f"{field_name} 非法: 不允许请求内网/回环/元数据地址或未知协议(SSRF 防护)"
        )