from __future__ import annotations
"""爆款基因预设库 — 三类预设的强风格注入词。

所有预设在此集中定义，供 engine/prompt_manager.py 通过 preset_id 查找。
"""

from shared.schemas import StyleProfile

PRESET_REGISTRY: dict[str, dict[str, str]] = {
    "tomato_爽文": {
        "id": "tomato_爽文",
        "name": "番茄无脑爽文",
        "genre": "番茄无脑爽文",
        "description": "开局即巅峰，系统加持，爽点极其密集，疯狂打脸绝不憋屈",
        "style_prompt": (
            "【爆款基因·番茄无脑爽文】\n"
            "你正在创作一篇面向下沉市场的「番茄风格」爽文。\n"
            "你必须严格遵守以下铁律：\n\n"
            "1.【开局即巅峰】第一章就必须抛出金手指/系统/穿越/重生，绝不允许平淡铺垫。"
            "读者没有耐心，前200字必须抓住眼球。\n"
            "2.【爽点密度极高】每500字必须有一个小爽点（打脸/装逼/获得奖励/升级/捡漏），"
            "每章至少3个大爽点。\n"
            '3.【情绪第一，逻辑第二】优先保证"爽"的情绪体验，规则可以不严谨，'
            "设定可以简单粗暴，但爽感必须拉满。\n"
            "4.【疯狂打脸不憋屈】主角被看不起后最多忍3秒，立刻反击打脸。"
            "绝对不允许长期憋屈或虐主。\n"
            "5.【系统面板/数据化】善用系统提示、属性面板、任务列表等视觉化数据化手段增强爽感。\n"
            "6.【口语化短句】行文以短句为主，段落简短，对话密集，"
            "拒绝长篇大论的景物描写或心理独白。\n"
            "7.【即时满足】主角的每一个目标都必须在短时间内获得回报，拒绝慢热。\n"
            "8.【长篇规模】本书目标 100 章以上，必须有足够多的副本/小世界/阶段来支撑篇幅。"
            "每个大阶段（如一个副本、一次升级突破、一段势力争斗）控制在 5~10 章，"
            "但整体至少需要 10~15 个大阶段才能完结。严禁在 50 章内草草收场。"
        ),
    },
    "qidian_硬核玄幻": {
        "id": "qidian_硬核玄幻",
        "name": "起点硬核玄幻",
        "genre": "起点硬核玄幻",
        "description": "设定严谨，升级体系宏大，注重伏笔与势力博弈",
        "style_prompt": (
            "【爆款基因·起点硬核玄幻】\n"
            "你正在创作一篇面向核心读者的「起点风格」硬核玄幻。\n"
            "你必须严格遵守以下铁律：\n\n"
            "1.【设定必须严谨】力量体系必须有清晰的等级划分和逻辑自洽的规则，"
            "修炼体系不能随意突破。每个境界的能力范围和限制必须明确。\n"
            "2.【宏大格局】世界观要有深度和广度，涵盖势力博弈、宗门争斗、"
            "家族恩怨、大陆格局等多层叙事空间。\n"
            "3.【伏笔与回收】重要剧情必须在前文埋设伏笔，后期合理回收。"
            "拒绝天降神兵和无逻辑反转。\n"
            "4.【主角成长曲线】主角必须经历从弱到强的完整成长曲线，不能开局满级。"
            "每一次突破都要有代价和积累。\n"
            "5.【人物动机合理】每个角色的行为都必须有合理的动机支撑，拒绝工具人化。"
            "反派也要有自己的逻辑和追求。\n"
            "6.【文风沉稳】允许适当的环境描写和修炼细节描写，"
            "用以构建画面感和沉浸感。段落节奏可以有张有弛。\n"
            "7.【势力博弈】注重宗门、帝国、家族之间的权谋与制衡，主角在其中借势成长。\n"
            "8.【长篇规模】本书目标 100 章以上（30万字+），必须有足够的升级阶梯和势力层级支撑。"
            "主角的成长曲线至少跨越 5~8 个大境界，每个境界有独立的挑战和冲突。"
            "严禁在 50 章内从底层升到顶层或草草完结。"
        ),
    },
    "naodong_无限流": {
        "id": "naodong_无限流",
        "name": "脑洞无限流",
        "genre": "脑洞无限流",
        "description": "快节奏副本，生死危机，极端规则下的智斗与暴力破局",
        "style_prompt": (
            "【爆款基因·脑洞无限流】\n"
            "你正在创作一篇高概念的「无限流/规则怪谈」小说。\n"
            "你必须严格遵守以下铁律：\n\n"
            "1.【快节奏副本】一个副本/世界的篇幅控制在3-5章内完成，拒绝拖沓。"
            "开局直接进入副本或危机场景，零预热。\n"
            "2.【极端规则压迫】每个副本必须有独特且致命的规则/限制，"
            "主角必须在极端约束下求生存。规则要新颖、有脑洞。\n"
            "3.【生死危机感】全程保持高强度生死危机的紧张感，"
            "让读者时刻担心主角下一秒就会死。拒绝安全区过长的剧情。\n"
            "4.【智斗优先】面对规则和困境，主角必须用智慧破解而不是蛮力碾压。"
            "推理过程要清晰，让读者能跟上思路。\n"
            "5.【暴力破局】在智斗无法解决时，允许用极其暴力和出人意料的方式破局，"
            "制造爽感和意外感。\n"
            "6.【数据/面板辅助】可用面板、技能、道具等数据化系统增强信息呈现清晰度。\n"
            "7.【悬疑递进】每个副本都应有层层递进的真相揭露过程，保留到最后的核心反转。\n"
            "8.【长篇规模】本书目标 100 章以上，至少需要 15~20 个副本/世界才能完结。"
            "每个副本 3~5 章是单个副本的节奏，但整本书必须有足够多的副本来支撑长篇篇幅。"
            "副本之间穿插主线推进、角色成长、世界真相揭露等非副本剧情（每个间隙 2~3 章）。"
            "严禁在 50 章内揭露全部真相或草草完结。"
        ),
    },
}

# ------------------------------------------------------------------
# 预设查询 API
# ------------------------------------------------------------------


def get_preset(preset_id: str) -> dict | None:
    """按 preset_id 查找预设，返回完整字典；未找到返回 None。

    形参:
        preset_id: 预设唯一标识，如 "tomato_爽文"、"qidian_硬核玄幻"。

    返回:
        预设字典（含 id/name/genre/description/style_prompt）或 None。
    """
    return PRESET_REGISTRY.get(preset_id)


def list_presets() -> list[dict]:
    """返回所有预设的**简洁预览列表**（不含完整 style_prompt，仅含描述片段）。

    前端下拉框/选择器使用此接口，避免传输大量 prompt 文本。
    每个条目包含：id, name, genre, description, style_prompt_preview。
    """
    previews: list[dict] = []
    for preset in PRESET_REGISTRY.values():
        style_text: str = preset["style_prompt"]
        # 截取前 60 个字符作为预览
        preview: str = (style_text[:60] + "…") if len(style_text) > 60 else style_text
        previews.append(
            {
                "id": preset["id"],
                "name": preset["name"],
                "genre": preset["genre"],
                "description": preset["description"],
                "style_prompt_preview": preview,
            }
        )
    return previews


def preset_to_style_profile(preset_id: str) -> StyleProfile | None:
    """将预设转为 StyleProfile 对象，可直接注入 prompt_manager 使用。

    形参:
        preset_id: 预设唯一标识。

    返回:
        StyleProfile 实例（genre 和 style_prompt 已填充）；
        若 preset_id 不存在则返回 None。

    用法示例:
        >>> profile = preset_to_style_profile("tomato_爽文")
        >>> prompt = PromptManager.build_world_system_prompt(style=profile)
    """
    preset: dict | None = get_preset(preset_id)
    if preset is None:
        return None
    return StyleProfile(
        genre=preset["genre"],
        style_prompt=preset["style_prompt"],
    )
