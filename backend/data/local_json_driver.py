"""本地 JSON 存储驱动 — StorageDriver 的本地文件默认实现。

职责：
- 原子的 JSON 文件读写（先写 tmp 再 rename，防止写入中断导致文件损坏）
- 在 JSON 最外层包裹 metadata 对象（updated_at、device_id、version）
- 原有数据整体放入 data 节点内
- 支持 workspace 数据隔离：每个 workspace 的数据存放在独立子目录
"""

import json
import logging
import os
import time
from pathlib import Path
from typing import Any

from config.settings import settings
from data.storage_driver import StorageDriver

logger = logging.getLogger(__name__)

# ── 文件路径 ──────────────────────────────────────────────
_DATA_DIR = Path(__file__).resolve().parent
_DRAFT_PATH = _DATA_DIR / "current_draft.json"
_IDEAS_PATH = _DATA_DIR / "random_ideas.json"

# ── 元数据 key ───────────────────────────────────────────
_META_KEY = "metadata"
_DATA_KEY = "data"


def _now_timestamp() -> str:
    """返回 ISO 格式的当前时间戳字符串。"""
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())


def _workspace_dir(workspace: str) -> Path:
    """获取指定 workspace 的数据目录路径。"""
    return _DATA_DIR / "workspaces" / workspace


class LocalJsonDriver(StorageDriver):
    """本地 JSON 文件存储驱动。

    以带 metadata 包裹的 JSON 格式持久化到本地文件系统。
    保证原子写入：先写 .json.tmp 临时文件，再 os.replace 覆盖原文件。

    数据隔离：每个 workspace 的数据存放在 data/workspaces/{workspace}/ 子目录。
    """

    def __init__(
        self,
        draft_path: Path = _DRAFT_PATH,
        ideas_path: Path = _IDEAS_PATH,
    ) -> None:
        self._draft_path = draft_path
        self._ideas_path = ideas_path
        # 从环境变量获取设备 ID，默认 local_dev
        self._device_id: str = getattr(settings, "DEVICE_ID", None) or "local_dev"

    @staticmethod
    def _resolve_draft_path(workspace: str) -> Path:
        """根据 workspace 解析草稿文件路径。"""
        if workspace:
            return _workspace_dir(workspace) / "current_draft.json"
        return _DRAFT_PATH

    @staticmethod
    def _resolve_ideas_path(workspace: str) -> Path:
        """根据 workspace 解析脑洞文件路径。"""
        if workspace:
            return _workspace_dir(workspace) / "random_ideas.json"
        return _IDEAS_PATH

    # ── 元数据工具 ──────────────────────────────────────────

    def _build_metadata(self, existing_version: int = 0) -> dict[str, Any]:
        """构造 metadata 对象。version 基于已有版本自增。"""
        return {
            "updated_at": _now_timestamp(),
            "device_id": self._device_id,
            "version": existing_version + 1,
        }

    def _wrap_with_metadata(
        self,
        payload: Any,
        existing_version: int = 0,
    ) -> dict[str, Any]:
        """将原始数据用 metadata 包裹。"""
        return {
            _META_KEY: self._build_metadata(existing_version),
            _DATA_KEY: payload,
        }

    @staticmethod
    def _extract_data(wrapped: dict[str, Any]) -> Any | None:
        """从带 metadata 包裹的 dict 中提取原始数据。

        兼容旧格式（无 metadata 包裹），确保无缝升级。
        """
        if _META_KEY in wrapped and _DATA_KEY in wrapped:
            return wrapped[_DATA_KEY]
        # 旧格式：直接返回整体
        return wrapped

    @staticmethod
    def _extract_version(wrapped: dict[str, Any]) -> int:
        """从带 metadata 包裹的 dict 中提取 version 号。"""
        meta = wrapped.get(_META_KEY)
        if meta and isinstance(meta, dict):
            return meta.get("version", 0)
        return 0

    # ── 原子写入 ──────────────────────────────────────────

    def _atomic_write(self, path: Path, data: Any) -> None:
        """原子写入 JSON 文件。

        1. 先序列化校验确保无异常
        2. 写入 .json.tmp 临时文件
        3. os.replace 原子覆盖原文件
        """
        # 确保目录存在
        path.parent.mkdir(parents=True, exist_ok=True)

        serialized = json.dumps(
            data,
            ensure_ascii=False,
            default=str,  # Pydantic / datetime 等类型兜底
            indent=2,
        )
        tmp_path = path.with_suffix(".json.tmp")
        with open(tmp_path, "w", encoding="utf-8") as f:
            f.write(serialized)
        os.replace(tmp_path, path)
        logger.info("原子写入成功: %s (%.1f KB)", path, len(serialized) / 1024)

    def _atomic_read(self, path: Path) -> Any | None:
        """读取 JSON 文件，若不存在返回 None。"""
        if not path.exists():
            return None
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError) as exc:
            logger.exception("读取 JSON 失败: %s — %s", path, exc)
            return None

    # ── 公开接口实现 ──────────────────────────────────────

    def save_draft(self, data: dict[str, Any], workspace: str = "") -> None:
        """持久化整本书的快照，外层包裹 metadata。"""
        draft_path = self._resolve_draft_path(workspace)
        # 确保 workspace 目录存在
        if workspace:
            draft_path.parent.mkdir(parents=True, exist_ok=True)
        # 读取旧文件以获取 version
        existing = self._atomic_read(draft_path)
        old_version = self._extract_version(existing) if existing else 0
        wrapped = self._wrap_with_metadata(data, old_version)
        self._atomic_write(draft_path, wrapped)

    def load_draft(self, workspace: str = "") -> dict[str, Any] | None:
        """从本地 JSON 文件恢复草稿，兼容旧格式。"""
        draft_path = self._resolve_draft_path(workspace)
        wrapped = self._atomic_read(draft_path)
        if wrapped is None:
            return None
        return self._extract_data(wrapped)

    # ── 内部工具（供 CloudSyncDriver 使用）───────────────

    def read_wrapped_draft(self, workspace: str = "") -> dict[str, Any] | None:
        """读取本地草稿的完整包裹（含 metadata），供云端同步比较时间戳用。"""
        return self._atomic_read(self._resolve_draft_path(workspace))

    def write_wrapped_draft(self, wrapped: dict[str, Any], workspace: str = "") -> None:
        """直接写入完整包裹到草稿文件（云端下载后覆盖本地用）。"""
        draft_path = self._resolve_draft_path(workspace)
        if workspace:
            draft_path.parent.mkdir(parents=True, exist_ok=True)
        self._atomic_write(draft_path, wrapped)

    def save_ideas(self, data: list[dict[str, Any]], workspace: str = "") -> None:
        """持久化脑洞灵感库，外层包裹 metadata。"""
        ideas_path = self._resolve_ideas_path(workspace)
        if workspace:
            ideas_path.parent.mkdir(parents=True, exist_ok=True)
        existing = self._atomic_read(ideas_path)
        old_version = self._extract_version(existing) if existing else 0
        wrapped = self._wrap_with_metadata(data, old_version)
        self._atomic_write(ideas_path, wrapped)

    def load_ideas(self, workspace: str = "") -> list[dict[str, Any]] | None:
        """从本地 JSON 文件恢复脑洞列表，兼容旧格式。"""
        ideas_path = self._resolve_ideas_path(workspace)
        wrapped = self._atomic_read(ideas_path)
        if wrapped is None:
            return None
        result = self._extract_data(wrapped)
        # 确保返回 list 类型
        if not isinstance(result, list):
            logger.warning("random_ideas.json 数据格式异常，预期 list 但得到 %s", type(result))
            return None
        return result

    # ── 按章存取（百万字长篇核心） ─────────────────────────

    @staticmethod
    def _chapters_dir(workspace: str) -> Path:
        """获取指定 workspace 的章节目录路径。"""
        if workspace:
            return _workspace_dir(workspace) / "chapters"
        return _DATA_DIR / "chapters"

    @staticmethod
    def _chapter_path(workspace: str, chapter_number: int) -> Path:
        """获取单章文件路径。"""
        return LocalJsonDriver._chapters_dir(workspace) / f"chapter_{chapter_number:04d}.json"

    def save_chapter(self, chapter_number: int, data: dict[str, Any], workspace: str = "") -> None:
        """保存单章正文到独立文件。"""
        path = self._chapter_path(workspace, chapter_number)
        path.parent.mkdir(parents=True, exist_ok=True)
        existing = self._atomic_read(path)
        old_version = self._extract_version(existing) if existing else 0
        wrapped = self._wrap_with_metadata(data, old_version)
        self._atomic_write(path, wrapped)

    def load_chapter(self, chapter_number: int, workspace: str = "") -> dict[str, Any] | None:
        """加载单章正文。"""
        path = self._chapter_path(workspace, chapter_number)
        wrapped = self._atomic_read(path)
        if wrapped is None:
            return None
        return self._extract_data(wrapped)

    def delete_chapter(self, chapter_number: int, workspace: str = "") -> None:
        """删除单章正文文件。"""
        path = self._chapter_path(workspace, chapter_number)
        if path.exists():
            path.unlink()
            logger.info("已删除章节文件: %s", path)

    def list_chapters(self, workspace: str = "") -> list[dict[str, Any]]:
        """获取所有章节的元数据列表（不含 content）。"""
        chapters_dir = self._chapters_dir(workspace)
        if not chapters_dir.exists():
            return []
        result = []
        for f in sorted(chapters_dir.glob("chapter_*.json")):
            wrapped = self._atomic_read(f)
            if wrapped is None:
                continue
            data = self._extract_data(wrapped)
            if data is None:
                continue
            # 剥离 content 字段，只返回元数据
            meta = {k: v for k, v in data.items() if k != "content"}
            result.append(meta)
        result.sort(key=lambda x: x.get("chapter_number", 0))
        return result
