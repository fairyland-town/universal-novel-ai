"""数据迁移脚本 — 为现有数据添加 workspace 隔离。

执行此脚本会：
1. 将 backend/data/current_draft.json 移至 backend/data/workspaces/admin_01/
2. 将 backend/data/random_ideas.json 移至 backend/data/workspaces/admin_01/
3. 为 sync_server 的 SQLite 版本表添加 workspace 列，并将历史数据标记为 admin_01

安全保证：
- 所有操作使用 os.replace（原子 rename），不会丢失数据
- 若目标文件已存在（已迁移过），则跳过
- 迁移前自动创建备份副本到 backend/data/_migration_backup/

使用方法：
    cd d:\\desktop\\version
    python backend/migrate_workspace.py
"""

import json
import logging
import os
import shutil
import sqlite3
import sys
from pathlib import Path

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("migrate_workspace")

# ── 路径常量 ──────────────────────────────────────────────
_BACKEND_DIR = Path(__file__).resolve().parent
_DATA_DIR = _BACKEND_DIR / "data"
_WORKSPACE_DIR = _DATA_DIR / "workspaces" / "admin_01"
_BACKUP_DIR = _DATA_DIR / "_migration_backup"

# JSON 文件源路径
_DRAFT_SRC = _DATA_DIR / "current_draft.json"
_IDEAS_SRC = _DATA_DIR / "random_ideas.json"

# JSON 文件目标路径
_DRAFT_DST = _WORKSPACE_DIR / "current_draft.json"
_IDEAS_DST = _WORKSPACE_DIR / "random_ideas.json"

# SQLite 数据库路径（sync_server 的版本表）
_DEFAULT_DB = _BACKEND_DIR.parent / "server_data" / "versions.db"


def _migrate_json_files() -> None:
    """将现有的 JSON 数据文件迁移到 admin_01 工作区目录。"""
    # 创建工作区目录
    _WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("工作区目录已创建: %s", _WORKSPACE_DIR)

    # 创建备份目录
    _BACKUP_DIR.mkdir(parents=True, exist_ok=True)

    for src, dst, name in [
        (_DRAFT_SRC, _DRAFT_DST, "current_draft.json"),
        (_IDEAS_SRC, _IDEAS_DST, "random_ideas.json"),
    ]:
        if not src.exists():
            logger.info("[跳过] %s 不存在，无需迁移", name)
            continue

        if dst.exists():
            logger.info("[跳过] 目标已存在: %s（已迁移过）", dst)
            continue

        # 先备份
        backup_path = _BACKUP_DIR / name
        shutil.copy2(src, backup_path)
        logger.info("[备份] %s → %s", src, backup_path)

        # 原子移动到工作区
        os.replace(str(src), str(dst))
        logger.info("[迁移] %s → %s", src, dst)

    logger.info("JSON 文件迁移完成")


def _migrate_sqlite(db_path: Path | None = None) -> None:
    """为 sync_server 的 SQLite 版本表添加 workspace 列。

    如果 db_path 未指定，尝试默认路径。
    若数据库文件不存在则跳过（说明 sync_server 从未运行过）。
    """
    if db_path is None:
        db_path = _DEFAULT_DB

    if not db_path.exists():
        logger.info("[跳过] SQLite 数据库不存在: %s（sync_server 未使用过）", db_path)
        return

    conn = sqlite3.connect(str(db_path))
    try:
        # 检查 workspace 列是否已存在
        cursor = conn.execute("PRAGMA table_info(sync_versions)")
        columns = [row[1] for row in cursor.fetchall()]

        if "workspace" in columns:
            logger.info("[跳过] workspace 列已存在")
        else:
            # 添加 workspace 列，默认值为空字符串
            conn.execute("ALTER TABLE sync_versions ADD COLUMN workspace TEXT DEFAULT ''")
            logger.info("[完成] 已添加 workspace 列")

        # 将所有现有记录的 workspace 更新为 admin_01
        cursor = conn.execute(
            "SELECT COUNT(*) FROM sync_versions WHERE workspace = '' OR workspace IS NULL"
        )
        count = cursor.fetchone()[0]

        if count > 0:
            conn.execute(
                "UPDATE sync_versions SET workspace = 'admin_01' WHERE workspace = '' OR workspace IS NULL"
            )
            conn.commit()
            logger.info("[完成] 已将 %d 条历史记录标记为 workspace='admin_01'", count)
        else:
            logger.info("[跳过] 所有记录已有 workspace 标记")

        # 添加索引以加速按 workspace 查询
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_workspace_version ON sync_versions(workspace, version)"
        )
        conn.commit()
        logger.info("[完成] workspace 索引已创建")

    finally:
        conn.close()

    logger.info("SQLite 迁移完成: %s", db_path)


def main() -> None:
    """执行完整迁移流程。"""
    print("=" * 60)
    print("  通行证数据隔离 — 迁移脚本")
    print("=" * 60)
    print()
    print(f"  数据目录: {_DATA_DIR}")
    print(f"  工作区目录: {_WORKSPACE_DIR}")
    print(f"  备份目录: {_BACKUP_DIR}")
    print()

    # 步骤 1：迁移 JSON 文件
    print("[步骤 1/2] 迁移 JSON 数据文件...")
    _migrate_json_files()
    print()

    # 步骤 2：迁移 SQLite 数据库
    print("[步骤 2/2] 迁移 SQLite 版本数据库...")
    # 支持通过命令行参数指定 DB 路径
    db_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    _migrate_sqlite(db_path)
    print()

    print("=" * 60)
    print("  迁移完成！所有历史数据已分配给 admin_01 工作区")
    print("=" * 60)
    print()
    print("后续步骤：")
    print("  1. 更新代码（按本文档的改造说明）")
    print("  2. 重启后端服务")
    print("  3. 前端请求时需携带 Header: X-Test-Passkey: admin_01")
    print()


if __name__ == "__main__":
    main()
