from __future__ import annotations

"""业务编排服务 — 串联 Prompt 管理、LLM 调用与数据模型组装。"""

import json
import logging
import re
from typing import AsyncGenerator

from engine.llm_client import LLMClient, LLMClientError
from engine.prompt_manager import PromptManager
from engine.token_budget import TokenBudget
from shared.schemas import (
    Act,
    ArcSummary,
    Chapter,
    ChapterOutline,
    ChapterOutlineItem,
    Character,
    PlotOutline,
    StoryArc,
    StyleAnalysis,
    StyleProfile,
    TimelineEntry,
    WorldSetting,
)

logger = logging.getLogger(__name__)


def _extract_json(raw: str) -> str:
    """从 LLM 输出中提取纯 JSON 字符串（去掉 Markdown 代码块包裹等干扰）。

    支持提取：
    - Markdown 代码块包裹的 JSON（```json ... ```）
    - 顶层 JSON 数组 [...]
    - 顶层 JSON 对象 {...}

    【重要】使用 json.JSONDecoder.raw_decode 精准提取第一个
    完整的 JSON 对象/数组，避免贪婪匹配导致的 "Extra data" 错误。
    """
    import json as _json_mod

    # 第 1 步：尝试匹配 ```json ... ``` 代码块
    m = re.search(r"```(?:json)?\s*\n?(.*?)\n?```", raw, re.DOTALL)
    if m:
        candidate = m.group(1).strip()
        # 验证是否为有效 JSON
        try:
            _json_mod.loads(candidate)
            return candidate
        except _json_mod.JSONDecodeError:
            pass  # 可能是块内包含非 JSON 内容，继续尝试
        # 尝试 raw_decode 提取第一个有效 JSON
        try:
            decoder = _json_mod.JSONDecoder()
            obj, pos = decoder.raw_decode(candidate)
            return candidate[:pos]
        except (_json_mod.JSONDecodeError, Exception):
            # 降级：用正则提取候选文本中的 JSON
            m2 = re.search(r"(\{.*\}|\[.*\])", candidate, re.DOTALL)
            if m2:
                candidate = m2.group(1)
                try:
                    decoder = _json_mod.JSONDecoder()
                    obj, pos = decoder.raw_decode(candidate)
                    return candidate[:pos]
                except (_json_mod.JSONDecodeError, Exception):
                    pass

    # 第 2 步：判断 { 和 [ 哪个先出现，优先尝试匹配外层结构
    # 修复：当 LLM 返回 JSON 数组（批量角色）时，对象优先会错误地只提取
    # 数组中的第一个对象，导致角色丢失。通过比较 { 和 [ 的位置来确定外层结构。
    obj_start = raw.find("{")
    arr_start = raw.find("[")

    if arr_start >= 0 and (obj_start < 0 or arr_start < obj_start):
        # [ 出现在 { 之前 → 外层是数组 → 优先尝试解析数组
        try:
            decoder = _json_mod.JSONDecoder()
            obj, pos = decoder.raw_decode(raw, arr_start)
            return raw[arr_start : arr_start + pos]
        except (_json_mod.JSONDecodeError, Exception):
            pass
        # 数组解析失败，降级尝试对象
        if obj_start >= 0:
            try:
                decoder = _json_mod.JSONDecoder()
                obj, pos = decoder.raw_decode(raw, obj_start)
                return raw[obj_start : obj_start + pos]
            except (_json_mod.JSONDecodeError, Exception):
                pass
    elif obj_start >= 0:
        # { 出现在 [ 之前或无 [ → 外层是对象 → 优先尝试解析对象
        try:
            decoder = _json_mod.JSONDecoder()
            obj, pos = decoder.raw_decode(raw, obj_start)
            return raw[obj_start : obj_start + pos]
        except (_json_mod.JSONDecodeError, Exception):
            pass
        # 对象解析失败，降级尝试数组
        if arr_start >= 0:
            try:
                decoder = _json_mod.JSONDecoder()
                obj, pos = decoder.raw_decode(raw, arr_start)
                return raw[arr_start : arr_start + pos]
            except (_json_mod.JSONDecodeError, Exception):
                pass

    # 第 4 步：兜底 — 用正则贪婪匹配（旧逻辑，作为最后手段）
    m = re.search(r"```(?:json)?\s*\n?(.*?)\n?```", raw, re.DOTALL)
    if m:
        return m.group(1).strip()
    m = re.search(r"\[.*\]", raw, re.DOTALL)
    if m:
        return m.group(0).strip()
    m = re.search(r"\{.*\}", raw, re.DOTALL)
    if m:
        return m.group(0).strip()
    return raw.strip()


class GenerationServiceError(Exception):
    """生成服务异常基类。"""


class GenerationService:
    """世界观 / 角色 / 剧情等生成业务编排。"""

    def __init__(
        self,
        llm_client: LLMClient | None = None,
        prompt_manager: PromptManager | None = None,
    ) -> None:
        self._llm = llm_client or LLMClient()
        self._pm = prompt_manager or PromptManager()

    # ------------------------------------------------------------------
    # 世界观生成
    # ------------------------------------------------------------------

    # ------------------------------------------------------------------
    # 风格分析
    # ------------------------------------------------------------------

    async def analyze_style(self, genre: str, raw_text: str) -> StyleProfile:
        """调用 LLM 分析爆款文段，返回 StyleProfile（含组合 style_prompt）。"""
        system_prompt = (
            "你是一位资深文学编辑与风格分析师。"
            "你会从给定的小说文段中精准分析作者的文风、节奏和行文特点。"
        )
        user_prompt = (
            f"请分析以下爆款小说文段的风格特征。\n\n"
            f"【文段】\n{raw_text[:2000]}\n\n"
            f"请严格按以下 JSON 格式输出（不要包含 Markdown 代码块标记）：\n"
            f'{{"writing_style":"文风特点描述（如：短句密集、大量心理描写、口语化）","pacing":"节奏特点描述（如：快节奏冲突推进、慢热细腻铺垫）","characteristics":"行文特点描述（如：大量环境描写烘托气氛、对话推进剧情）"}}'
        )

        try:
            raw = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"风格分析失败: {exc}") from exc

        data = self._parse_json(raw, "style_analysis")

        analysis = StyleAnalysis(
            writing_style=data.get("writing_style", ""),
            pacing=data.get("pacing", ""),
            characteristics=data.get("characteristics", ""),
        )

        # 组合 style_prompt
        style_prompt_parts = [f"文风：{analysis.writing_style}"]
        if analysis.pacing:
            style_prompt_parts.append(f"节奏：{analysis.pacing}")
        if analysis.characteristics:
            style_prompt_parts.append(f"行文特点：{analysis.characteristics}")

        return StyleProfile(
            genre=genre,
            raw_text=raw_text[:2000],
            analysis=analysis,
            style_prompt="\n".join(style_prompt_parts),
        )

    async def generate_world(
        self,
        user_input: str,
        style_hint: str = "",
        style_profile: StyleProfile | None = None,
    ) -> WorldSetting:
        """生成世界观设定。"""
        system_prompt = self._pm.build_world_system_prompt(style_hint, style_profile)
        user_prompt = self._pm.build_world_user_prompt(user_input)

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"世界观生成失败: {exc}") from exc

        data = self._parse_json(raw_text, "world")
        return WorldSetting(
            name=data.get("name", user_input[:50]),
            novel_title=data.get("novel_title", ""),
            power_system=data.get("power_system", []),
            core_rules=data.get("core_rules", raw_text[:500]),
            historical_background=data.get("historical_background", raw_text[:500]),
            geography=data.get("geography", []),
            technological_level=data.get("technological_level"),
            cultural_features=data.get("cultural_features", []),
            world_tone=data.get("world_tone"),
        )

    # ------------------------------------------------------------------
    # 角色生成
    # ------------------------------------------------------------------

    async def generate_character(
        self,
        world_setting: WorldSetting,
        character_hint: str,
        style_profile: StyleProfile | None = None,
        male_lead_name: str | None = None,
        female_lead_name: str | None = None,
    ) -> Character:
        """基于世界观生成角色设定。

        支持【导演模式】主角定制：
        - male_lead_name / female_lead_name 传递到 System Prompt 强制约束。
        """
        world_context = self._pm.build_world_context(world_setting)
        system_prompt = self._pm.build_character_system_prompt(
            style_profile,
            male_lead_name=male_lead_name,
            female_lead_name=female_lead_name,
        )
        user_prompt = self._pm.build_character_user_prompt(world_context, character_hint)

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"角色生成失败: {exc}") from exc

        data = self._parse_json(raw_text, "character")
        return Character(
            world_id=world_setting.id,
            name=data.get("name", character_hint[:50]),
            age=data.get("age"),
            gender=data.get("gender"),
            personality=data.get("personality", []),
            occupation=data.get("occupation"),
            abilities=data.get("abilities", []),
            background_story=data.get("background_story", raw_text[:500]),
            appearance=data.get("appearance"),
            motivation=data.get("motivation", raw_text[:200]),
            faction=data.get("faction"),
        )

    async def generate_main_characters_batch(
        self,
        world_setting: WorldSetting,
        style_profile: StyleProfile | None = None,
        names: list[str] | None = None,
    ) -> list[Character]:
        """批量生成角色 — 一次 LLM 调用生成完整人物卡数组。

        核心逻辑：
        - 若 names 非空 → AI 必须为列表中每个名字生成标准人物卡
        - 若 names 为空/None → AI 根据世界观自然衍生一男一女核心主角
        """
        world_context = self._pm.build_world_context(world_setting)
        system_prompt = self._pm.build_batch_characters_system_prompt(
            style_profile,
            names=names,
        )
        user_prompt = self._pm.build_batch_characters_user_prompt(world_context)

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"批量角色生成失败: {exc}") from exc

        data_list = self._parse_json(raw_text, "characters_batch")
        if isinstance(data_list, dict):
            # 兜底：如果 LLM 返回的是 {characters: [...]} 而不是纯数组
            data_list = data_list.get("characters", data_list.get("roles", [data_list]))

        if not isinstance(data_list, list):
            logger.warning("批量角色生成返回非数组，降级: %s", raw_text[:200])
            return []

        characters: list[Character] = []
        for data in data_list:
            if not data.get("name"):
                continue
            characters.append(
                Character(
                    world_id=world_setting.id,
                    name=data.get("name", "未命名"),
                    age=data.get("age"),
                    gender=data.get("gender"),
                    personality=data.get("personality", []),
                    occupation=data.get("occupation"),
                    abilities=data.get("abilities", []),
                    background_story=data.get("background_story", ""),
                    appearance=data.get("appearance"),
                    motivation=data.get("motivation"),
                    faction=data.get("faction"),
                )
            )

        return characters

    async def generate_extra_character(
        self,
        world_setting: WorldSetting,
        character_hint: str,
        style_profile: StyleProfile | None = None,
    ) -> Character:
        """生成配角 — 不涉及主角核心设定约束，用户自由描述。"""
        world_context = self._pm.build_world_context(world_setting)
        system_prompt = self._pm.build_extra_character_system_prompt(style_profile)
        user_prompt = self._pm.build_extra_character_user_prompt(world_context, character_hint)

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"配角生成失败: {exc}") from exc

        data = self._parse_json(raw_text, "extra_character")
        return Character(
            world_id=world_setting.id,
            name=data.get("name", character_hint[:50]),
            age=data.get("age"),
            gender=data.get("gender"),
            personality=data.get("personality", []),
            occupation=data.get("occupation"),
            abilities=data.get("abilities", []),
            background_story=data.get("background_story", raw_text[:500]),
            appearance=data.get("appearance"),
            motivation=data.get("motivation", raw_text[:200]),
            faction=data.get("faction"),
        )

    # ------------------------------------------------------------------
    # 剧情大纲生成
    # ------------------------------------------------------------------

    async def generate_plot(
        self,
        world_setting: WorldSetting,
        characters: list[Character],
        plot_hint: str,
        style_profile: StyleProfile | None = None,
    ) -> PlotOutline:
        """基于世界观和角色生成剧情大纲。"""
        world_context = self._pm.build_world_context(world_setting)
        characters_context = self._pm.build_characters_context(characters)
        system_prompt = self._pm.build_plot_system_prompt(style_profile)
        user_prompt = self._pm.build_plot_user_prompt(
            world_context,
            characters_context,
            plot_hint,
        )

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"剧情生成失败: {exc}") from exc

        data = self._parse_json(raw_text, "plot")
        acts_data = data.get("acts", [])
        acts = [
            Act(
                title=a.get("title", f"第{i + 1}幕"),
                summary=a.get("summary", ""),
                order=a.get("order", i + 1),
                planned_chapters=a.get("planned_chapters"),
            )
            for i, a in enumerate(acts_data)
        ]

        return PlotOutline(
            world_id=world_setting.id,
            main_characters=[ch.id for ch in characters],
            core_conflict=data.get("core_conflict", raw_text[:300]),
            acts=acts
            or [
                Act(title="开端", summary=raw_text[:200], order=1),
                Act(
                    title="发展",
                    summary=raw_text[200:400] if len(raw_text) > 200 else raw_text[:200],
                    order=2,
                ),
                Act(
                    title="高潮与结局",
                    summary=raw_text[400:600] if len(raw_text) > 400 else raw_text[:200],
                    order=3,
                ),
            ],
            theme=data.get("theme"),
            narrative_perspective=data.get("narrative_perspective"),
        )

    # ------------------------------------------------------------------
    # 时间线与记忆系统 — 记忆提取引擎
    # ------------------------------------------------------------------

    async def generate_timeline_update(
        self,
        chapter_content: str,
        chapter_number: int,
        world_setting: WorldSetting,
        characters: list[Character],
    ) -> TimelineEntry:
        """调用大模型阅读刚生成的章节正文，提取【本章剧情摘要】和【关键状态变更】。

        这是时间线记忆系统的核心引擎——每次写完一章后调用，
        将输出持久化到 timeline 数组中，供后续章节的 prompt 注入使用。
        """
        world_ctx = self._pm.build_world_context(world_setting)
        char_ctx = self._pm.build_characters_context(characters)

        system_prompt = (
            "你是一位资深小说编辑与剧情分析师。"
            "你的任务是从给定的小说章节正文中，精准提取两个关键信息：\n"
            "1. 本章剧情摘要 — 用 50~150 字概括本章的核心剧情推进。\n"
            "2. 关键状态变更 — 列出本章中发生的不可逆变化，"
            "例如：角色死亡、获得宝物、突破境界、势力覆灭、重大真相揭露等。\n"
            "请用简洁的分号分隔多个变更。\n"
            "请严格按 JSON 格式输出，不要包含 Markdown 代码块标记。"
        )
        user_prompt = (
            f"【世界观背景】\n{world_ctx[:500]}\n\n"
            f"【主要角色】\n{char_ctx[:1000]}\n\n"
            f"【第 {chapter_number} 章正文】\n{chapter_content[:6000]}\n\n"
            f"请分析以上章节，输出以下 JSON：\n"
            f'{{"summary":"本章剧情摘要（50-150字）","state_changes":"关键状态变更，多个用；分隔"}}'
        )

        try:
            raw = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"时间线记忆提取失败: {exc}") from exc

        data = self._parse_json(raw, "timeline_update")
        return TimelineEntry(
            chapter_number=chapter_number,
            summary=data.get("summary", chapter_content[:200]),
            state_changes=data.get("state_changes", ""),
        )

    # ------------------------------------------------------------------
    # 分层记忆系统 — 卷级摘要 & 全书摘要生成
    # ------------------------------------------------------------------

    async def generate_volume_summary(
        self,
        volume_number: int,
        start_chapter: int,
        end_chapter: int,
        chapter_summaries: list[dict],
        world_setting: WorldSetting | None = None,
    ) -> dict:
        """将 10-20 章的详细摘要合并为卷级摘要（200-400 字）。

        Args:
            volume_number: 卷序号
            start_chapter: 起始章节号
            end_chapter: 结束章节号
            chapter_summaries: 本卷各章的摘要列表 [{chapter_number, summary, state_changes}]
            world_setting: 可选的世界观设定（辅助 LLM 理解上下文）

        Returns:
            {title, summary, key_events}
        """
        chapters_text = "\n".join(
            f"第{c['chapter_number']}章：{c.get('summary', '')} | 状态：{c.get('state_changes', '')}"
            for c in chapter_summaries
        )

        system_prompt = (
            "你是一位资深小说编辑。你的任务是将多章的详细摘要合并为一个卷级摘要。\n"
            "要求：\n"
            "1. 用 200-400 字概括本卷的核心剧情走向\n"
            "2. 提取 3-5 个关键事件（每条不超过 20 字）\n"
            "3. 为本卷起一个简短标题（不超过 15 字）\n\n"
            "请严格按以下 JSON 格式输出：\n"
            '{"title":"卷标题","summary":"卷级摘要（200-400字）","key_events":["事件1","事件2","事件3"]}'
        )

        user_prompt = f"以下是第 {start_chapter} 章到第 {end_chapter} 章的剧情摘要：\n\n{chapters_text}"

        try:
            raw = await self._llm.generate(prompt=user_prompt, system_prompt=system_prompt)
        except LLMClientError as exc:
            raise GenerationServiceError(f"卷级摘要生成失败: {exc}") from exc

        data = self._parse_json(raw, "volume_summary")
        return {
            "volume_number": volume_number,
            "start_chapter": start_chapter,
            "end_chapter": end_chapter,
            "title": data.get("title", f"第{volume_number}卷"),
            "summary": data.get("summary", ""),
            "key_events": data.get("key_events", []),
        }

    async def generate_novel_summary(
        self,
        title: str,
        genre: str,
        total_chapters: int,
        volume_summaries: list[dict],
        world_description: str = "",
    ) -> dict:
        """基于卷级摘要生成全书级摘要（100-200 字）。

        Args:
            title: 书名
            genre: 类型
            total_chapters: 当前总章数
            volume_summaries: 卷级摘要列表 [{volume_number, title, summary}]
            world_description: 世界观描述（可选）

        Returns:
            {title, summary, genre, total_chapters}
        """
        volumes_text = "\n".join(
            f"第{v['volume_number']}卷《{v.get('title', '')}》：{v.get('summary', '')}"
            for v in volume_summaries
        )

        system_prompt = (
            "你是一位资深小说编辑。你的任务是基于各卷摘要，生成全书核心主线摘要。\n"
            "要求：用 100-200 字概括整本书的核心主线、主题和走向。\n\n"
            "请严格按以下 JSON 格式输出：\n"
            '{"summary":"全书核心主线摘要（100-200字）"}'
        )

        user_prompt = (
            f"书名：{title}\n类型：{genre}\n当前进度：{total_chapters} 章\n\n"
            f"各卷摘要：\n{volumes_text}"
        )
        if world_description:
            user_prompt += f"\n\n世界观概述：{world_description[:500]}"

        try:
            raw = await self._llm.generate(prompt=user_prompt, system_prompt=system_prompt)
        except LLMClientError as exc:
            raise GenerationServiceError(f"全书摘要生成失败: {exc}") from exc

        data = self._parse_json(raw, "novel_summary")
        return {
            "title": title,
            "summary": data.get("summary", ""),
            "genre": genre,
            "total_chapters": total_chapters,
        }

    # ------------------------------------------------------------------
    # 弧线续写引擎 (Arc Continuation Engine)
    # ------------------------------------------------------------------

    async def generate_arc_continuation(
        self,
        world_setting: WorldSetting,
        characters: list[Character],
        plot_outline: PlotOutline,
        timeline: list[TimelineEntry],
        volume_summaries: list[dict],
        novel_summary: dict | None,
        current_arcs: list[dict],
        next_arc_order: int,
        next_start_chapter: int,
    ) -> dict:
        """基于全书状态生成下一个故事弧线规划。

        Args:
            world_setting: 世界观设定
            characters: 角色列表
            plot_outline: 剧情大纲
            timeline: 全量 timeline
            volume_summaries: 卷级摘要列表
            novel_summary: 全书摘要
            current_arcs: 已规划的弧线列表
            next_arc_order: 新弧线序号
            next_start_chapter: 新弧线起始章节号

        Returns:
            新的 StoryArc 字典
        """
        budget = TokenBudget()
        pm = PromptManager

        # 构建上下文
        world_ctx = pm.build_world_context(world_setting, budget=budget)
        chars_ctx = pm.build_characters_context(characters, budget=budget)

        # 全书摘要
        novel_summary_text = ""
        if novel_summary and novel_summary.get("summary"):
            novel_summary_text = novel_summary["summary"]

        # 最近 3 卷摘要
        recent_volumes = volume_summaries[-3:] if volume_summaries else []
        recent_volumes_text = "\n".join(
            f"第{v.get('volume_number', '')}卷《{v.get('title', '')}》：{v.get('summary', '')}"
            for v in recent_volumes
        ) if recent_volumes else "暂无卷级摘要"

        # 最近 10 章 timeline
        recent_tl = timeline[-10:] if timeline else []
        recent_timeline_text = "\n".join(
            f"第{t.chapter_number}章：{t.summary}" + (f" | {t.state_changes}" if t.state_changes else "")
            for t in recent_tl
        ) if recent_tl else "暂无章节记录"

        # 已规划弧线
        current_arcs_text = "\n".join(
            f"弧线{a.get('order', '')}「{a.get('title', '')}」：{a.get('summary', '')[:100]}... [{a.get('status', '')}]"
            for a in current_arcs
        ) if current_arcs else "尚无已规划弧线"

        system_prompt = pm.build_arc_continuation_system_prompt()
        user_prompt = pm.build_arc_continuation_user_prompt(
            world_ctx, chars_ctx, novel_summary_text,
            recent_volumes_text, recent_timeline_text, current_arcs_text,
            next_arc_order, next_start_chapter,
        )

        try:
            raw = await self._llm.generate(prompt=user_prompt, system_prompt=system_prompt)
        except LLMClientError as exc:
            raise GenerationServiceError(f"弧线续写规划生成失败: {exc}") from exc

        data = self._parse_json(raw, "arc_continuation")
        return {
            "title": data.get("title", f"第{next_arc_order}弧线"),
            "summary": data.get("summary", ""),
            "order": next_arc_order,
            "planned_chapters": data.get("planned_chapters", 50),
            "start_chapter": next_start_chapter,
            "end_chapter": None,
            "status": "planned",
            "core_conflict": data.get("core_conflict", ""),
            "key_characters": data.get("key_characters", []),
            "resolution": data.get("resolution", ""),
        }

    async def generate_arc_summary(
        self,
        arc: dict,
        chapter_summaries: list[dict],
    ) -> dict:
        """将一个完整弧线（50-100章）的剧情压缩为弧线级摘要。

        Args:
            arc: 弧线信息 {title, start_chapter, end_chapter}
            chapter_summaries: 本弧线内各章的摘要列表

        Returns:
            ArcSummary 字典
        """
        chapters_text = "\n".join(
            f"第{c.get('chapter_number', '')}章：{c.get('summary', '')}"
            + (f" | {c.get('state_changes', '')}" if c.get('state_changes') else "")
            for c in chapter_summaries
        )

        system_prompt = PromptManager.build_arc_summary_system_prompt()
        user_prompt = PromptManager.build_arc_summary_user_prompt(
            arc.get("title", ""),
            arc.get("start_chapter", 1),
            arc.get("end_chapter", 1),
            chapters_text,
        )

        try:
            raw = await self._llm.generate(prompt=user_prompt, system_prompt=system_prompt)
        except LLMClientError as exc:
            raise GenerationServiceError(f"弧线级摘要生成失败: {exc}") from exc

        data = self._parse_json(raw, "arc_summary")
        return {
            "arc_id": arc.get("id", ""),
            "arc_title": arc.get("title", ""),
            "start_chapter": arc.get("start_chapter", 1),
            "end_chapter": arc.get("end_chapter", 1),
            "summary": data.get("summary", ""),
            "key_events": data.get("key_events", []),
            "character_arcs": data.get("character_arcs", []),
        }

    # ------------------------------------------------------------------
    # 章内细纲生成（路线 B 第一步）
    # ------------------------------------------------------------------

    async def generate_chapter_outline(
        self,
        world_setting: WorldSetting,
        characters: list[Character],
        plot_outline: PlotOutline,
        previous_summary: str = "",
        chapter_number: int = 1,
        style_profile: StyleProfile | None = None,
        timeline: list[TimelineEntry] | None = None,
        target_total_chapters: int | None = None,
        words_per_chapter: int = 3000,
        volume_summaries: list | None = None,
        novel_summary: object | None = None,
        arc_summaries: list | None = None,
        current_arc: object | None = None,
    ) -> ChapterOutline:
        """生成章内细纲：AI 根据当前进度生成 3~4 个细分情节小节。

        target_total_chapters: 预期完结章数，用于节奏控制指令注入。
        """
        budget = TokenBudget()
        world_ctx = self._pm.build_world_context(world_setting, budget=budget)
        chars_ctx = self._pm.build_characters_context(characters, budget=budget)
        plot_ctx = self._pm.build_plot_context(plot_outline, budget=budget)
        system_prompt = self._pm.build_chapter_outline_system_prompt(
            style_profile, timeline, volume_summaries=volume_summaries,
            novel_summary=novel_summary, arc_summaries=arc_summaries,
            current_arc=current_arc, budget=budget,
        )
        user_prompt = self._pm.build_chapter_outline_user_prompt(
            world_ctx,
            chars_ctx,
            plot_ctx,
            previous_summary,
            chapter_number,
            target_total_chapters,
            words_per_chapter=words_per_chapter,
            current_arc=current_arc,
            budget=budget,
        )

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"章内细纲生成失败: {exc}") from exc

        data = self._parse_json(raw_text, "chapter_outline")
        items_data = data.get("items", [])
        items = [
            ChapterOutlineItem(
                order=it.get("order", i + 1),
                title=it.get("title", f"小节 {i + 1}"),
                description=it.get("description", ""),
            )
            for i, it in enumerate(items_data)
        ]

        if not items:
            # 降级：生成默认细纲
            items = [
                ChapterOutlineItem(order=1, title="开篇引入", description="引入本章场景和冲突"),
                ChapterOutlineItem(order=2, title="情节发展", description="推进本章核心情节"),
                ChapterOutlineItem(order=3, title="高潮转折", description="本章高潮部分"),
                ChapterOutlineItem(order=4, title="收尾悬念", description="为下一章埋下伏笔"),
            ]

        return ChapterOutline(
            chapter_number=chapter_number,
            title=data.get("title", f"第 {chapter_number} 章"),
            items=items,
        )

    # ------------------------------------------------------------------
    # 基于细纲扩写正文（路线 B 第二步）
    # ------------------------------------------------------------------

    async def generate_chapter_from_outline(
        self,
        world_setting: WorldSetting,
        characters: list[Character],
        plot_outline: PlotOutline,
        previous_summary: str,
        chapter_number: int,
        chapter_outline: ChapterOutline,
        target_total_chapters: int | None = None,
        words_per_chapter: int = 3000,
        style_profile: StyleProfile | None = None,
        timeline: list[TimelineEntry] | None = None,
        temp_injection: str | None = None,
        volume_summaries: list | None = None,
        novel_summary: object | None = None,
        arc_summaries: list | None = None,
        current_arc: object | None = None,
    ) -> Chapter:
        """基于用户确认/编辑后的章内细纲，生成章节正文。

        支持【导演模式】临时加戏：
        - temp_injection 传递到 System Prompt 注入临时加戏指令。

        AI 严格顺着每个小节深度扩写，强制卡死字数到 words_per_chapter 左右。
        """
        budget = TokenBudget()
        world_ctx = self._pm.build_world_context(world_setting, budget=budget)
        chars_ctx = self._pm.build_characters_context(characters, budget=budget)
        plot_ctx = self._pm.build_plot_context(plot_outline, budget=budget)
        system_prompt = self._pm.build_chapter_system_prompt(
            style_profile,
            timeline,
            temp_injection=temp_injection,
            volume_summaries=volume_summaries,
            novel_summary=novel_summary,
            arc_summaries=arc_summaries,
            current_arc=current_arc,
            budget=budget,
        )
        user_prompt = self._pm.build_chapter_from_outline_user_prompt(
            world_ctx,
            chars_ctx,
            plot_ctx,
            previous_summary,
            chapter_number,
            chapter_outline,
            target_total_chapters,
            words_per_chapter,
            current_arc=current_arc,
            budget=budget,
        )

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"章节扩写失败: {exc}") from exc

        data = self._parse_json(raw_text, "chapter_from_outline")
        content = data.get("content", raw_text)

        # 字数校验：如果严重不足，在日志中警告
        actual_word_count = len(content)
        if actual_word_count < words_per_chapter * 0.5:
            logger.warning(
                "章节扩写字数严重不足: target=%d, actual=%d, ratio=%.1f%%",
                words_per_chapter,
                actual_word_count,
                actual_word_count / words_per_chapter * 100,
            )

        return Chapter(
            plot_id=plot_outline.id,
            chapter_number=chapter_number,
            title=data.get("title", f"第 {chapter_number} 章"),
            content=content,
            word_count=actual_word_count,
            summary=data.get("summary"),
            status="completed",
        )

    # ------------------------------------------------------------------
    # 章节生成（原有 — 非流式）
    # ------------------------------------------------------------------

    async def generate_chapter(
        self,
        world_setting: WorldSetting,
        characters: list[Character],
        plot_outline: PlotOutline,
        previous_summary: str = "",
        chapter_number: int = 1,
        style_profile: StyleProfile | None = None,
        timeline: list[TimelineEntry] | None = None,
        target_total_chapters: int | None = None,
        temp_injection: str | None = None,
        volume_summaries: list | None = None,
        novel_summary: object | None = None,
        arc_summaries: list | None = None,
        current_arc: object | None = None,
    ) -> Chapter:
        """基于世界观、角色和剧情节点生成章节内容。

        支持【导演模式】临时加戏：
        - temp_injection 传递到 System Prompt 注入临时加戏指令。

        timeline: 历史时间线，注入 System Prompt 作为既定事实约束。
        target_total_chapters: 预期完结章数，注入节奏控制指令。
        """
        budget = TokenBudget()
        world_ctx = self._pm.build_world_context(world_setting, budget=budget)
        chars_ctx = self._pm.build_characters_context(characters, budget=budget)
        plot_ctx = self._pm.build_plot_context(plot_outline, budget=budget)
        system_prompt = self._pm.build_chapter_system_prompt(
            style_profile,
            timeline,
            temp_injection=temp_injection,
            volume_summaries=volume_summaries,
            novel_summary=novel_summary,
            arc_summaries=arc_summaries,
            current_arc=current_arc,
            budget=budget,
        )
        user_prompt = self._pm.build_chapter_user_prompt(
            world_ctx,
            chars_ctx,
            plot_ctx,
            previous_summary,
            chapter_number,
            target_total_chapters,
            current_arc=current_arc,
            budget=budget,
        )

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"章节生成失败: {exc}") from exc

        data = self._parse_json(raw_text, "chapter")
        content = data.get("content", raw_text)

        return Chapter(
            plot_id=plot_outline.id,
            chapter_number=chapter_number,
            title=data.get("title", f"第 {chapter_number} 章"),
            content=content,
            word_count=len(content),
            summary=data.get("summary"),
            status="drafting",
        )

    # ------------------------------------------------------------------
    # 本书简介生成 (Book Description) — 步 3：剧情大纲页面
    # ------------------------------------------------------------------

    # ------------------------------------------------------------------
    # 书名再生 (Regenerate Novel Title)
    # ------------------------------------------------------------------

    async def generate_novel_title(
        self,
        world_setting: WorldSetting,
        style_profile: StyleProfile | None,
        characters: list[Character],
        plot_outline: PlotOutline | None,
    ) -> str:
        """基于当前世界观、风格、角色和剧情大纲，AI 重新生成一个带感的网文书名。"""
        world_ctx = self._pm.build_world_context(world_setting, max_len=600)
        style_text = self._pm._build_style_block(style_profile) or "（无特殊风格约束）"
        chars_ctx = self._pm.build_characters_context(characters, max_len=1000)
        plot_ctx = self._pm.build_plot_context(plot_outline) if plot_outline else "（尚在构思中）"

        user_prompt = self._pm.build_regenerate_novel_title_prompt(
            world_setting_text=world_ctx,
            style_text=style_text,
            characters_text=chars_ctx,
            plot_text=plot_ctx,
        )

        try:
            raw_text = await self._llm.generate(prompt=user_prompt)
        except LLMClientError as exc:
            raise GenerationServiceError(f"书名重新生成失败: {exc}") from exc

        return raw_text.strip()

    async def generate_book_description(
        self,
        world_setting: WorldSetting,
        style_profile: StyleProfile | None,
        characters: list[Character],
        plot_outline: PlotOutline | None,
    ) -> str:
        """基于世界观、风格、角色和剧情大纲，AI 生成 150~300 字本书简介（封底文案风格）。"""
        world_ctx = self._pm.build_world_context(world_setting, max_len=600)
        style_text = self._pm._build_style_block(style_profile) or "（无特殊风格约束）"
        chars_ctx = self._pm.build_characters_context(characters, max_len=1000)
        plot_ctx = self._pm.build_plot_context(plot_outline) if plot_outline else "（尚在构思中）"

        system_prompt, user_prompt = self._pm.build_book_description_prompt(
            world_setting_text=world_ctx,
            style_text=style_text,
            characters_text=chars_ctx,
            plot_text=plot_ctx,
        )

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"本书简介生成失败: {exc}") from exc

        return raw_text.strip()

    # ------------------------------------------------------------------
    # 剧情脑洞推演 (Story Outline Idea) — 第四步：一键智能推演大纲
    # ------------------------------------------------------------------

    async def generate_story_outline_idea(
        self,
        world_setting: WorldSetting,
        characters: list[Character],
    ) -> str:
        """基于世界观和角色卡，硬核推演一段 200~300 字的高燃剧情核心大纲。

        使用黄金三章节奏（起因/金手指觉醒 → 中期冲突/打脸 → 高潮爆发点）。
        """
        world_description = self._pm.build_world_context(world_setting, max_len=1000)
        characters_context = self._pm.build_characters_context(characters, max_len=2000)
        system_prompt = self._pm.build_story_outline_idea_system_prompt()
        user_prompt = self._pm.build_story_outline_idea_user_prompt(
            world_description, characters_context
        )

        try:
            raw_text = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"剧情脑洞推演失败: {exc}") from exc

        return raw_text.strip()

    # ------------------------------------------------------------------
    # 随机脑洞生成 (Few-Shot)
    # ------------------------------------------------------------------

    async def generate_random_idea(
        self,
        examples: list[str],
    ) -> str:
        """基于 3 条本地示例执行 Few-Shot 学习，返回 AI 生成的全新脑洞。"""
        examples_text = "\n---\n".join(f"示例 {i + 1}：{ex}" for i, ex in enumerate(examples))
        system_prompt = self._pm.build_random_idea_system_prompt()
        user_prompt = self._pm.build_random_idea_user_prompt(examples_text)

        try:
            raw = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"随机脑洞生成失败: {exc}") from exc

        return raw.strip()

    # ------------------------------------------------------------------
    # 「爆款风格」AI 脑洞生成（完整结构化）— 用于随机脑洞按钮 AI 接管模式
    # ------------------------------------------------------------------

    async def generate_random_idea_full(
        self,
        preset_context: str,
    ) -> dict:
        """基于三大爆款预设，让 AI 随机选择一个风格生成完整的结构化脑洞（含 name/emoji/description/targetPresetId/world_description）。"""
        system_prompt = self._pm.build_random_idea_full_system_prompt()
        user_prompt = self._pm.build_random_idea_full_user_prompt(preset_context)

        try:
            raw = await self._llm.generate(
                prompt=user_prompt,
                system_prompt=system_prompt,
            )
        except LLMClientError as exc:
            raise GenerationServiceError(f"爆款风格脑洞生成失败: {exc}") from exc

        data = self._parse_json(raw, "random_idea_full")

        # 补充默认值
        import uuid

        result = {
            "id": f"ai_idea_{uuid.uuid4().hex[:8]}",
            "name": data.get("name", "✨ AI 生成的爆款脑洞"),
            "emoji": data.get("emoji", "🤖"),
            "description": data.get("description", ""),
            "targetPresetId": data.get("targetPresetId", "tomato_爽文"),
            "world_description": data.get(
                "world_description",
                f"【AI 爆款脑洞】\n{data.get('description', '')}",
            ),
        }

        return result

    # ------------------------------------------------------------------
    # 流式章节生成
    # ------------------------------------------------------------------

    async def generate_chapter_stream(
        self,
        world_setting: WorldSetting,
        characters: list[Character],
        plot_outline: PlotOutline,
        previous_summary: str = "",
        chapter_number: int = 1,
        style_profile: StyleProfile | None = None,
        timeline: list[TimelineEntry] | None = None,
        target_total_chapters: int | None = None,
        temp_injection: str | None = None,
        volume_summaries: list | None = None,
        novel_summary: object | None = None,
        arc_summaries: list | None = None,
        current_arc: object | None = None,
    ) -> AsyncGenerator[dict[str, object], None]:
        """流式生成章节正文，逐 chunk yield SSE 事件。

        支持【导演模式】临时加戏：
        - temp_injection 传递到 System Prompt 注入临时加戏指令。

        timeline: 历史时间线，注入 System Prompt 作为既定事实约束。
        target_total_chapters: 预期完结章数，注入节奏控制指令。
        """
        budget = TokenBudget()
        world_ctx = self._pm.build_world_context(world_setting, budget=budget)
        chars_ctx = self._pm.build_characters_context(characters, budget=budget)
        plot_ctx = self._pm.build_plot_context(plot_outline, budget=budget)
        system_prompt = self._pm.build_chapter_system_prompt(
            style_profile,
            timeline,
            temp_injection=temp_injection,
            volume_summaries=volume_summaries,
            novel_summary=novel_summary,
            arc_summaries=arc_summaries,
            current_arc=current_arc,
            budget=budget,
        )
        user_prompt = self._pm.build_chapter_stream_user_prompt(
            world_ctx,
            chars_ctx,
            plot_ctx,
            previous_summary,
            chapter_number,
            target_total_chapters,
            current_arc=current_arc,
            budget=budget,
        )

        full_content = ""
        try:
            async for delta in self._llm.generate_stream(
                prompt=user_prompt,
                system_prompt=system_prompt,
            ):
                full_content += delta
                yield {"type": "chunk", "content": delta}
        except LLMClientError as exc:
            logger.exception("章节流式生成失败")
            yield {"type": "error", "message": str(exc)}
            return

        # 流结束，解析标题
        title = f"第 {chapter_number} 章"
        lines = full_content.strip().split("\n", 1)
        if lines and lines[0].startswith("第"):
            title = lines[0].strip()

        yield {
            "type": "done",
            "title": title,
            "word_count": len(full_content),
        }

    # ------------------------------------------------------------------
    # JSON 解析工具
    # ------------------------------------------------------------------

    @staticmethod
    def _parse_json(raw_text: str, context: str = "") -> dict:
        """安全解析 LLM 返回的 JSON，含多次修复兜底。"""
        cleaned = _extract_json(raw_text)
        # 第一次尝试：标准解析
        try:
            return json.loads(cleaned)
        except (json.JSONDecodeError, Exception) as exc:
            logger.warning("JSON 解析失败 (%s): %s — 尝试修复", context, exc)
        # 第二次尝试：修复常见 JSON 问题
        try:
            fixed = cleaned.replace("'", '"')
            fixed = re.sub(r",(\s*[}\]])", r"\1", fixed)  # 去掉多余尾逗号
            fixed = re.sub(r"(?<=[{\[,])\s*([}\]])", r"\1", fixed)  # 去掉空元素
            return json.loads(fixed)
        except (json.JSONDecodeError, Exception) as exc2:
            logger.warning("JSON 修复失败 (%s): %s — 降级返回空 dict", context, exc2)
            return {}
