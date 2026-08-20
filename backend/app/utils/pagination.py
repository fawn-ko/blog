"""
分页工具 — 计算分页偏移量与总页数
"""
import math  # 数学运算


def calc_offset(page: int, page_size: int) -> int:
    """计算 SQL 查询的 offset"""
    page = max(1, page)                  # 页码最小为1
    page_size = max(1, min(100, page_size))  # 每页1-100条
    return (page - 1) * page_size  # 计算偏移量


def calc_total_pages(total: int, page_size: int) -> int:
    """计算总页数"""
    if total == 0:
        return 1  # 无数据时返回1页
    return math.ceil(total / page_size)  # 向上取整计算页数