from __future__ import annotations

"""云端同步存储驱动 — CloudSyncDriver。

装饰 LocalJsonDriver，在本地读写的基础上增加云端同步能力：
- save_draft：本地写入备份 → 检测云端冲突 → 异步 HTTP POST 推送
- load_draft：获取云端元数据 → 比较时间戳 → 优先加载较新版
- 冲突预防：云端时间戳更新时生成 conflict_backup 并抛出异常通知上层
"""

import asyncio
import json
import logging
import time
from pathlib import Path
from typing import Any

import httpx

from config.settings import settings
from data.local_json_driver import LocalJsonDriver
from data.storage_driver import StorageDriver

logger = logging.getLogger(__name__)

# ── 冲突备份目录 ──────────────────────────────────────────
_CONFLICT_DIR = Path(__file__).resolve().parent


class CloudSyncConflictError(Exception):
    """云端同步冲突异常 — 本地与云端同时有未同步的修改。

    上层（API 路由）捕获此异常后，应：
    1. 向前端返回 409 Conflict
    2. 前端弹窗提示用户选择以哪端为准
    """

    def __init__(
        self,
        message: str,
        conflict_backup_path: str,
        local_updated_at: str,
        cloud_updated_at: str,
    ) -> None:
        self.conflict_backup_path = conflict_backup_path
        self.local_updated_at = local_updated_at
        self.cloud_updated_at = cloud_updated_at
        super().__init__(message)


class CloudSyncDriver(StorageDriver):
    """云端同步存储驱动 — 在 LocalJsonDriver 基础上叠加云端同步逻辑。

    工作流：
    - save_draft:
        1. 本地写入 JSON（备份）
        2. 检测云端元数据，若冲突则写 conflict_backup 并抛异常
        3. 无冲突则异步 POST 全量数据到云端
    - load_draft:
        1. 请求云端元数据 GET /metadata
        2. 比较 updated_at
        3. 云端更新 → 下载并覆盖本地；否则直接读本地
    """

    def __init__(self, local_driver: LocalJsonDriver | None = None) -> None:
        self._local = local_driver or LocalJsonDriver()
        self._api_url: str = settings.CLOUD_API_URL.rstrip("/")
        self._secret_key: str = settings.SYNC_SECRET_KEY
        self._http_timeout: float = 30.0

    # ── 工具方法 ──────────────────────────────────────────

    @staticmethod
    def _now_iso() -> str:
        """返回当前 UTC ISO 时间戳。"""
        return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())

    def _build_headers(self, workspace: str = "") -> dict[str, str]:
        """构建 HTTP 请求头（含同步密钥和通行证）。"""
        headers: dict[str, str] = {
            "Content-Type": "application/json",
        }
        if self._secret_key:
            headers["X-Sync-Secret"] = self._secret_key
        if workspace:
            headers["X-Test-Passkey"] = workspace
        return headers

    @staticmethod
    def _extract_meta_updated_at(wrapped: dict[str, Any] | None) -> str | None:
        """从带包裹的 dict 中提取 updated_at。"""
        if wrapped is None:
            return None
        meta = wrapped.get("metadata")
        if isinstance(meta, dict):
            return meta.get("updated_at")
        return None

    async def _fetch_cloud_metadata(self, workspace: str = "") -> dict[str, Any] | None:
        """从云端获取元数据（仅 GET /metadata），失败时返回 None。"""
        if not self._api_url:
            logger.warning("CLOUD_API_URL 未配置，跳过云端同步")
            return None

        url = f"{self._api_url}/metadata"
        logger.info("[CloudSync] 准备获取云端元数据: GET %s", url)

        try:
            async with httpx.AsyncClient(timeout=self._http_timeout) as client:
                resp = await client.get(url, headers=self._build_headers(workspace))
                resp.raise_for_status()
                data = resp.json()
                logger.info("[CloudSync] 云端元数据获取成功: %s", data)
                return data
        except httpx.HTTPStatusError as exc:
            logger.warning(
                "[CloudSync] 云端元数据返回非 200: %s — %s", exc.response.status_code, exc
            )
        except httpx.RequestError as exc:
            logger.warning("[CloudSync] 云端元数据请求失败(可忽略): %s", exc)
        except json.JSONDecodeError as exc:
            logger.warning("[CloudSync] 云端元数据非 JSON: %s", exc)
        return None

    async def _download_from_cloud(self, workspace: str = "") -> dict[str, Any] | None:
        """从云端下载完整草稿包裹（含 metadata），失败时返回 None。"""
        if not self._api_url:
            return None

        url = f"{self._api_url}/draft"
        logger.info("[CloudSync] 准备从云端下载草稿: GET %s", url)

        try:
            async with httpx.AsyncClient(timeout=self._http_timeout) as client:
                resp = await client.get(url, headers=self._build_headers(workspace))
                resp.raise_for_status()
                wrapped = resp.json()
                logger.info("[CloudSync] 云端草稿下载成功")
                return wrapped
        except httpx.HTTPStatusError as exc:
            logger.warning("[CloudSync] 云端草稿下载返回非 200: %s", exc.response.status_code)
        except httpx.RequestError as exc:
            logger.warning("[CloudSync] 云端草稿下载请求失败(可忽略): %s", exc)
        except json.JSONDecodeError as exc:
            logger.warning("[CloudSync] 云端草稿非 JSON: %s", exc)
        return None

    async def _push_to_cloud(self, wrapped: dict[str, Any], workspace: str = "") -> bool:
        """推送全量数据到云端，成功返回 True。"""
        if not self._api_url:
            return False

        url = f"{self._api_url}/draft"
        logger.info("[CloudSync] 准备向云端推送草稿: POST %s", url)

        try:
            async with httpx.AsyncClient(timeout=self._http_timeout) as client:
                resp = await client.post(
                    url,
                    headers=self._build_headers(workspace),
                    json=wrapped,
                )
                resp.raise_for_status()
                logger.info("[CloudSync] 云端草稿推送成功，状态码: %s", resp.status_code)
                return True
        except httpx.HTTPStatusError as exc:
            logger.warning(
                "[CloudSync] 云端推送返回非 200: %s — %s",
                exc.response.status_code,
                exc.response.text[:200],
            )
        except httpx.RequestError as exc:
            logger.warning("[CloudSync] 云端推送请求失败(可忽略): %s", exc)
        return False

    # ── save_draft ───────────────────────────────────────

    def save_draft(self, data: dict[str, Any], workspace: str = "", novel_title: str = "") -> None:
        """本地写入 + 云端推送（含冲突检测）。

        流程：
        1. 本地写入（作为本地备份）
        2. 异步获取云端元数据，比较时间戳
        3. 若云端时间戳更新 → 冲突 → 写 conflict_backup + 抛异常
        4. 无冲突 → 异步 POST 到云端
        """
        logger.info("[CloudSync] save_draft 被调用，准备本地写入 + 云端同步")

        # Step 1: 本地写入（带 metadata 包裹）
        local_wrapped_before = self._local.read_wrapped_draft(workspace, novel_title)

        old_version = (
            LocalJsonDriver._extract_version(local_wrapped_before) if local_wrapped_before else 0
        )
        new_wrapped = {
            "metadata": {
                "updated_at": self._now_iso(),
                "device_id": self._local._device_id,
                "version": old_version + 1,
            },
            "data": data,
        }
        self._local.write_wrapped_draft(new_wrapped, workspace, novel_title)

        # Step 2: 异步检测云端冲突
        async def _sync() -> None:
            cloud_meta = await self._fetch_cloud_metadata(workspace)
            if cloud_meta is None:
                # 云端不可达，仅本地保存。不阻断。
                logger.warning("云端不可达，仅本地存档成功")
                return

            cloud_ts = cloud_meta.get("updated_at", "")
            local_ts = new_wrapped["metadata"]["updated_at"]

            # 冲突：云端的 updated_at 比本地刚写入的还新 → 说明云端被其他设备修改过
            if cloud_ts > local_ts:
                # 写冲突备份
                ts_safe = cloud_ts.replace(":", "-").replace(".", "-")
                backup_name = f"conflict_backup_{ts_safe}.json"
                backup_path = _CONFLICT_DIR / backup_name
                with open(backup_path, "w", encoding="utf-8") as f:
                    json.dump(new_wrapped, f, ensure_ascii=False, indent=2)
                logger.warning(
                    "同步冲突: 本地=%s, 云端=%s → 备份到 %s",
                    local_ts,
                    cloud_ts,
                    backup_path,
                )
                raise CloudSyncConflictError(
                    message="检测到多端修改冲突，已为您保存本地备份，请确认以哪端为准。",
                    conflict_backup_path=str(backup_path),
                    local_updated_at=local_ts,
                    cloud_updated_at=cloud_ts,
                )

            # 无冲突，推送
            await self._push_to_cloud(new_wrapped, workspace)

        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                # 已在事件循环中（如 FastAPI），用 create_task 后台执行
                task = asyncio.create_task(_sync())

                def _on_done(t: asyncio.Task) -> None:
                    try:
                        exc = t.exception()
                        if exc is None:
                            # 任务正常完成
                            logger.info("[CloudSync] 异步同步任务已完成")
                        elif isinstance(exc, CloudSyncConflictError):
                            logger.error("同步冲突: %s", exc)
                        else:
                            logger.error(
                                "[CloudSync] 异步同步任务异常: %s: %s", type(exc).__name__, exc
                            )
                    except asyncio.CancelledError:
                        logger.warning("[CloudSync] 异步同步任务被取消")
                    except Exception as cb_err:
                        logger.error("[CloudSync] _on_done 回调自身异常: %s", cb_err)

                task.add_done_callback(_on_done)
            else:
                # 纯同步上下文，直接运行
                loop.run_until_complete(_sync())
        except CloudSyncConflictError:
            raise
        except RuntimeError:
            # 没有事件循环时 fallback
            asyncio.run(_sync())

    # ── load_draft ───────────────────────────────────────

    def load_draft(self, workspace: str = "", novel_title: str = "") -> dict[str, Any] | None:
        """优先加载较新版本的草稿。

        流程：
        1. 获取云端元数据
        2. 读取本地包裹
        3. 比较 updated_at → 云端更新则覆盖本地再加载；否则直接加载本地
        """
        local_wrapped = self._local.read_wrapped_draft(workspace, novel_title)

        async def _resolve() -> dict[str, Any] | None:
            cloud_meta = await self._fetch_cloud_metadata(workspace)
            if cloud_meta is None:
                # 云端不可达，直接读本地
                return self._local.load_draft(workspace, novel_title)

            cloud_ts = cloud_meta.get("updated_at", "")
            local_ts = self._extract_meta_updated_at(local_wrapped)

            # 云端时间戳 > 本地 → 从云端下载并覆盖本地
            if local_ts is None or cloud_ts > local_ts:
                logger.info(
                    "云端版本更新 (cloud=%s > local=%s)，从云端下载",
                    cloud_ts,
                    local_ts or "N/A",
                )
                cloud_wrapped = await self._download_from_cloud(workspace)
                if cloud_wrapped is not None:
                    # 覆盖本地
                    self._local.write_wrapped_draft(cloud_wrapped, workspace, novel_title)
                    return LocalJsonDriver._extract_data(cloud_wrapped)

                logger.warning("云端下载失败，降级使用本地版本")
                return self._local.load_draft(workspace, novel_title)

            # 本地版本更新或平齐 → 直接加载本地
            logger.info("本地版本较新或持平，直接加载本地")
            return self._local.load_draft(workspace, novel_title)

        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                # 在事件循环中，创建新任务并等到结果
                future = asyncio.ensure_future(_resolve())
                return loop.run_until_complete(future)
            else:
                return asyncio.run(_resolve())
        except (RuntimeError, Exception) as exc:
            logger.warning("云端加载异常(%s)，降级使用本地: %s", type(exc).__name__, exc)
            return self._local.load_draft(workspace, novel_title)

    # ── ideas 暂时仅本地（后续可扩展）─────────────────────

    def save_ideas(self, data: list[dict[str, Any]], workspace: str = "", novel_title: str = "") -> None:
        """脑洞灵感库当前仅本地持久化，暂不涉及云端同步。"""
        self._local.save_ideas(data, workspace, novel_title)

    def load_ideas(self, workspace: str = "", novel_title: str = "") -> list[dict[str, Any]] | None:
        """脑洞灵感库当前仅本地持久化。"""
        return self._local.load_ideas(workspace, novel_title)

    # ── 按章存取（委托给本地驱动） ─────────────────────────

    def save_chapter(self, chapter_number: int, data: dict[str, Any], workspace: str = "", novel_title: str = "") -> None:
        """保存单章正文 — 当前仅本地存储。"""
        self._local.save_chapter(chapter_number, data, workspace, novel_title)

    def load_chapter(self, chapter_number: int, workspace: str = "", novel_title: str = "") -> dict[str, Any] | None:
        """加载单章正文。"""
        return self._local.load_chapter(chapter_number, workspace, novel_title)

    def delete_chapter(self, chapter_number: int, workspace: str = "", novel_title: str = "") -> None:
        """删除单章正文文件。"""
        self._local.delete_chapter(chapter_number, workspace, novel_title)

    def list_chapters(self, workspace: str = "", novel_title: str = "") -> list[dict[str, Any]]:
        """获取所有章节的元数据列表。"""
        return self._local.list_chapters(workspace, novel_title)
