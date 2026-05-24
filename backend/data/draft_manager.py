"""草稿箱管理器 — 物理文件持久化 current_draft.json。

职责：
- save(draft_data): 将整本书的快照写入磁盘（带 metadata 包裹）
- load(): 从磁盘读取 current_draft.json，若文件不存在返回 None
- delete(): 小说正式完结时删除草稿文件
- exists(): 检查草稿文件是否存在

底层根据 STORAGE_MODE 自动选用驱动：
- local → LocalJsonDriver
- cloud_sync → CloudSyncDriver（包装 LocalJsonDriver，叠加云端同步）
"""

import json
import logging
from pathlib import Path

from config.settings import settings
from data.cloud_sync_driver import CloudSyncDriver, CloudSyncConflictError
from data.local_json_driver import LocalJsonDriver
from data.storage_driver import StorageDriver

logger = logging.getLogger(__name__)

# 草稿文件路径
DRAFT_DIR = Path(__file__).resolve().parent
DRAFT_PATH = DRAFT_DIR / "current_draft.json"


def _create_driver() -> StorageDriver:
    """根据 STORAGE_MODE 配置创建对应的存储驱动实例。

    Returns:
        StorageDriver 实例（LocalJsonDriver 或 CloudSyncDriver）。
    """
    mode = getattr(settings, "STORAGE_MODE", "local") or "local"
    if mode == "cloud_sync":
        logger.info("🟢 存储模式: cloud_sync — 启用云端同步")
        return CloudSyncDriver()
    logger.info("🔵 存储模式: local — 纯单机模式")
    return LocalJsonDriver()


# 全局默认驱动实例（惰性初始化）
_driver: StorageDriver | None = None


def _get_driver() -> StorageDriver:
    """获取全局驱动实例（单例惰性加载）。"""
    global _driver
    if _driver is None:
        _driver = _create_driver()
    return _driver


def _ensure_dir() -> None:
    """确保 data/ 目录存在。"""
    DRAFT_DIR.mkdir(parents=True, exist_ok=True)


def save(draft_data: dict) -> None:
    """将整本书的快照写入 current_draft.json（带 metadata 包裹）。

    Args:
        draft_data: 从前端接收的完整小说进度数据
    """
    _ensure_dir()
    try:
        _get_driver().save_draft(draft_data)
        # 写入成功后读取文件大小用于日志
        if DRAFT_PATH.exists():
            size_kb = DRAFT_PATH.stat().st_size / 1024
            logger.info("草稿箱存档成功: %s (%.1f KB)", DRAFT_PATH, size_kb)
    except OSError as exc:
        logger.exception("草稿箱写入失败: %s", exc)
        raise RuntimeError(f"草稿箱写入失败: {exc}") from exc


def load() -> dict | None:
    """从磁盘读取 current_draft.json。

    兼容新旧两种存储格式：
    - 新格式：{metadata: {...}, data: {...}}
    - 旧格式：直接是草稿 dict（无缝升级）

    Returns:
        草稿数据 dict，若文件不存在返回 None。
    """
    if not DRAFT_PATH.exists():
        logger.info("未发现草稿文件: %s", DRAFT_PATH)
        return None
    try:
        data = _get_driver().load_draft()
        if data is not None:
            logger.info("草稿箱加载成功: %s", DRAFT_PATH)
        else:
            logger.info("草稿箱加载返回空: %s", DRAFT_PATH)
        return data
    except (json.JSONDecodeError, OSError) as exc:
        logger.exception("草稿箱读取失败，视为无草稿: %s", exc)
        return None


def delete() -> None:
    """小说正式完结时删除 current_draft.json。"""
    try:
        if DRAFT_PATH.exists():
            DRAFT_PATH.unlink()
            logger.info("草稿箱已删除（小说完结）: %s", DRAFT_PATH)
    except OSError as exc:
        logger.exception("草稿箱删除失败: %s", exc)


def exists() -> bool:
    """检查是否存在草稿文件。"""
    return DRAFT_PATH.exists()
