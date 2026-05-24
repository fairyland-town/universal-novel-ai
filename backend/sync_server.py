"""云端同步服务端 — 超轻量 FastAPI 应用。

独立运行在云服务器（VPS）上，为 CloudSyncDriver 客户端提供远程同步端点。

路由：
  GET  /api/sync/pull  — 拉取最新草稿快照
  POST /api/sync/push  — 推送草稿快照（版本化存储）
  GET  /metadata       — （兼容）获取最新元数据，供 cloud_sync_driver 使用
  GET  /draft          — （兼容）获取全量草稿
  POST /draft          — （兼容）接收推送

安全：
  所有请求必须携带 Header: X-Sync-Token
  其值需与环境变量 SYNC_SECRET_KEY 一致

存储：
  server_data/latest.json   — 最新快照（快速读取）
  server_data/versions.db   — SQLite 版本线（支持回滚）

启动方式
--------
  # 直接运行
  python backend/sync_server.py

  # nohup 后台
  nohup python backend/sync_server.py > sync_server.log 2>&1 &

  # PM2 (推荐)
  pm2 start backend/sync_server.py --interpreter python --name sync-server

环境变量
--------
  SYNC_SECRET_KEY          — [必填] 同步密钥，与客户端一致
  SYNC_SERVER_HOST         — 监听地址 (默认 0.0.0.0)
  SYNC_SERVER_PORT         — 监听端口 (默认 8001)
  SYNC_DATA_DIR            — 数据存储目录 (默认 ./server_data)
"""

import json
import logging
import os
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware

# ── 日志 ──────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("sync_server")

# ── 环境变量 ──────────────────────────────────────────────
SYNC_SECRET_KEY = os.environ.get("SYNC_SECRET_KEY", "")
SYNC_SERVER_HOST = os.environ.get("SYNC_SERVER_HOST", "0.0.0.0")
SYNC_SERVER_PORT = int(os.environ.get("SYNC_SERVER_PORT", "8001"))
SYNC_DATA_DIR = Path(os.environ.get("SYNC_DATA_DIR", "./server_data")).resolve()

# ── 初始化应用 ────────────────────────────────────────────
app = FastAPI(
    title="Universal Novel AI - Sync Server",
    description="AI 小说平台云端同步服务端，支持版本化存储与回滚",
    version="0.1.0",
)

# 跨域（允许客户端从不同域名/端口访问）
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── 数据目录初始化 ────────────────────────────────────────
LATEST_JSON: Path = SYNC_DATA_DIR / "latest.json"
VERSIONS_DB: Path = SYNC_DATA_DIR / "versions.db"


def _ensure_data_dir() -> None:
    """确保数据目录和 SQLite DB 已就绪。"""
    SYNC_DATA_DIR.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(str(VERSIONS_DB))
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sync_versions (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                version     INTEGER NOT NULL,
                data        TEXT    NOT NULL,
                device_id   TEXT    DEFAULT '',
                client_ts   TEXT    DEFAULT '',
                created_at  TEXT    NOT NULL,
                workspace   TEXT    DEFAULT ''
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_version ON sync_versions(version)")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_workspace_version ON sync_versions(workspace, version)"
        )
        conn.commit()
    finally:
        conn.close()


_ensure_data_dir()


# ── 鉴权 ──────────────────────────────────────────────────


async def _verify_token(request: Request) -> None:
    """校验 X-Sync-Token，与 SYNC_SECRET_KEY 比对。"""
    if not SYNC_SECRET_KEY:
        logger.warning("SYNC_SECRET_KEY 未设置，鉴权已跳过 — 请尽快配置！")
        return

    token = request.headers.get("X-Sync-Token", "")
    # 兼容旧版客户端使用的 header 名
    if not token:
        token = request.headers.get("X-Sync-Secret", "")

    if token != SYNC_SECRET_KEY:
        raise HTTPException(
            status_code=401,
            detail="未授权：X-Sync-Token 无效或缺失。",
        )


def _get_workspace(request: Request) -> str:
    """从请求头提取 X-Test-Passkey 作为 workspace 标识。"""
    workspace = request.headers.get("X-Test-Passkey", "").strip()
    if not workspace:
        raise HTTPException(
            status_code=401,
            detail="缺少 X-Test-Passkey 请求头，请提供内测通行证",
        )
    return workspace


# ── 工具函数 ──────────────────────────────────────────────


def _now_iso() -> str:
    """返回当前 UTC ISO 时间戳。"""
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())


def _workspace_latest_path(workspace: str) -> Path:
    """获取指定 workspace 的 latest.json 路径。"""
    return SYNC_DATA_DIR / "workspaces" / workspace / "latest.json"


def _read_latest(workspace: str = "") -> dict[str, Any] | None:
    """读取 workspace 对应的 latest.json，不存在返回 None。"""
    if workspace:
        path = _workspace_latest_path(workspace)
    else:
        path = LATEST_JSON
    if not path.exists():
        return None
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError) as exc:
        logger.exception("读取 latest.json 失败: %s", exc)
        return None


def _write_latest(data: dict[str, Any], workspace: str = "") -> None:
    """原子写入 workspace 对应的 latest.json（先写 tmp 再 rename）。"""
    if workspace:
        path = _workspace_latest_path(workspace)
        path.parent.mkdir(parents=True, exist_ok=True)
    else:
        path = LATEST_JSON
    tmp = path.with_suffix(".json.tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)
    logger.info("快照已保存: %s (%.1f KB)", path, os.path.getsize(path) / 1024)


def _save_version(
    data_json: str,
    device_id: str = "",
    client_ts: str = "",
    workspace: str = "",
) -> int:
    """将推送的数据写入 SQLite 版本线，返回新版本号。"""
    conn = sqlite3.connect(str(VERSIONS_DB))
    try:
        # 按 workspace 查询最大版本号，实现版本号隔离
        if workspace:
            cur = conn.execute(
                "SELECT COALESCE(MAX(version), 0) FROM sync_versions WHERE workspace = ?",
                (workspace,),
            )
        else:
            cur = conn.execute(
                "SELECT COALESCE(MAX(version), 0) FROM sync_versions WHERE workspace = '' OR workspace IS NULL"
            )
        max_ver = cur.fetchone()[0]
        next_version = max_ver + 1

        conn.execute(
            """
            INSERT INTO sync_versions (version, data, device_id, client_ts, created_at, workspace)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (next_version, data_json, device_id, client_ts, _now_iso(), workspace),
        )
        conn.commit()
        logger.info("版本 %d 已存入 SQLite (workspace=%s)", next_version, workspace)
        return next_version
    finally:
        conn.close()


# ── 主路由 — 用户要求的路径 ──────────────────────────────


@app.get("/api/sync/pull")
async def api_sync_pull(request: Request) -> dict[str, Any]:
    """拉取最新草稿快照（含 metadata）。"""
    await _verify_token(request)
    workspace = _get_workspace(request)

    wrapped = _read_latest(workspace)
    if wrapped is None:
        raise HTTPException(
            status_code=404,
            detail="服务端尚无任何同步数据。请先在客户端保存一次草稿。",
        )

    logger.info("PULL 请求成功 → 返回 latest.json (workspace=%s)", workspace)
    return wrapped


@app.post("/api/sync/push")
async def api_sync_push(request: Request) -> dict[str, Any]:
    """接收客户端推送的草稿快照，版本化存储。"""
    await _verify_token(request)
    workspace = _get_workspace(request)

    body = await request.json()
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="请求体必须是 JSON 对象。")

    # 提取元数据
    meta = body.get("metadata", {})
    device_id = meta.get("device_id", "") if isinstance(meta, dict) else ""
    client_ts = meta.get("updated_at", "") if isinstance(meta, dict) else ""

    # 1) 保存最新快照到 workspace 对应的 latest.json
    _write_latest(body, workspace)

    # 2) 写入 SQLite 版本线
    version = _save_version(
        data_json=json.dumps(body, ensure_ascii=False),
        device_id=device_id,
        client_ts=client_ts,
        workspace=workspace,
    )

    logger.info("PUSH 请求成功 → 版本 %d (device=%s, workspace=%s)", version, device_id, workspace)

    return {
        "status": "ok",
        "version": version,
        "updated_at": _now_iso(),
    }


# ── 兼容路由 — 适配 cloud_sync_driver 客户端 ────────────


@app.get("/metadata")
async def compat_get_metadata(request: Request) -> dict[str, Any]:
    """返回最新快照的元数据（供 cloud_sync_driver._fetch_cloud_metadata 调用）。"""
    await _verify_token(request)
    workspace = _get_workspace(request)

    wrapped = _read_latest(workspace)
    if wrapped is None:
        return {"version": 0, "updated_at": "", "device_id": ""}

    meta = wrapped.get("metadata", {})
    if isinstance(meta, dict):
        return meta
    return {"version": 0, "updated_at": "", "device_id": ""}


@app.get("/draft")
async def compat_get_draft(request: Request) -> dict[str, Any]:
    """返回完整草稿包裹（供 cloud_sync_driver._download_from_cloud 调用）。"""
    await _verify_token(request)
    workspace = _get_workspace(request)

    wrapped = _read_latest(workspace)
    if wrapped is None:
        raise HTTPException(status_code=404, detail="尚无同步数据。")

    return wrapped


@app.post("/draft")
async def compat_post_draft(request: Request) -> dict[str, Any]:
    """接收推送（供 cloud_sync_driver._push_to_cloud 调用）。"""
    await _verify_token(request)
    workspace = _get_workspace(request)

    body = await request.json()
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="请求体必须是 JSON 对象。")

    meta = body.get("metadata", {})
    device_id = meta.get("device_id", "") if isinstance(meta, dict) else ""
    client_ts = meta.get("updated_at", "") if isinstance(meta, dict) else ""

    _write_latest(body, workspace)
    version = _save_version(
        data_json=json.dumps(body, ensure_ascii=False),
        device_id=device_id,
        client_ts=client_ts,
        workspace=workspace,
    )

    logger.info("兼容路由 /draft POST → 版本 %d (workspace=%s)", version, workspace)

    return {
        "status": "ok",
        "version": version,
        "updated_at": _now_iso(),
    }


# ── 版本管理端点 ──────────────────────────────────────────


@app.get("/api/sync/versions")
async def list_versions(request: Request) -> dict[str, Any]:
    """列出当前 workspace 的所有历史版本（用于回滚管理）。"""
    await _verify_token(request)
    workspace = _get_workspace(request)

    conn = sqlite3.connect(str(VERSIONS_DB))
    try:
        cur = conn.execute(
            "SELECT version, device_id, client_ts, created_at FROM sync_versions WHERE workspace = ? ORDER BY version DESC",
            (workspace,),
        )
        rows = cur.fetchall()
        versions = [
            {
                "version": row[0],
                "device_id": row[1],
                "client_ts": row[2],
                "created_at": row[3],
            }
            for row in rows
        ]
        return {"versions": versions, "total": len(versions)}
    finally:
        conn.close()


@app.get("/api/sync/versions/{version}")
async def get_version(request: Request, version: int) -> dict[str, Any]:
    """获取当前 workspace 指定版本的完整数据。"""
    await _verify_token(request)
    workspace = _get_workspace(request)

    conn = sqlite3.connect(str(VERSIONS_DB))
    try:
        cur = conn.execute(
            "SELECT data FROM sync_versions WHERE version = ? AND workspace = ?",
            (version, workspace),
        )
        row = cur.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=f"版本 {version} 不存在。")
        return json.loads(row[0])
    finally:
        conn.close()


@app.post("/api/sync/rollback/{version}")
async def rollback_to_version(request: Request, version: int) -> dict[str, Any]:
    """回滚到指定版本（将该版本数据写入 latest.json，同时生成新版本记录）。"""
    await _verify_token(request)
    workspace = _get_workspace(request)

    conn = sqlite3.connect(str(VERSIONS_DB))
    try:
        cur = conn.execute(
            "SELECT data FROM sync_versions WHERE version = ? AND workspace = ?",
            (version, workspace),
        )
        row = cur.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=f"版本 {version} 不存在。")

        wrapped = json.loads(row[0])

        # 写入 workspace 对应的 latest.json
        _write_latest(wrapped, workspace)

        # 新的版本记录
        meta = wrapped.get("metadata", {})
        device_id = meta.get("device_id", "") if isinstance(meta, dict) else "system_rollback"
        client_ts = meta.get("updated_at", "") if isinstance(meta, dict) else ""

        new_ver = _save_version(
            data_json=row[0],
            device_id=device_id,
            client_ts=client_ts,
            workspace=workspace,
        )

        logger.info("已回滚到版本 %d → 新版本 %d (workspace=%s)", version, new_ver, workspace)

        return {
            "status": "ok",
            "rollback_to_version": version,
            "new_version": new_ver,
            "updated_at": _now_iso(),
        }
    finally:
        conn.close()


# ── 健康检查 ──────────────────────────────────────────────


@app.get("/health")
async def health_check() -> dict[str, str]:
    """健康检查端点，供监控系统使用。"""
    return {
        "status": "healthy",
        "timestamp": _now_iso(),
        "data_dir": str(SYNC_DATA_DIR),
        "latest_json_exists": str(LATEST_JSON.exists()),
        "versions_db_exists": str(VERSIONS_DB.exists()),
    }


# ── 启动入口 ──────────────────────────────────────────────

if __name__ == "__main__":
    print(f"""
╔══════════════════════════════════════════════╗
║   Universal Novel AI — Sync Server           ║
║──────────────────────────────────────────────║
║   Listening on  {SYNC_SERVER_HOST}:{SYNC_SERVER_PORT}          ║
║   Data directory: {SYNC_DATA_DIR}            ║
║   Secret key:     {"✅ 已配置" if SYNC_SECRET_KEY else "⚠️  未配置"}          ║
╚══════════════════════════════════════════════╝
    """)

    uvicorn.run(
        "sync_server:app",
        host=SYNC_SERVER_HOST,
        port=SYNC_SERVER_PORT,
        reload=False,
        log_level="info",
    )
