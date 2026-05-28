/* ──────────────────────────────────────────────
   StyleStep — 三层优雅布局（桌面端重构版）
   1. 🔥 爆款一键预设（核心推荐区域）
   2. 📚 常规小说流派（基础选择区域）
   3. ⚙️ 高级自定义（折叠面板）

   🧠 脑洞灵感库：从后端动态获取，支持消耗后触发异步 AI 补货
   ────────────────────────────────────────────── */

import { useState, useMemo, useRef, useEffect } from 'react'
import { analyzeStyle, generateRandomIdeaFull, consumeIdea, fetchIdeas } from '../../services/api'
import { useGenerationStore } from '../../stores/generationStore'
import { useReadOnlyToast } from '../useReadOnlyToast'
import ReadOnlyBanner from '../ReadOnlyBanner'
import Loading from '../common/Loading'
import type { StyleProfile } from '../../types'
import { Check, ChevronDown, Wand2, Search, Trash2 } from 'lucide-react'

const cardCls = 'bg-white dark:bg-[#2C2C2E] rounded-2xl border border-black/[0.12] dark:border-white/[0.06] shadow-[0_1px_3px_rgba(0,0,0,0.08),0_4px_12px_rgba(0,0,0,0.06)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.2)]'
const inputCls = 'bg-black/[0.02] dark:bg-[#1C1C1E] border border-black/[0.12] dark:border-white/[0.1] text-[#1D1D1F] dark:text-white placeholder:text-[#86868B] dark:placeholder:text-[#98989D] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF] focus:ring-4 focus:ring-[#007AFF]/10 dark:focus:ring-[#0A84FF]/20 transition-all'

interface Props {
  onConfirm: () => void
}

/* ── 三大爆款预设 ──────────────────────── */

const PRESET_CARDS = [
  {
    id: 'tomato_爽文',
    name: '番茄无脑爽文',
    emoji: '🍅',
    description: '开局即巅峰，系统加持，爽点密集',
    gradient: 'from-red-500 via-orange-400 to-yellow-400',
    style_prompt:
      '【爆款基因·番茄无脑爽文】\n' +
      '你正在创作一篇面向下沉市场的「番茄风格」爽文。\n' +
      '你必须严格遵守以下铁律：\n\n' +
      '1.【开局即巅峰】第一章就必须抛出金手指/系统/穿越/重生，绝不允许平淡铺垫。' +
      '读者没有耐心，前200字必须抓住眼球。\n' +
      '2.【爽点密度极高】每500字必须有一个小爽点（打脸/装逼/获得奖励/升级/捡漏），' +
      '每章至少3个大爽点。\n' +
      '3.【情绪第一，逻辑第二】优先保证"爽"的情绪体验，规则可以不严谨，' +
      '设定可以简单粗暴，但爽感必须拉满。\n' +
      '4.【疯狂打脸不憋屈】主角被看不起后最多忍3秒，立刻反击打脸。' +
      '绝对不允许长期憋屈或虐主。\n' +
      '5.【系统面板/数据化】善用系统提示、属性面板、任务列表等视觉化数据化手段增强爽感。\n' +
      '6.【口语化短句】行文以短句为主，段落简短，对话密集，' +
      '拒绝长篇大论的景物描写或心理独白。\n' +
      '7.【即时满足】主角的每一个目标都必须在短时间内获得回报，拒绝慢热。',
  },
  {
    id: 'qidian_硬核玄幻',
    name: '起点硬核玄幻',
    emoji: '⚔️',
    description: '设定严谨，升级体系宏大，注重伏笔',
    gradient: 'from-indigo-600 via-purple-600 to-blue-500',
    style_prompt:
      '【爆款基因·起点硬核玄幻】\n' +
      '你正在创作一篇面向核心读者的「起点风格」硬核玄幻。\n' +
      '你必须严格遵守以下铁律：\n\n' +
      '1.【设定必须严谨】力量体系必须有清晰的等级划分和逻辑自洽的规则，' +
      '修炼体系不能随意突破。每个境界的能力范围和限制必须明确。\n' +
      '2.【宏大格局】世界观要有深度和广度，涵盖势力博弈、宗门争斗、' +
      '家族恩怨、大陆格局等多层叙事空间。\n' +
      '3.【伏笔与回收】重要剧情必须在前文埋设伏笔，后期合理回收。' +
      '拒绝天降神兵和无逻辑反转。\n' +
      '4.【主角成长曲线】主角必须经历从弱到强的完整成长曲线，不能开局满级。' +
      '每一次突破都要有代价和积累。\n' +
      '5.【人物动机合理】每个角色的行为都必须有合理的动机支撑，拒绝工具人化。' +
      '反派也要有自己的逻辑和追求。\n' +
      '6.【文风沉稳】允许适当的环境描写和修炼细节描写，' +
      '用以构建画面感和沉浸感。段落节奏可以有张有弛。\n' +
      '7.【势力博弈】注重宗门、帝国、家族之间的权谋与制衡，主角在其中借势成长。',
  },
  {
    id: 'naodong_无限流',
    name: '脑洞无限流',
    emoji: '🧠',
    description: '快节奏副本，极端规则下的智斗',
    gradient: 'from-teal-400 via-cyan-500 to-emerald-400',
    style_prompt:
      '【爆款基因·脑洞无限流】\n' +
      '你正在创作一篇高概念的「无限流/规则怪谈」小说。\n' +
      '你必须严格遵守以下铁律：\n\n' +
      '1.【快节奏副本】一个副本/世界的篇幅控制在3-5章内完成，拒绝拖沓。' +
      '开局直接进入副本或危机场景，零预热。\n' +
      '2.【极端规则压迫】每个副本必须有独特且致命的规则/限制，' +
      '主角必须在极端约束下求生存。规则要新颖、有脑洞。\n' +
      '3.【生死危机感】全程保持高强度生死危机的紧张感，' +
      '让读者时刻担心主角下一秒就会死。拒绝安全区过长的剧情。\n' +
      '4.【智斗优先】面对规则和困境，主角必须用智慧破解而不是蛮力碾压。' +
      '推理过程要清晰，让读者能跟上思路。\n' +
      '5.【暴力破局】在智斗无法解决时，允许用极其暴力和出人意料的方式破局，' +
      '制造爽感和意外感。\n' +
      '6.【数据/面板辅助】可用面板、技能、道具等数据化系统增强信息呈现清晰度。\n' +
      '7.【悬疑递进】每个副本都应有层层递进的真相揭露过程，保留到最后的核心反转。',
  },
] as const

/* ── 常规流派选项 ──────────────────────── */
const GENRE_OPTIONS = [
  { value: '男频网文', label: '📚 男频网文（玄幻/仙侠/都市/科幻）' },
  { value: '女频言情', label: '💕 女频言情（古言/现言/甜宠/虐恋）' },
  { value: '日系轻小说', label: '🎌 日系轻小说（异世界/校园/日常）' },
  { value: '无限流', label: '🌀 无限流（副本闯关/数据面板）' },
  { value: '悬疑惊悚', label: '🔍 悬疑惊悚（推理/克苏鲁/恐怖）' },
  { value: '史诗奇幻', label: '🐉 史诗奇幻（西幻/权力斗争/冒险）' },
  { value: '通用', label: '🌐 通用（不限定类型）' },
]

/* ── 选择来源类型 ──────────────────────── */
type ActiveSource = 'preset' | 'genre' | 'custom' | null

/* ── 创建一个空的 StyleProfile 骨架 ────── */
function createEmptyProfile(): StyleProfile {
  const now = new Date().toISOString()
  return {
    genre: '',
    raw_text: '',
    analysis: { writing_style: '', pacing: '', characteristics: '' },
    style_prompt: '',
    custom_style_input: '',
    reference_text: '',
    version: 1,
    created_at: now,
    updated_at: now,
  }
}

/* ── 组件 ───────────────────────────────── */
export default function StyleStep({ onConfirm }: Props) {
  const { style, setStyle, setWorldDescription, isNavigatedBack } = useGenerationStore()

  const readOnly = isNavigatedBack
  const { readOnlyCaptureHandler, ToastContainer } = useReadOnlyToast()

  /* 状态 */
  const [activeSource, setActiveSource] = useState<ActiveSource>(
    style?.genre && PRESET_CARDS.some((p) => p.name === style.genre)
      ? 'preset'
      : style?.genre && GENRE_OPTIONS.some((g) => g.value === style.genre)
        ? 'genre'
        : style?.raw_text
          ? 'custom'
          : null,
  )
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(
    activeSource === 'preset' ? PRESET_CARDS.find((p) => p.name === style?.genre)?.id ?? null : null,
  )
  const [selectedGenre, setSelectedGenre] = useState(
    activeSource === 'genre' ? (style?.genre ?? '') : '',
  )
  const [rawText, setRawText] = useState(style?.raw_text ?? '')
  const [isCustomOpen, setIsCustomOpen] = useState(activeSource === 'custom')
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState('')

  const [customStyleInput, setCustomStyleInput] = useState(style?.custom_style_input ?? '')
  const [refText, setRefText] = useState(style?.reference_text ?? '')
  const [extracting, setExtracting] = useState(false)

  type IdeaItem = {
    readonly id: string
    readonly name: string
    readonly emoji: string
    readonly description: string
    readonly targetPresetId: string
    readonly world_description: string
  }

  const FALLBACK_IDEAS: IdeaItem[] = [
    {
      id: 'fallback_01', name: '捡垃圾的星际修仙者', emoji: '🤖',
      description: '修仙界被星际联邦殖民，主角靠捡垃圾合成绝世飞剑',
      targetPresetId: 'tomato_爽文',
      world_description: '【世界观：星铁修仙纪元】\n星际联邦在偶然间发现了一个隐匿在宇宙褶皱中的修仙位面，随即发动殖民战争。灵力被定义为"异常能源"并加以管制，修仙者沦为三等公民。\n\n主角本是修仙界的一名散修，在星际联邦的垃圾处理站谋生，却意外发现——联邦废弃的科技垃圾经过灵力淬炼，可以合成出远古飞剑的碎片。\n\n核心设定：通过捡拾和拆解星际科技废品，提取其中的"工业灵力"，合成出超越现代修仙体系的神兵利器。垃圾场就是主角的秘境。',
    },
    {
      id: 'fallback_02', name: '被邪神宠爱的男人', emoji: '💘',
      description: '诡异复苏，我的被动技能是让不可名状怪物爱上我',
      targetPresetId: 'naodong_无限流',
      world_description: '【世界观：诡秘恋爱季】\n全球诡异复苏，不可名状的怪物从深渊中爬出，人类陷入绝望。\n\n主角是一个平平无奇的上班族，觉醒了史上最废被动技能——"万人迷光环（异常版）"。所有诡异生物看到他都会陷入疯狂的爱恋，追着他求亲亲抱抱举高高。\n\n核心设定：别人在诡异中求生，主角在诡异中被求偶。当旧日支配者捧着玫瑰花单膝跪地，全世界的异能者都疯了。主角：我只想当个普通人啊！！！',
    },
    {
      id: 'fallback_03', name: '魔法学校的科学修仙', emoji: '🔬',
      description: '重生之我在魔法学校搞科学修仙，用物理定律吊打禁咒',
      targetPresetId: 'qidian_硬核玄幻',
      world_description: '【世界观：理综修仙学】\n主角重生到一个魔法与剑的异世界，成为霍格沃兹-like 魔法学校的一名新生。\n\n但他发现这个世界的魔法体系极其低效——施法靠咏唱、魔力靠血统。于是他开始用前世的科学知识重新解构魔法。\n\n核心设定：用热力学第二定律改良火球术，用麦克斯韦方程组重构护盾魔法，用相对论解读空间魔法。当别人在背咒语时，主角在列微分方程。期末考试：主角用一颗"微型太阳"（可控核聚变）把考场炸了。',
    },
    {
      id: 'fallback_04', name: '末世外卖侠', emoji: '🍔',
      description: '末世降临，别人的异能是雷电火焰，我的金手指是点外卖',
      targetPresetId: 'tomato_爽文',
      world_description: '【世界观：饿了么末世】\n生化危机爆发，文明崩塌。幸存者们觉醒各式异能：控火、雷电、冰封万里。\n\n主角觉醒的异能却是——"美团外卖永不掉线"。无论身处何地，只要打开手机 APP，30 分钟内热乎的餐食必达。甚至在丧尸堆里也能收到奶茶。\n\n核心设定：外卖品质随幸存者等级提升而升级。LV1 蛋炒饭，LV10 佛跳墙，LV50 龙肝凤髓。当最强异能者用禁咒对轰时，主角架起烧烤摊，用一份孜然羊肉收编了隔壁基地的觉醒者军团。',
    },
    {
      id: 'fallback_05', name: '摆烂女配逆袭了', emoji: '😴',
      description: '穿成恶毒女配后我直接摆烂，男主却疯了一样倒贴',
      targetPresetId: 'tomato_爽文',
      world_description: '【世界观：女配摆烂法则】\n主角穿进一本虐文里，成了那个恶毒女配——按照剧情，她应该疯狂陷害女主、被男主厌弃、最后惨死街头。\n\n主角：累了，毁灭吧。她直接退婚、躺平、在城郊开了家茶馆。男主今天来退婚？"好的，婚书给你，出门左转不送。"\n\n核心设定：当女配不再按剧本走，整个世界开始崩坏。男主发现没有恶毒女配的剧情索然无味，开始疯狂倒贴。女主因为没有对手戏，演技生疏被读者骂上热搜。系统急得跳脚：求你了，陷害一下女主吧！主角：不加钱不干。',
    },
    {
      id: 'fallback_06', name: '看穿血条的男人', emoji: '👁️',
      description: '全球进入 RPG 游戏，只有我能看穿 NPC 的血条和隐藏任务',
      targetPresetId: 'naodong_无限流',
      world_description: '【世界观：真实RPG】\n全球所有人被拉入一款名为"地球Online"的死亡RPG游戏。每个人都有自己的等级、属性面板、技能树。\n\n但所有人都看不到 NPC 的数据——除了主角。他能看到每个人的血条、蓝条、隐藏好感度，以及……隐藏任务触发条件。\n\n核心设定：别人打怪靠莽，主角打怪靠看血条算伤害。别人接任务靠撞运气，主角直接看 NPC 头顶的"隐藏任务可触发"标识。当全服最难的隐藏BOSS无人能过时，主角走到 BOSS 面前，递上一杯奶茶——触发特殊对话：原来BOSS是个996程序员。',
    },
    {
      id: 'fallback_07', name: '星际功德修士', emoji: '⚡',
      description: '在星际时代修炼功德，天道降下雷劫把飞船劈成渣',
      targetPresetId: 'qidian_硬核玄幻',
      world_description: '【世界观：星海渡劫】\n人类进入星际大航海时代，基因改造和机甲技术高度发达。主角却是一个古老门派的最后传人，修炼早已被遗忘的"功德修真法"。\n\n在星际时代做好事攒功德，修为突飞猛进。当他在一艘星际飞船上突破金丹期时，天道感应降下雷劫——九天神雷穿透飞船护盾，将价值百亿星币的旗舰劈成太空垃圾。\n\n核心设定：功德值可量化，做好事涨修为。雷劫无视科技防护，专劈高科技设备。主角每次渡劫，星际保险公司都要哭晕在厕所。最终反派不是人，而是天道本身——因为功德被主角薅羊毛薅到系统崩溃。',
    },
    {
      id: 'fallback_08', name: '吐槽系无限流', emoji: '🎤',
      description: '绑定吐槽系统后，我在恐怖游戏里疯狂 Diss 各路 BOSS',
      targetPresetId: 'naodong_无限流',
      world_description: '【世界观：吐槽救世界】\n主角被拉入一个高难度恐怖无限流游戏，别人的系统给神装、给技能、给外挂。\n\n主角的系统只会干一件事——实时弹幕吐槽当前场景，并且根据吐槽的毒辣程度给予积分奖励。"叮！你吐槽了血腥玛丽的脸部妆容，毒舌指数：SSS，积分+1000。"\n\n核心设定：吐槽越狠，奖励越多。当其他玩家被鬼王吓得屁滚尿流时，主角掏出麦克风开始单口相声。鬼王：你能不能尊重一下我的职业？主角：你的制服歪了，建议去裁缝店改改。最终BOSS不是被武力击败的——是被主角活活气死的。',
    },
    {
      id: 'fallback_09', name: '短视频先知', emoji: '📱',
      description: '全人类穿越异界，我靠前世刷的短视频成为唯一的先知',
      targetPresetId: 'tomato_爽文',
      world_description: '【世界观：抖音先知】\n全人类突然穿越到一个剑与魔法的高魔异世界。所有人都傻眼了——不会魔法、不懂草药、不认识怪物。\n\n主角淡定地翻开脑海中的记忆。"这条巨龙我在短视频里见过，弱点是下巴第三片鳞片，点赞量 300 万的视频教的。""这个魔药的配方，B站上有UP主手把手教学，播放量 500 万。"\n\n核心设定：前世刷过的短视频全部转化为异世界生存知识。别人在生死一线时，主角在检索记忆库里的"荒野求生 30 秒学会"。当国王问他为什么什么都知道时，主角："因为我的推荐算法，比你国家的图书馆还精准。"',
    },
    {
      id: 'fallback_10', name: '吞噬创世的史莱姆', emoji: '🟢',
      description: '开局一只史莱姆，我吞噬了创世神的碎片成为新世界的神',
      targetPresetId: 'qidian_硬核玄幻',
      world_description: '【世界观：史莱姆弑神记】\n主角穿越到异世界，变成了一只最低级的魔物——史莱姆。攻击力 1，防御力 1，移动速度 0.5。\n\n但他发现自己的吞噬技能没有上限。吞了一块铁矿石→身体变成钢铁。吞了一把断剑→体内长出剑刃。吞了一只濒死的火龙→获得了龙息术。\n\n核心设定：吞噬即进化，没有不能吞的东西。当他吞噬了远古遗迹中的一枚神力碎片后，整个世界的神明都震惊了——一个史莱姆，竟然触碰了神的领域。诸神联军围剿一只史莱姆，这是这个纪元最荒谬也是最真实的战争。史莱姆：嗝～又吞了一个神，味道不错。',
    },
  ]

  const [ideasList, setIdeasList] = useState<IdeaItem[]>([])
  const [ideasLoading, setIdeasLoading] = useState(true)

  const getAvailableIdeas = (): IdeaItem[] => {
    if (ideasList.length > 0) return ideasList
    return FALLBACK_IDEAS
  }

  const fisherYatesShuffle = (arr: IdeaItem[]): IdeaItem[] => {
    const shuffled = [...arr]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    return shuffled
  }

  useEffect(() => {
    let cancelled = false
    const initQueue = (ideas: IdeaItem[]) => {
      if (cancelled) return
      setIdeasList(ideas)
      setShuffleQueue(fisherYatesShuffle(ideas))
      shuffleIndexRef.current = 0
      setIdeasLoading(false)
    }
    fetchIdeas()
      .then((res) => {
        if (cancelled) return
        if (res.ideas && res.ideas.length > 0) initQueue(res.ideas)
        else initQueue(FALLBACK_IDEAS)
      })
      .catch(() => initQueue(FALLBACK_IDEAS))
    return () => { cancelled = true }
  }, [])

  const MAX_LOCAL_REFRESH = 5
  const [rolling, setRolling] = useState(false)
  const [rollingApi, setRollingApi] = useState(false)
  const [rolledIdea, setRolledIdea] = useState<IdeaItem | null>(null)
  const [rollTriggered, setRollTriggered] = useState(0)
  const [localRefreshCount, setLocalRefreshCount] = useState(0)
  const [aiTakeover, setAiTakeover] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const [shuffleQueue, setShuffleQueue] = useState<IdeaItem[]>(() => [])
  const shuffleIndexRef = useRef(0)
  const consumedRef = useRef(false)

  const handleConfirm = () => {
    if (rolledIdea && !consumedRef.current) {
      consumedRef.current = true
      useGenerationStore.getState().setSourceInspirationId(rolledIdea.id)
      consumeIdea(rolledIdea.id, rolledIdea.targetPresetId).catch(() => {})
    }
    onConfirm()
  }

  const confirmed = useMemo(() => {
    if (style === null) return false
    if (style.style_prompt !== '') return true
    if (activeSource === 'genre' && selectedGenre && selectedGenre !== '通用') return true
    if (activeSource === 'genre' && selectedGenre === '通用' && customStyleInput.trim().length > 0) return true
    return false
  }, [style, activeSource, selectedGenre, customStyleInput])

  const buildStyleProfile = (overrides: Partial<StyleProfile>): StyleProfile => ({
    ...createEmptyProfile(),
    ...overrides,
  })

  const handleSelectPreset = (preset: (typeof PRESET_CARDS)[number]) => {
    setActiveSource('preset')
    setSelectedPresetId(preset.id)
    setSelectedGenre('')
    setRawText('')
    setIsCustomOpen(false)
    setError('')
    setStyle(buildStyleProfile({ genre: preset.name, style_prompt: preset.style_prompt }))
  }

  const handleGenreChange = (value: string) => {
    setActiveSource('genre')
    setSelectedGenre(value)
    setSelectedPresetId(null)
    setRawText('')
    setIsCustomOpen(false)
    setError('')
    setCustomStyleInput('')
    setRefText('')
    setExtracting(false)
    setStyle(buildStyleProfile({ genre: value }))
  }

  const applyIdea = (idea: IdeaItem) => {
    consumedRef.current = false
    setRolledIdea(idea)
    setWorldDescription(idea.world_description)
    const targetPreset = PRESET_CARDS.find((p) => p.id === idea.targetPresetId)
    if (targetPreset) {
      setActiveSource('preset')
      setSelectedPresetId(targetPreset.id)
      setSelectedGenre('')
      setRawText('')
      setIsCustomOpen(false)
      setError('')
      setStyle(
        buildStyleProfile({
          genre: targetPreset.name,
          style_prompt:
            `【🎲 随机脑洞·${idea.name}】\n${idea.world_description}\n\n` +
            `---\n自动匹配风格模板：${targetPreset.name}\n\n${targetPreset.style_prompt}`,
        }),
      )
    }
  }

  const buildPresetContext = (): string => {
    return PRESET_CARDS.map(
      (p) => `【${p.emoji}】${p.name}（${p.description}）\n风格模板索引标识：${p.id}`,
    ).join('\n\n')
  }

  const handleRandomRoll = async () => {
    if (abortRef.current) abortRef.current.abort()
    setRolling(true)
    setRollTriggered((n) => n + 1)
    setError('')
    const availableIdeas = getAvailableIdeas()

    if (aiTakeover) {
      setLocalRefreshCount((c) => c + 1)
      setRolledIdea(null)
      setSelectedPresetId(null)
      setActiveSource(null)
      setStyle(buildStyleProfile({ genre: '', style_prompt: '' }))
      setRollingApi(true)
      const controller = new AbortController()
      abortRef.current = controller
      try {
        const res = await generateRandomIdeaFull(buildPresetContext())
        if (controller.signal.aborted) return
        applyIdea({
          id: res.idea.id, name: res.idea.name, emoji: res.idea.emoji,
          description: res.idea.description, targetPresetId: res.idea.targetPresetId,
          world_description: res.idea.world_description,
        })
      } catch {
        if (controller.signal.aborted) return
        if (availableIdeas.length > 0) applyIdea(availableIdeas[Math.floor(Math.random() * availableIdeas.length)])
      } finally { setRollingApi(false); setRolling(false); abortRef.current = null }
      return
    }

    const nextCount = localRefreshCount + 1
    setLocalRefreshCount(nextCount)
    if (nextCount <= MAX_LOCAL_REFRESH && availableIdeas.length > 0) {
      const idx = shuffleIndexRef.current
      if (idx < shuffleQueue.length) {
        applyIdea(shuffleQueue[idx])
        shuffleIndexRef.current = idx + 1
      } else {
        const reshuffled = fisherYatesShuffle(availableIdeas)
        setShuffleQueue(reshuffled)
        shuffleIndexRef.current = 1
        applyIdea(reshuffled[0])
      }
      setRolling(false)
    } else {
      setAiTakeover(true)
      setRollingApi(true)
      const controller = new AbortController()
      abortRef.current = controller
      try {
        const res = await generateRandomIdeaFull(buildPresetContext())
        if (controller.signal.aborted) return
        applyIdea({
          id: res.idea.id, name: res.idea.name, emoji: res.idea.emoji,
          description: res.idea.description, targetPresetId: res.idea.targetPresetId,
          world_description: res.idea.world_description,
        })
      } catch {
        if (controller.signal.aborted) return
        if (availableIdeas.length > 0) applyIdea(availableIdeas[Math.floor(Math.random() * availableIdeas.length)])
      } finally { setRollingApi(false); setRolling(false); abortRef.current = null }
    }
  }

  const handleAnalyze = async () => {
    if (!rawText.trim() || rawText.trim().length < 50) { setError('请粘贴至少 50 字的爆款参考文段'); return }
    setError(''); setAnalyzing(true)
    try {
      const genre = selectedGenre || '通用'
      const result: StyleProfile = await analyzeStyle(genre, rawText.trim())
      setStyle(result); setActiveSource('custom'); setSelectedPresetId(null)
    } catch (e: unknown) { setError(e instanceof Error ? e.message : '分析失败') }
    finally { setAnalyzing(false) }
  }

  const handleExtractStyle = async () => {
    if (!refText.trim() || refText.trim().length < 50) { setError('请粘贴至少 50 字的参考文段'); return }
    setError(''); setAnalyzing(true)
    try {
      const result: StyleProfile = await analyzeStyle('通用', refText.trim())
      const extracted = result.analysis.writing_style
        ? `【AI 提取风格】\n文风：${result.analysis.writing_style}\n${result.analysis.pacing ? `节奏：${result.analysis.pacing}\n` : ''}${result.analysis.characteristics ? `行文特点：${result.analysis.characteristics}` : ''}`
        : result.style_prompt
      setCustomStyleInput(extracted)
      if (style) {
        setStyle({
          ...style, custom_style_input: extracted, style_prompt: extracted,
          analysis: result.analysis, reference_text: refText.trim(),
        })
      }
    } catch (e: unknown) { setError(e instanceof Error ? e.message : '风格提取失败') }
    finally { setAnalyzing(false) }
  }

  /* ── 渲染 ─────────────────────────────── */
  return (
    <div
      className="max-w-3xl mx-auto space-y-8"
      onClickCapture={(e) => readOnlyCaptureHandler(readOnly, e)}
    >
      <ReadOnlyBanner />
      <ToastContainer />

      {/* ================================================================
          🎲 随机脑洞灵感模块
          ================================================================ */}
      <div className={`${cardCls} bg-gradient-to-r from-[#AF52DE]/[0.04] via-[#FF2D55]/[0.03] to-[#FF9500]/[0.04] border-dashed border-[#AF52DE]/20`}>
        <div className="p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#AF52DE]/10 flex items-center justify-center text-2xl">
                💡
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1D1D1F] dark:text-white">没灵感？让骰子帮你决定！</h3>
                <p className="text-xs text-[#86868B] dark:text-[#98989D]">
                  一键随机生成脑洞大开的世界观创意，自动匹配爆款模板
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={rolling || analyzing || readOnly || ideasLoading}
              onClick={handleRandomRoll}
              className={`
                group relative flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm
                transition-all duration-300 select-none
                ${rolling
                  ? 'bg-[#007AFF] dark:bg-[#0A84FF]/50 text-white cursor-not-allowed'
                  : 'bg-[#007AFF] dark:bg-[#0A84FF] text-white hover:bg-[#0066D6] dark:hover:bg-[#0070E0] shadow-sm active:scale-95'
                }
              `}
            >
              <span
                key={rollTriggered}
                className={`inline-block text-lg ${rollingApi ? 'animate-spinLoading' : rolling ? 'animate-diceRoll' : ''}`}
              >
                🎲
              </span>
              <span className="text-sm font-medium">
                {ideasLoading ? '加载脑洞库…'
                  : rollingApi ? 'AI 构思中…'
                  : rolling ? '骰子滚动中…'
                  : aiTakeover ? `🤖 AI 脑洞 (${localRefreshCount - MAX_LOCAL_REFRESH})`
                  : `随机脑洞 (${localRefreshCount}/${MAX_LOCAL_REFRESH})`}
              </span>
            </button>
          </div>

          {aiTakeover && !rolling && !rollingApi && (
            <div className="mt-3 px-4 py-2 bg-[#5856D6] text-white text-xs rounded-xl animate-fadeIn flex items-center gap-2">
              <span>🤖</span>
              <span className="font-medium">AI 接管模式</span>
              <span className="text-white/70">· 已刷新 {localRefreshCount - MAX_LOCAL_REFRESH} 次</span>
              <span className="text-white/50 ml-auto">刷新页面可重置</span>
            </div>
          )}

          {rolledIdea && (
            <div className="mt-4 p-4 bg-white dark:bg-[#2C2C2E] rounded-2xl border border-black/[0.12] dark:border-white/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.08),0_4px_12px_rgba(0,0,0,0.06)] animate-fadeIn">
              <div className="flex items-start gap-3">
                <span className="text-2xl mt-0.5">{rolledIdea.emoji}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-bold text-[#1D1D1F] dark:text-white text-sm">{rolledIdea.name}</h4>
                    <span className="text-xs bg-[#AF52DE]/10 text-[#AF52DE] font-medium px-2 py-0.5 rounded-full">
                      🎯 已匹配 {PRESET_CARDS.find((p) => p.id === rolledIdea.targetPresetId)?.name}
                    </span>
                  </div>
                  <p className="text-sm text-[#86868B] dark:text-[#98989D] mt-1">{rolledIdea.description}</p>
                  <div className="mt-2 p-3 bg-black/[0.02] rounded-xl border border-black/[0.12]">
                    <p className="text-xs text-[#86868B] dark:text-[#98989D] font-medium mb-1">📖 创意预览：</p>
                    <p className="text-xs text-[#1D1D1F] dark:text-white/70 font-mono whitespace-pre-wrap leading-relaxed">
                      {rolledIdea.world_description}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================
          🔥 爆款一键预设
          ================================================================ */}
      <section>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xl">🔥</span>
          <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-white">爆款一键预设</h3>
          <span className="text-xs bg-[#FF3B30]/10 text-[#FF3B30] font-medium px-2 py-0.5 rounded-full">推荐</span>
          {rolledIdea && selectedPresetId && (
            <span className="text-xs bg-[#AF52DE]/10 text-[#AF52DE] font-medium px-2 py-0.5 rounded-full animate-fadeIn">
              🎲 已随机匹配
            </span>
          )}
        </div>
        <p className="text-sm text-[#86868B] dark:text-[#98989D] mb-4">
          选择热门爆款风格模板，AI 将自动注入对应写作铁律
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          {PRESET_CARDS.map((preset) => {
            const isActive = selectedPresetId === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                disabled={readOnly}
                onClick={() => handleSelectPreset(preset)}
                className={`
                  relative flex flex-col items-start p-6 rounded-2xl border text-left
                  transition-all duration-300 ease-out cursor-pointer
                  ${isActive
                    ? `border-transparent bg-gradient-to-br ${preset.gradient} text-white shadow-lg scale-[1.02] -translate-y-0.5`
                    : 'border-black/[0.12] dark:border-white/[0.08] bg-white dark:bg-[#2C2C2E] shadow-[0_1px_3px_rgba(0,0,0,0.08),0_4px_12px_rgba(0,0,0,0.06)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.2)] hover:shadow-[0_4px_20px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 text-[#1D1D1F] dark:text-white'
                  }
                `}
              >
                {isActive && (
                  <span className="absolute top-3 right-3 w-6 h-6 rounded-full bg-white/90 dark:bg-[#2C2C2E]/90 flex items-center justify-center shadow-sm">
                    <Check className="w-4 h-4 text-gray-800 dark:text-white" />
                  </span>
                )}
                <span className={`text-3xl mb-3 ${isActive ? '' : ''}`}>
                  {preset.emoji}
                </span>
                <h4 className={`font-bold text-base mb-1 ${isActive ? 'text-white' : 'text-[#1D1D1F] dark:text-white'}`}>
                  {preset.name}
                </h4>
                <p className={`text-xs leading-relaxed ${isActive ? 'text-white/80' : 'text-[#86868B] dark:text-[#98989D]'}`}>
                  {preset.description}
                </p>
              </button>
            )
          })}
        </div>
      </section>

      {/* ================================================================
          📚 常规小说流派
          ================================================================ */}
      <section>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xl">📚</span>
          <h3 className="text-lg font-bold text-[#1D1D1F] dark:text-white">常规小说流派</h3>
        </div>
        <p className="text-sm text-[#86868B] dark:text-[#98989D] mb-3">
          若预设不满足需求，可在此选择传统小说类型
        </p>

        <select
          className={`
            w-full rounded-xl p-3 text-sm
            ${inputCls}
            ${activeSource === 'genre' && selectedGenre
              ? 'border-[#007AFF] bg-[#007AFF] dark:bg-[#0A84FF]/[0.03]'
              : ''
            }
          `}
          value={selectedGenre}
          onChange={(e) => handleGenreChange(e.target.value)}
          disabled={analyzing || readOnly}
        >
          <option value="">— 请选择小说类型（与预设互斥）—</option>
          {GENRE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>

        {activeSource === 'genre' && selectedGenre && selectedGenre !== '通用' && (
          <div className="mt-4 animate-fadeIn space-y-2">
            <label className="block text-sm font-medium text-[#1D1D1F] dark:text-white">
              ✏️ 自定义风格微调 <span className="text-[#86868B] dark:text-[#98989D] font-normal">（可选）</span>
            </label>
            <p className="text-xs text-[#86868B] dark:text-[#98989D]">在「{selectedGenre}」流派基础上，补充你想要的特定风格说明</p>
            <textarea
              className={`w-full text-sm leading-relaxed resize-y ${inputCls}`}
              rows={3}
              placeholder="例：对话要犀利毒舌，打斗场面要简短有力，多用排比句增强气势…"
              value={customStyleInput}
              onChange={(e) => {
                const val = e.target.value
                setCustomStyleInput(val)
                if (style) setStyle({ ...style, custom_style_input: val })
              }}
            />
          </div>
        )}

        {activeSource === 'genre' && selectedGenre && selectedGenre === '通用' && (
          <div className="mt-4 animate-fadeIn space-y-5">
            <div>
              <label className="block text-sm font-medium text-[#1D1D1F] dark:text-white mb-1">
                🎯 核心风格设定 <span className="text-[#FF3B30] font-bold">（优先级 1 · 必填）</span>
              </label>
              <p className="text-xs text-[#86868B] dark:text-[#98989D] mb-2">
                请直接输入你想要的文风、节奏、叙事特点等核心指令。这是整个小说的风格底座。
              </p>
              <textarea
                className={`w-full text-sm leading-relaxed resize-y ${inputCls}`}
                rows={4}
                placeholder="例：文风采用第一人称心理描写为主，大量使用短句和破碎句式表现主角焦虑感…"
                value={customStyleInput}
                onChange={(e) => {
                  const val = e.target.value
                  setCustomStyleInput(val)
                  if (style) setStyle({ ...style, custom_style_input: val, style_prompt: val || style.style_prompt })
                }}
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 text-red-500 text-sm bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <div className="border border-black/[0.06] rounded-2xl overflow-hidden bg-white dark:bg-[#2C2C2E]">
              <button
                type="button"
                onClick={() => setExtracting(!extracting)}
                className="w-full flex items-center justify-between p-3 bg-black/[0.02] hover:bg-black/[0.04] transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-[#1D1D1F] dark:text-white">📄 参考文段分析</span>
                  <span className="text-xs text-[#86868B] dark:text-[#98989D] font-normal">（优先级 2 — 选填，AI 自动提取风格）</span>
                </div>
                <ChevronDown className={`w-4 h-4 text-[#86868B] dark:text-[#98989D] transition-transform duration-200 ${extracting ? 'rotate-180' : ''}`} />
              </button>
              {extracting && (
                <div className="p-3 border-t border-black/[0.06] animate-fadeIn space-y-3">
                  <textarea
                    className={`w-full font-mono text-sm leading-relaxed resize-y ${inputCls}`}
                    rows={5}
                    placeholder="粘贴你喜欢的参考文段（200~500 字），AI 将自动分析其风格特征…"
                    value={refText}
                    onChange={(e) => { setRefText(e.target.value); if (style) setStyle({ ...style, reference_text: e.target.value }) }}
                  />
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-[#86868B] dark:text-[#98989D]">
                      当前字数：{refText.length}
                      {refText.length > 0 && refText.length < 50 && <span className="text-[#FF9500] ml-1">（建议至少 50 字）</span>}
                    </p>
                    <button
                      type="button"
                      disabled={analyzing || refText.trim().length < 50}
                      onClick={handleExtractStyle}
                      className="inline-flex items-center gap-1.5 bg-[#007AFF] dark:bg-[#0A84FF] hover:bg-[#0066D6] dark:hover:bg-[#0070E0] text-white px-4 py-1.5 rounded-xl text-sm font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                    >
                      {analyzing ? <Loading mini text="AI 分析中…" /> : <><Wand2 className="w-3.5 h-3.5" /> AI 分析提取风格</>}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ================================================================
          ⚙️ 高级自定义（折叠面板）
          ================================================================ */}
      <section>
        <button
          type="button"
          onClick={() => {
            if (!isCustomOpen && activeSource !== 'custom') setSelectedPresetId(null)
            setIsCustomOpen(!isCustomOpen)
          }}
          className={`
            w-full flex items-center justify-between p-4 rounded-2xl border transition-all bg-white dark:bg-[#2C2C2E]
            ${isCustomOpen ? 'border-black/[0.12] bg-black/[0.02]' : 'border-black/[0.12] hover:border-black/[0.12] shadow-[0_1px_3px_rgba(0,0,0,0.08),0_4px_12px_rgba(0,0,0,0.06)]'}
          `}
        >
          <div className="flex items-center gap-2">
            <span className="text-lg">⚙️</span>
            <span className="font-medium text-[#1D1D1F] dark:text-white">高级自定义</span>
            <span className="text-xs text-[#86868B] dark:text-[#98989D] font-normal">粘贴参考文段，AI 自动分析风格</span>
          </div>
          <ChevronDown className={`w-5 h-5 text-[#86868B] dark:text-[#98989D] transition-transform duration-200 ${isCustomOpen ? 'rotate-180' : ''}`} />
        </button>

        {isCustomOpen && (
          <div className="mt-3 pl-2 animate-fadeIn">
            <div className="mb-3">
              <textarea
                className={`w-full font-mono text-sm leading-relaxed resize-y ${inputCls}`}
                rows={6}
                placeholder="粘贴你喜欢的爆款小说片段（建议 200~500 字）…"
                value={rawText}
                onChange={(e) => { setRawText(e.target.value); if (activeSource === 'custom') setActiveSource(null) }}
                disabled={analyzing}
              />
              <div className="flex items-center justify-between mt-1.5">
                <p className="text-xs text-[#86868B] dark:text-[#98989D]">
                  当前字数：{rawText.length}
                  {rawText.length > 0 && rawText.length < 50 && <span className="text-[#FF9500] ml-1">（建议至少 50 字）</span>}
                </p>
                <button
                  className="inline-flex items-center gap-1.5 bg-[#007AFF] dark:bg-[#0A84FF] hover:bg-[#0066D6] dark:hover:bg-[#0070E0] text-white px-4 py-1.5 rounded-xl text-sm font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  disabled={analyzing || rawText.trim().length < 50}
                  onClick={handleAnalyze}
                >
                  {analyzing ? <Loading mini text="AI 分析中…" /> : <><Search className="w-3.5 h-3.5" /> 分析爆款风格</>}
                </button>
              </div>
            </div>
            {error && (
              <div className="flex items-center gap-2 text-red-500 text-sm bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ================================================================
          风格分析结果预览
          ================================================================ */}
      {confirmed && (
        <div className="bg-[#34C759]/[0.06] rounded-2xl border border-[#34C759]/20 animate-fadeIn">
          <div className="p-5 space-y-3">
            <p className="text-[#34C759] font-semibold flex items-center gap-2">
              <Check className="w-5 h-5" />
              风格已设定
            </p>
            <div className="text-sm text-[#1D1D1F] dark:text-white/70 space-y-1.5">
              <p>
                <span className="font-medium text-[#1D1D1F] dark:text-white">当前风格：</span>
                <span className="ml-1 text-xs bg-[#34C759]/10 text-[#34C759] px-2 py-0.5 rounded-full font-medium">{style!.genre}</span>
              </p>
              {style!.analysis.writing_style && <p><span className="font-medium text-[#1D1D1F] dark:text-white">文风：</span>{style!.analysis.writing_style}</p>}
              {style!.analysis.pacing && <p><span className="font-medium text-[#1D1D1F] dark:text-white">节奏：</span>{style!.analysis.pacing}</p>}
              {style!.analysis.characteristics && <p><span className="font-medium text-[#1D1D1F] dark:text-white">行文特点：</span>{style!.analysis.characteristics}</p>}
              {style!.style_prompt && (
                <div className="mt-2 p-3 bg-white dark:bg-[#2C2C2E] rounded-xl border border-[#34C759]/10">
                  <p className="font-medium text-xs text-[#86868B] dark:text-[#98989D] mb-1">风格指令（将注入后续所有生成环节）：</p>
                  <p className="text-xs text-[#1D1D1F] dark:text-white/60 font-mono whitespace-pre-wrap leading-relaxed">{style!.style_prompt}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          操作按钮
          ================================================================ */}
      <div className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-3">
          <p className="text-xs text-[#86868B] dark:text-[#98989D]">
            {activeSource === 'preset' ? '🔥 已使用爆款预设模板'
              : activeSource === 'genre' ? '📚 已选择常规小说流派'
              : activeSource === 'custom' ? '⚙️ 已通过自定义文段分析风格'
              : '请选择一种风格设定方式'}
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setRolledIdea(null); setSelectedPresetId(null); setActiveSource(null)
                setSelectedGenre(''); setRawText(''); setCustomStyleInput('')
                setRefText(''); setError(''); setIsCustomOpen(false); setExtracting(false)
                consumedRef.current = false
                useGenerationStore.getState().clearCurrentStepData(0)
              }}
              className="flex items-center gap-1.5 px-4 py-2 text-sm text-[#86868B] dark:text-[#98989D] border border-black/[0.12] rounded-xl hover:text-[#FF3B30] hover:border-[#FF3B30]/30 hover:bg-[#FF3B30]/[0.04] transition-colors"
              title="清空当前页面的输入内容"
            >
              <Trash2 className="w-3.5 h-3.5" /> 清空本页输入
            </button>
          )}
        </div>
        <button
          className="bg-[#007AFF] dark:bg-[#0A84FF] text-white px-6 py-2.5 rounded-xl font-medium hover:bg-[#0066D6] dark:hover:bg-[#0070E0] disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm"
          disabled={!confirmed}
          onClick={handleConfirm}
        >
          {confirmed ? '确认，下一步 →' : '请先完成风格设定'}
        </button>
      </div>
    </div>
  )
}
