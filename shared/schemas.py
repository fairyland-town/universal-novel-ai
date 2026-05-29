from __future__ import annotations
"""共享数据模型定义。

所有核心业务实体（WorldSetting, Character 等）在此集中定义，
供 frontend、backend、engine 各层引用，严禁重复定义。
"""

from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from pydantic import BaseModel, Field


class WorldSetting(BaseModel):
    """世界观设定。"""

    id: str = Field(default_factory=lambda: str(uuid4()))
    name: str = Field(..., min_length=1, max_length=100, description="世界名称")
    novel_title: str = Field(default="", max_length=200, description="AI 智能生成的网文书名")
    power_system: list[str] = Field(default_factory=list, description="力量体系")
    core_rules: str = Field(default="", description="核心规则")
    historical_background: str = Field(default="", description="历史背景")
    geography: list[str] = Field(default_factory=list, description="地理环境")
    technological_level: Optional[str] = Field(default=None, description="科技水平")
    cultural_features: list[str] = Field(default_factory=list, description="文化特征")
    world_tone: Optional[str] = Field(default=None, description="世界基调")
    version: int = Field(default=1, ge=1, description="版本号")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    def __hash__(self) -> int:
        return hash(self.id)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, WorldSetting):
            return NotImplemented
        return self.id == other.id


class Character(BaseModel):
    """角色设定 — 标准人物卡模型。

    核心字段对照：
    - name: 姓名
    - gender: 性别
    - occupation: 职业/身份
    - personality: 性格
    - background_story: 背景故事
    - abilities: 核心能力/金手指
    """

    id: str = Field(default_factory=lambda: str(uuid4()))
    world_id: str = Field(..., description="所属世界观 ID")
    name: str = Field(..., min_length=1, max_length=50, description="姓名")
    age: Optional[int] = Field(default=None, ge=0, le=10000, description="年龄")
    gender: Optional[str] = Field(default=None, description="性别")
    personality: list[str] = Field(default_factory=list, description="性格")
    occupation: Optional[str] = Field(default=None, description="职业/身份")
    abilities: list[str] = Field(default_factory=list, description="核心能力/金手指")
    background_story: str = Field(default="", description="背景故事")
    appearance: Optional[str] = Field(default=None, description="外貌描述")
    motivation: Optional[str] = Field(default=None, description="核心动机")
    faction: Optional[str] = Field(default=None, description="所属势力")
    status: str = Field(default="存活", description="当前状态")
    version: int = Field(default=1, ge=1, description="版本号")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    def __hash__(self) -> int:
        return hash(self.id)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Character):
            return NotImplemented
        return self.id == other.id


class Act(BaseModel):
    """幕/卷 — 嵌套于 PlotOutline 中使用。"""

    title: str = Field(..., min_length=1, max_length=100, description="幕/卷标题")
    summary: str = Field(default="", description="本幕概要")
    order: int = Field(..., ge=1, description="排序序号")
    planned_chapters: Optional[int] = Field(default=None, ge=1, description="预计章节数")


class StoryArc(BaseModel):
    """故事弧线 — 超长篇小说的核心结构单元（50-100 章为一个弧线）。"""

    id: str = Field(default_factory=lambda: str(uuid4()))
    title: str = Field(..., min_length=1, max_length=100, description="弧线标题")
    summary: str = Field(default="", max_length=2000, description="弧线概要（200-500字）")
    order: int = Field(..., ge=1, description="弧线序号")
    planned_chapters: int = Field(default=50, ge=10, le=200, description="预计章节数")
    start_chapter: int = Field(default=1, ge=1, description="起始章节号")
    end_chapter: Optional[int] = Field(default=None, description="结束章节号（完成后填充）")
    status: str = Field(default="planned", description="状态: planned/active/completed")
    core_conflict: str = Field(default="", max_length=1000, description="本弧线核心冲突")
    key_characters: list[str] = Field(default_factory=list, description="本弧线重点角色")
    resolution: str = Field(default="", max_length=1000, description="弧线收束条件/预期结局")


class ArcSummary(BaseModel):
    """弧线级摘要 — 50-100 章的压缩记忆。"""

    arc_id: str = Field(..., description="关联弧线 ID")
    arc_title: str = Field(default="", description="弧线标题")
    start_chapter: int = Field(..., description="起始章节号")
    end_chapter: int = Field(..., description="结束章节号")
    summary: str = Field(default="", max_length=3000, description="弧线级摘要（500-1000字）")
    key_events: list[str] = Field(default_factory=list, description="关键事件列表")
    character_arcs: list[str] = Field(default_factory=list, description="角色弧线变化")


class PlotOutline(BaseModel):
    """剧情大纲。"""

    id: str = Field(default_factory=lambda: str(uuid4()))
    world_id: str = Field(..., description="关联世界观 ID")
    main_characters: list[str] = Field(default_factory=list, description="主要角色 ID 列表")
    core_conflict: str = Field(default="", description="核心冲突")
    acts: list[Act] = Field(default_factory=list, description="分幕/分卷列表")
    arcs: list[StoryArc] = Field(default_factory=list, description="故事弧线列表（超长篇用）")
    current_arc_index: int = Field(default=0, ge=0, description="当前活跃弧线索引")
    theme: Optional[str] = Field(default=None, description="主题主旨")
    narrative_perspective: Optional[str] = Field(default=None, description="叙事视角")
    version: int = Field(default=1, ge=1, description="版本号")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    def __hash__(self) -> int:
        return hash(self.id)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, PlotOutline):
            return NotImplemented
        return self.id == other.id


class ChapterOutlineItem(BaseModel):
    """章节细分小节 — 章内细纲的单个情节片段。"""

    order: int = Field(..., ge=1, description="小节序号")
    title: str = Field(
        ..., min_length=1, max_length=200, description="小节标题（如：主角前往黑市）"
    )
    description: str = Field(default="", max_length=500, description="小节详细描述/预期展开")


class ChapterOutline(BaseModel):
    """章内细纲 — 由 AI 生成的 3~4 个细分情节小节，用户可干预编辑后用于扩写。"""

    chapter_number: int = Field(..., ge=1, description="章节序号")
    title: str = Field(..., min_length=1, max_length=200, description="章节标题")
    items: list[ChapterOutlineItem] = Field(
        ..., min_length=2, max_length=8, description="情节小节列表（通常 3~4 个）"
    )


class ChapterMeta(BaseModel):
    """章节元数据 — 不含正文 content，用于章节列表索引和 localStorage 轻量存储。

    百万字长篇场景下，content 可达数 MB，必须按章存储在后端；
    前端 localStorage 只保存 ChapterMeta 列表（几十 KB）。
    """

    id: str = Field(default_factory=lambda: str(uuid4()))
    plot_id: str = Field(default="", description="关联大纲 ID")
    act_order: Optional[int] = Field(default=None, ge=1, description="所属幕序号")
    chapter_number: int = Field(..., ge=1, description="章节序号")
    title: str = Field(..., min_length=1, max_length=200, description="章节名")
    word_count: int = Field(default=0, ge=0, description="字数统计")
    summary: Optional[str] = Field(default=None, description="章节摘要")
    status: str = Field(
        default="drafting", description="状态：drafting / outline_ready / completed"
    )
    version: int = Field(default=1, ge=1, description="版本号")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    def to_chapter(self, content: str = "") -> "Chapter":
        """从 ChapterMeta 构建完整 Chapter 对象（注入 content）。"""
        return Chapter(
            id=self.id,
            plot_id=self.plot_id,
            act_order=self.act_order,
            chapter_number=self.chapter_number,
            title=self.title,
            content=content,
            word_count=self.word_count,
            summary=self.summary,
            status=self.status,
            version=self.version,
            created_at=self.created_at,
            updated_at=self.updated_at,
        )

    def __hash__(self) -> int:
        return hash(self.id)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, ChapterMeta):
            return NotImplemented
        return self.id == other.id


class Chapter(BaseModel):
    """章节内容（含正文）。"""

    id: str = Field(default_factory=lambda: str(uuid4()))
    plot_id: str = Field(default="", description="关联大纲 ID")
    act_order: Optional[int] = Field(default=None, ge=1, description="所属幕序号")
    chapter_number: int = Field(..., ge=1, description="章节序号")
    title: str = Field(..., min_length=1, max_length=200, description="章节名")
    content: str = Field(default="", description="正文")
    word_count: int = Field(default=0, ge=0, description="字数统计")
    summary: Optional[str] = Field(default=None, description="章节摘要")
    status: str = Field(
        default="drafting", description="状态：drafting / outline_ready / completed"
    )
    version: int = Field(default=1, ge=1, description="版本号")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    def to_meta(self) -> "ChapterMeta":
        """提取不含正文的 ChapterMeta。"""
        return ChapterMeta(
            id=self.id,
            plot_id=self.plot_id,
            act_order=self.act_order,
            chapter_number=self.chapter_number,
            title=self.title,
            word_count=self.word_count,
            summary=self.summary,
            status=self.status,
            version=self.version,
            created_at=self.created_at,
            updated_at=self.updated_at,
        )

    def __hash__(self) -> int:
        return hash(self.id)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Chapter):
            return NotImplemented
        return self.id == other.id


# ------------------------------------------------------------------
# 章节生成配置
# ------------------------------------------------------------------


class GenerationConfig(BaseModel):
    """章节生成的全局配置参数。"""

    target_total_chapters: Optional[int] = Field(
        default=None, ge=1, description="预期完结章数（为空则表示未设定）"
    )
    words_per_chapter: int = Field(default=3000, ge=500, le=50000, description="单章目标字数")

    # ── 导演模式参数 ─────────────────────────────────────────
    male_lead_name: Optional[str] = Field(
        default=None, max_length=50, description="【导演模式】男主自定义名字"
    )
    female_lead_name: Optional[str] = Field(
        default=None, max_length=50, description="【导演模式】女主自定义名字"
    )
    temp_injection: Optional[str] = Field(
        default=None, max_length=1000, description="【导演模式】本章临时加戏指令"
    )


# ------------------------------------------------------------------
# 风格分析
# ------------------------------------------------------------------


class StyleAnalysis(BaseModel):
    """LLM 分析爆款文段后提取的风格特征。"""

    writing_style: str = Field(
        default="", description="文风特点（如短句密集、大量心理描写、口语化等）"
    )
    pacing: str = Field(default="", description="节奏特点（如快节奏冲突推进、慢热细腻铺垫）")
    characteristics: str = Field(
        default="", description="行文特点（如大量环境描写烘托气氛、对话推进剧情等）"
    )


class TimelineEntry(BaseModel):
    """时间线条目 — 记录每章的关键剧情摘要与状态变更，支撑长篇连载的长时记忆。"""

    chapter_number: int = Field(..., ge=1, description="章节序号")
    summary: str = Field(default="", description="本章剧情摘要（50-150字）")
    state_changes: str = Field(
        default="",
        description="关键状态变更（如「陈凡获得燃血剑；黑山老祖陨落；苏瑶突破金丹期」）",
    )
    version: int = Field(default=1, ge=1, description="版本号")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class VolumeSummary(BaseModel):
    """卷级摘要 — 每 10-20 章合并一次，用于长篇小说的中期记忆。

    百万字长篇场景下，单章摘要累积到 100+ 条后无法全部注入 prompt。
    卷级摘要将 10-20 章的详细摘要压缩为 200-400 字的中期记忆。
    """

    volume_number: int = Field(..., ge=1, description="卷序号")
    start_chapter: int = Field(..., ge=1, description="起始章节号")
    end_chapter: int = Field(..., ge=1, description="结束章节号")
    title: str = Field(default="", description="卷标题")
    summary: str = Field(default="", description="卷级剧情摘要（200-400字）")
    key_events: list[str] = Field(default_factory=list, description="关键事件列表")
    version: int = Field(default=1, ge=1, description="版本号")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class NovelSummary(BaseModel):
    """全书级摘要 — 核心主线 100-200 字。

    随时可供 prompt 注入，帮助 LLM 理解全书主旨和走向。
    """

    title: str = Field(default="", description="书名")
    summary: str = Field(default="", description="全书核心主线摘要（100-200字）")
    genre: str = Field(default="", description="类型")
    total_chapters: int = Field(default=0, description="当前总章数")
    version: int = Field(default=1, ge=1, description="版本号")
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class StyleProfile(BaseModel):
    """全局风格配置 — 用户选择的类型 + LLM 分析结果 + 组合的系统指令。"""

    genre: str = Field(
        default="通用", description="用户选择的类型（男频网文/女频言情/日系轻小说等）"
    )
    raw_text: str = Field(default="", description="用户粘贴的爆款参考文段原文")
    analysis: StyleAnalysis = Field(default_factory=StyleAnalysis, description="LLM 分析结果")
    style_prompt: str = Field(default="", description="组合后的系统指令，注入到后续所有生成 prompt")
    custom_style_input: str = Field(
        default="", description="自定义风格微调内容；当流派为『通用』时作为核心风格底座"
    )
    reference_text: str = Field(
        default="", description="供 AI 分析的参考文段（『通用』流派下优先级2的粘贴文本）"
    )
    version: int = Field(default=1, ge=1)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
