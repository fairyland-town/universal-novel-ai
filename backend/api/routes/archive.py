from __future__ import annotations
"""存档路由 — /api/archive/*

企业级草稿箱双保险机制：
- GET /api/archive/load  : 前端首次打开时加载后端物理草稿
- POST /api/archive/save : 关键生成步骤完成后前端主动推存档
- POST /api/archive/finalize : 小说正式完结时删除草稿文件

所有接口均需携带 X-Test-Passkey 请求头进行数据隔离。
"""

import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from api.deps import get_workspace
from data import draft_manager
from data.random_ideas_manager import get_random_ideas_manager

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/archive", tags=["archive"])


class SaveDraftRequest(BaseModel):
    """存档请求体 — 前端推送整本书的全部进度数据。"""

    step: int = Field(default=0, ge=0, le=4, description="当前向导步骤")
    style: dict | None = Field(default=None, description="风格配置")
    world: dict | None = Field(default=None, description="世界观设定")
    world_description: str = Field(default="", description="脑洞世界观文本")
    characters: list[dict] = Field(default_factory=list, description="已生成的角色列表")
    plot: dict | None = Field(default=None, description="剧情大纲")
    plot_idea: str = Field(default="", description="AI 推演大纲文本")
    chapter: dict | None = Field(default=None, description="当前章节")
    chapters: list[dict] = Field(default_factory=list, description="已生成并保存的章节列表")
    timeline: list[dict] = Field(default_factory=list, description="时间线记忆")
    novel_title: str = Field(default="", description="智能生成的书名")
    max_unlocked_step: int = Field(default=0, ge=0, le=4, description="最大已解锁步骤")
    chapter_outline: dict | None = Field(default=None, description="章内细纲")
    generation_config: dict | None = Field(default=None, description="生成配置")
    male_lead_name: str | None = Field(default=None, description="导演模式男主名")
    female_lead_name: str | None = Field(default=None, description="导演模式女主名")
    temp_injection: str | None = Field(default=None, description="临时加戏指令")
    world_style_hint: str = Field(default="", description="步骤缓存")
    character_extra_hint: str = Field(default="", description="步骤缓存")
    plot_hint: str = Field(default="", description="步骤缓存")
    chapter_prev_summary: str = Field(default="", description="步骤缓存")
    source_inspiration_id: str = Field(
        default="", description="开书时使用的脑洞灵感 ID（阅后即焚用）"
    )
    volume_summaries: list[dict] = Field(default_factory=list, description="卷级摘要列表")
    novel_summary: dict | None = Field(default=None, description="全书级摘要")


@router.get("/load")
async def load_draft(workspace: str = Depends(get_workspace)) -> dict:
    """加载后端物理草稿。

    前端首次打开时调用此接口。
    若 current_draft.json 存在则返回其全部数据；
    否则返回 {"draft": null} 表明无草稿。
    """
    try:
        data = draft_manager.load(workspace)
        if data is None:
            return {"draft": None}
        return {"draft": data}
    except Exception as exc:
        logger.exception("加载草稿异常")
        raise HTTPException(status_code=500, detail=f"加载草稿失败: {exc}") from exc


@router.post("/save")
async def save_draft(req: SaveDraftRequest, workspace: str = Depends(get_workspace)) -> dict:
    """前端主动推送进度到后端物理草稿箱。

    每次成功生成世界观 / 批量生成角色 / 推演大纲 / 生成章节后调用，
    将整本书的快照写入 current_draft.json。
    """
    try:
        draft_manager.save(req.model_dump(), workspace)
        return {"ok": True}
    except Exception as exc:
        logger.exception("存档失败")
        raise HTTPException(status_code=500, detail=f"存档失败: {exc}") from exc


@router.patch("/save")
async def save_draft_incremental(
    body: dict, workspace: str = Depends(get_workspace)
) -> dict:
    """增量存档 — 只传输变化的字段，后端合并到已有草稿。

    前端 change-detection 检测到哪些字段发生变化后，
    只将变化的字段通过此接口发送，减少传输量。
    后端加载已有草稿 → 合并变化字段 → 回写。
    """
    try:
        draft_manager.merge_draft(body, workspace)
        return {"ok": True}
    except Exception as exc:
        logger.exception("增量存档失败")
        raise HTTPException(status_code=500, detail=f"增量存档失败: {exc}") from exc


@router.post("/finalize")
async def finalize_novel(body: dict, workspace: str = Depends(get_workspace)) -> dict:
    """小说正式完结，删除后端物理草稿文件 + 阅后即焚（物理删除被消耗的灵感脑洞）。

    请求体（可选）：
    - source_inspiration_id: 开书时使用的脑洞灵感 ID，传入后触发物理删除

    双重操作：
    1. 删除 current_draft.json 草稿文件
    2. 若 source_inspiration_id 非空，则去 random_ideas.json 中物理删除该脑洞
    """
    try:
        source_inspiration_id = body.get("source_inspiration_id", "")

        # 操作 1：删除物理草稿文件
        draft_manager.delete(workspace)

        # 操作 2：阅后即焚 — 物理删除被消耗的脑洞灵感
        if source_inspiration_id:
            manager = get_random_ideas_manager()
            deleted = await manager.delete_idea(source_inspiration_id, workspace)
            if deleted:
                logger.info(
                    "完结时阅后即焚: 脑洞 %s 已物理删除 (workspace=%s)",
                    source_inspiration_id,
                    workspace,
                )

        return {"ok": True}
    except Exception as exc:
        logger.exception("完结删除草稿失败")
        raise HTTPException(status_code=500, detail=f"完结删除草稿失败: {exc}") from exc


@router.get("/exists")
async def draft_exists(workspace: str = Depends(get_workspace)) -> dict:
    """快速检查是否存在草稿。"""
    return {"exists": draft_manager.exists(workspace)}


# ── 按章存取 API（百万字长篇核心） ─────────────────────────


@router.get("/chapters")
async def list_chapters(workspace: str = Depends(get_workspace)) -> dict:
    """获取所有章节的元数据列表（不含 content）。

    前端用此接口渲染章节目录/导航，无需加载全部正文。
    """
    try:
        metas = draft_manager.list_chapters(workspace)
        return {"chapters": metas}
    except Exception as exc:
        logger.exception("获取章节列表失败")
        raise HTTPException(status_code=500, detail=f"获取章节列表失败: {exc}") from exc


@router.get("/chapter/{chapter_number}")
async def load_chapter(chapter_number: int, workspace: str = Depends(get_workspace)) -> dict:
    """加载单章正文。

    前端在用户点击某章时按需调用，避免一次性加载全部章节。
    """
    try:
        data = draft_manager.load_chapter(chapter_number, workspace)
        if data is None:
            return {"chapter": None}
        return {"chapter": data}
    except Exception as exc:
        logger.exception("加载章节失败: 第%d章", chapter_number)
        raise HTTPException(status_code=500, detail=f"加载章节失败: {exc}") from exc


@router.post("/chapter/{chapter_number}")
async def save_chapter(
    chapter_number: int, body: dict, workspace: str = Depends(get_workspace)
) -> dict:
    """保存单章正文。

    前端在章节生成完成或用户编辑后调用。
    """
    try:
        draft_manager.save_chapter(chapter_number, body, workspace)
        return {"ok": True}
    except Exception as exc:
        logger.exception("保存章节失败: 第%d章", chapter_number)
        raise HTTPException(status_code=500, detail=f"保存章节失败: {exc}") from exc


@router.delete("/chapter/{chapter_number}")
async def delete_chapter(chapter_number: int, workspace: str = Depends(get_workspace)) -> dict:
    """删除单章正文。"""
    try:
        draft_manager.delete_chapter(chapter_number, workspace)
        return {"ok": True}
    except Exception as exc:
        logger.exception("删除章节失败: 第%d章", chapter_number)
        raise HTTPException(status_code=500, detail=f"删除章节失败: {exc}") from exc
