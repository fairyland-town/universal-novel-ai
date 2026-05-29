/* ──────────────────────────────────────────────
   API 客户端 — 封装后端生成接口
   ────────────────────────────────────────────── */

import type {
  Chapter,
  ChapterOutline,
  Character,
  PlotOutline,
  StyleProfile,
  TimelineEntry,
  WorldSetting,
} from '../types'
import { getApiBase } from '../lib/tauri'

const API_BASE = getApiBase()
const BASE = `${API_BASE}/api/generate`

/* ── 通行证（Passkey）初始化 ────────────────── */

const PASSKEY_STORAGE_KEY = 'novel_test_passkey'

/**
 * 应用启动时调用：检查 localStorage 中是否已有通行证，
 * 没有则弹出自定义 HTML 输入框（兼容手机浏览器）。
 * 返回 Promise，用户输入正确后 resolve，应用才开始渲染。
 *
 * 通行证 = 项目 ID，两者始终同步：
 * - novel_test_passkey: 当前通行证
 * - novel_active_project: 当前项目 ID
 * - novel_projects: 项目列表
 */
export function initPasskey(): Promise<void> {
  const passkey = localStorage.getItem(PASSKEY_STORAGE_KEY)
  if (passkey && passkey.trim()) {
    // 已有通行证 → 确保项目列表中有对应条目
    syncPasskeyToProjects(passkey.trim())
    return Promise.resolve()
  }

  return new Promise<void>((resolve) => {
    // 注入自定义弹窗（兼容微信/QQ 内置浏览器）
    const overlay = document.createElement('div')
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;padding:16px;'
    overlay.innerHTML = `
      <div style="background:#fff;border-radius:16px;padding:32px 24px;max-width:360px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.3);text-align:center;">
        <div style="font-size:40px;margin-bottom:12px;">🔑</div>
        <h2 style="font-size:18px;font-weight:700;color:#1f2937;margin:0 0 8px;">欢迎参与内测</h2>
        <p style="font-size:13px;color:#6b7280;margin:0 0 20px;">请输入您的通行证以继续</p>
        <input id="passkey-input" type="text" placeholder="请输入通行证"
          style="width:100%;box-sizing:border-box;padding:12px 16px;border:2px solid #e5e7eb;border-radius:10px;font-size:16px;outline:none;transition:border-color 0.2s;"
        />
        <button id="passkey-confirm"
          style="width:100%;box-sizing:border-box;margin-top:12px;padding:12px;background:#4f46e5;color:#fff;border:none;border-radius:10px;font-size:15px;font-weight:600;cursor:pointer;"
        >确认进入</button>
        <p id="passkey-error" style="font-size:12px;color:#ef4444;margin:8px 0 0;display:none;">必须输入通行证才能使用</p>
      </div>
    `
    document.body.appendChild(overlay)

    const input = document.getElementById('passkey-input') as HTMLInputElement
    const btn = document.getElementById('passkey-confirm')!
    const err = document.getElementById('passkey-error')!

    input.addEventListener('focus', () => { input.style.borderColor = '#818cf8' })
    input.addEventListener('blur', () => { input.style.borderColor = '#e5e7eb' })

    const doConfirm = () => {
      const val = input.value.trim()
      if (val) {
        localStorage.setItem(PASSKEY_STORAGE_KEY, val)
        // 同步通行证到项目系统
        syncPasskeyToProjects(val)
        overlay.remove()
        resolve()
      } else {
        err.style.display = 'block'
        input.style.borderColor = '#ef4444'
        input.focus()
      }
    }

    btn.addEventListener('click', doConfirm)
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') doConfirm() })

    setTimeout(() => input.focus(), 100)
  })
}

/**
 * 将通行证同步到项目系统 — 确保通行证和项目 ID 一一对应。
 * 如果项目列表中没有该通行证对应的项目，自动创建。
 */
function syncPasskeyToProjects(passkey: string) {
  const PROJECTS_KEY = 'novel_projects'
  const ACTIVE_KEY = 'novel_active_project'

  // 设置当前活跃项目
  localStorage.setItem(ACTIVE_KEY, passkey)

  // 确保项目列表中有该通行证对应的项目
  try {
    const projects: { id: string; name: string; createdAt: string; updatedAt: string }[] =
      JSON.parse(localStorage.getItem(PROJECTS_KEY) ?? '[]')
    if (!projects.some(p => p.id === passkey)) {
      const now = new Date().toISOString()
      projects.unshift({
        id: passkey,
        name: `小说项目 (${passkey})`,
        createdAt: now,
        updatedAt: now,
      })
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects))
    }
  } catch {
    // ignore
  }
}

/** 从 localStorage 读取已存的通行证（调用前确保 initPasskey 已执行）。 */
function getPasskey(): string {
  return localStorage.getItem(PASSKEY_STORAGE_KEY) ?? ''
}

/** 将通行证编码为 ISO-8859-1 安全的 header 值（解决中文用户名导致 fetch 报错） */
function getPasskeyHeader(): string {
  const pk = getPasskey()
  // encodeURIComponent 将非 ASCII 字符编码为 %XX，纯 ASCII 字符不变
  return encodeURIComponent(pk)
}

/** 获取当前小说标题（用于后端子文件夹隔离）。 */
function getNovelTitle(): string {
  try {
    const raw = localStorage.getItem(getProgressKey())
    if (raw) {
      const parsed = JSON.parse(raw)
      return parsed?.state?.novel_title || ''
    }
  } catch {
    // ignore
  }
  return ''
}

/** 获取当前 localStorage key（与项目 ID 挂钩）。 */
function getProgressKey(): string {
  const pk = localStorage.getItem('novel_test_passkey')?.trim()
  return pk ? `novel_factory_progress_${pk}` : 'novel_factory_progress'
}

/**
 * 深度清洗所有字符串字段中的 ```json / ``` 标记——
 * 后端 _parse_json 降级时可能把包含代码块标记的原始 LLM 文本塞入字符串字段。
 */
function deepCleanJsonMarkers<T>(data: T): T {
  if (typeof data === 'string') {
    return data
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim() as unknown as T
  }
  if (Array.isArray(data)) {
    return data.map(deepCleanJsonMarkers) as unknown as T
  }
  if (data !== null && typeof data === 'object') {
    const cleaned: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      cleaned[k] = deepCleanJsonMarkers(v)
    }
    return cleaned as T
  }
  return data
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Test-Passkey': getPasskeyHeader(),
      'X-Novel-Title': getNovelTitle(),
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail ?? res.statusText
    throw new Error(detail)
  }
  const raw: T = await res.json()
  return deepCleanJsonMarkers(raw)
}

async function patch<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Test-Passkey': getPasskeyHeader(),
      'X-Novel-Title': getNovelTitle(),
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail ?? res.statusText
    throw new Error(detail)
  }
  const raw: T = await res.json()
  return deepCleanJsonMarkers(raw)
}


/* ── 世界观 ─────────────────────────────────── */

export function generateWorld(prompt: string, styleHint = '', styleProfile?: StyleProfile) {
  return post<WorldSetting>(`${BASE}/world`, {
    prompt,
    style_hint: styleHint,
    style_profile: styleProfile ?? null,
  })
}

/* ── 角色 ───────────────────────────────────── */

export function generateCharacter(worldSetting: WorldSetting, characterHint: string, styleProfile?: StyleProfile) {
  return post<Character>(`${BASE}/character`, {
    world_setting: worldSetting,
    character_hint: characterHint,
    style_profile: styleProfile ?? null,
  })
}

/* ── 批量主角生成 ──────────────────────────── */

export function generateBatchCharacters(
  worldSetting: WorldSetting,
  names: string[],
  styleProfile?: StyleProfile,
) {
  return post<Character[]>(`${BASE}/characters/batch`, {
    world_setting: worldSetting,
    names,
    style_profile: styleProfile ?? null,
  })
}

/* ── 配角生成 ──────────────────────────────── */

export function generateExtraCharacter(
  worldSetting: WorldSetting,
  characterHint: string,
  styleProfile?: StyleProfile,
) {
  return post<Character>(`${BASE}/character/extra`, {
    world_setting: worldSetting,
    character_hint: characterHint,
    style_profile: styleProfile ?? null,
  })
}

/* ── 剧情大纲 ───────────────────────────────── */


export function generatePlot(
  worldSetting: WorldSetting,
  characters: Character[],
  plotHint: string,
  styleProfile?: StyleProfile,
) {
  return post<PlotOutline>(`${BASE}/plot`, {
    world_setting: worldSetting,
    characters,
    plot_hint: plotHint,
    style_profile: styleProfile ?? null,
  })
}

/* ── 章内细纲生成（路线 B 第一步） ─────────── */

export function generateChapterOutline(
  worldSetting: WorldSetting,
  characters: Character[],
  plotOutline: PlotOutline,
  previousSummary = '',
  chapterNumber = 1,
  styleProfile?: StyleProfile,
  timeline: TimelineEntry[] = [],
  targetTotalChapters: number | null = null,
  wordsPerChapter = 3000,
  volumeSummaries: { volume_number: number; title: string; summary: string }[] = [],
  novelSummary: { summary: string } | null = null,
  arcSummaries: { arc_id: string; summary: string }[] = [],
  currentArc: { title: string; core_conflict: string; resolution: string } | null = null,
) {
  return post<ChapterOutline>(`${BASE}/chapter_outline`, {
    world_setting: worldSetting,
    characters,
    plot_outline: plotOutline,
    previous_summary: previousSummary,
    chapter_number: chapterNumber,
    style_profile: styleProfile ?? null,
    timeline,
    target_total_chapters: targetTotalChapters,
    words_per_chapter: wordsPerChapter,
    volume_summaries: volumeSummaries,
    novel_summary: novelSummary,
    arc_summaries: arcSummaries,
    current_arc: currentArc,
  })
}

/* ── 基于细纲扩写正文（路线 B 第二步） ──── */

export function generateChapterFromOutline(
  worldSetting: WorldSetting,
  characters: Character[],
  plotOutline: PlotOutline,
  previousSummary: string,
  chapterNumber: number,
  chapterOutline: ChapterOutline,
  targetTotalChapters: number | null = null,
  wordsPerChapter = 3000,
  styleProfile?: StyleProfile,
  timeline: TimelineEntry[] = [],
  tempInjection?: string | null,
  volumeSummaries: { volume_number: number; title: string; summary: string }[] = [],
  novelSummary: { summary: string } | null = null,
  arcSummaries: { arc_id: string; summary: string }[] = [],
  currentArc: { title: string; core_conflict: string; resolution: string } | null = null,
) {
  return post<Chapter>(`${BASE}/chapter_from_outline`, {
    world_setting: worldSetting,
    characters,
    plot_outline: plotOutline,
    previous_summary: previousSummary,
    chapter_number: chapterNumber,
    chapter_outline: chapterOutline,
    target_total_chapters: targetTotalChapters,
    words_per_chapter: wordsPerChapter,
    style_profile: styleProfile ?? null,
    timeline,
    temp_injection: tempInjection ?? null,
    volume_summaries: volumeSummaries,
    novel_summary: novelSummary,
    arc_summaries: arcSummaries,
    current_arc: currentArc,
  })
}

/* ── 章节（非流式，原有） ─────────────────── */

export function generateChapter(
  worldSetting: WorldSetting,
  characters: Character[],
  plotOutline: PlotOutline,
  previousSummary = '',
  chapterNumber = 1,
  styleProfile?: StyleProfile,
  timeline: TimelineEntry[] = [],
  targetTotalChapters: number | null = null,
) {
  return post<Chapter>(`${BASE}/chapter`, {
    world_setting: worldSetting,
    characters,
    plot_outline: plotOutline,
    previous_summary: previousSummary,
    chapter_number: chapterNumber,
    style_profile: styleProfile ?? null,
    timeline,
    target_total_chapters: targetTotalChapters,
  })
}

/* ── 本书简介生成（在剧情大纲与书名之间） ──── */

export interface BookDescriptionResponse {
  description: string
}

/** 基于世界观、风格、角色和可选剧情大纲，AI 一键生成本书简介（150~300 字封底文案风格）。 */
export function generateBookDescription(
  worldSetting: WorldSetting,
  styleProfile: StyleProfile | null,
  characters: Character[],
  plotOutline: PlotOutline | null,
) {
  return post<BookDescriptionResponse>(`${BASE}/book_description`, {
    world_setting: worldSetting,
    style_profile: styleProfile ?? null,
    characters,
    plot_outline: plotOutline,
  })
}

/* ── 剧情脑洞推演（第四步：一键智能推演大纲） ──── */


export interface StoryOutlineIdeaResponse {
  idea: string
}

export function generateStoryOutlineIdea(
  worldDescription: string,
  characters: Character[],
) {
  return post<StoryOutlineIdeaResponse>(`${BASE}/story_outline_idea`, {
    world_description: worldDescription,
    characters,
  })
}

/* ── 随机脑洞 (Few-Shot) ──────────────────── */

export interface RandomIdeaResponse {
  idea: string
}

export function generateRandomIdea(examples: string[]) {
  return post<RandomIdeaResponse>(`${BASE}/random_idea`, { examples })
}

/* ── 「爆款风格」AI 脑洞生成（完整结构化）── */

export interface RandomIdeaFullResponse {
  idea: {
    id: string
    name: string
    emoji: string
    description: string
    targetPresetId: string
    world_description: string
  }
}

/** 基于三大爆款预设，AI 随机选择一个风格生成完整的结构化脑洞（含 name/emoji/description/targetPresetId/world_description）。 */
export function generateRandomIdeaFull(presetContext: string) {
  return post<RandomIdeaFullResponse>(`${BASE}/random_idea_full`, {
    preset_context: presetContext,
  })
}

/* ── 脑洞灵感库（RANDOM_IDEAS）消耗与补货 ── */

const INSPIRATIONS_BASE = `${API_BASE}/api/inspirations`

export interface IdeaItemData {
  id: string
  name: string
  emoji: string
  description: string
  targetPresetId: string
  world_description: string
}

/** 获取后端动态管理的脑洞灵感库完整列表 */
export async function fetchIdeas(): Promise<{ ideas: IdeaItemData[] }> {
  try {
    const r = await fetch(INSPIRATIONS_BASE + '/ideas', {
      headers: { 'X-Test-Passkey': getPasskeyHeader(), 'X-Novel-Title': getNovelTitle() },
    })
    if (!r.ok) {
      console.warn('[fetchIdeas] API 返回非 200:', r.status, r.statusText)
      return { ideas: [] }
    }
    const data = await r.json()
    if (!data || !Array.isArray(data.ideas)) {
      console.warn('[fetchIdeas] API 返回格式异常:', data)
      return { ideas: [] }
    }
    return data
  } catch (err) {
    console.warn('[fetchIdeas] 网络请求失败:', err)
    return { ideas: [] }
  }
}

/** 消耗一条脑洞，触发后台异步 AI 补货 */
export function consumeIdea(id: string, style: string) {
  return post<{ ok: boolean; message: string }>(INSPIRATIONS_BASE + '/consume', { id, style })
}


/* ── 时间线记忆提取 ──────────────────────── */

export function generateTimelineUpdate(
  chapterContent: string,
  chapterNumber: number,
  worldSetting: WorldSetting,
  characters: Character[],
) {
  return post<TimelineEntry>(`${BASE}/timeline_update`, {
    chapter_content: chapterContent,
    chapter_number: chapterNumber,
    world_setting: worldSetting,
    characters,
  })
}

/* ── 后端物理存档（企业级双保险） ─────────── */
const ARCHIVE_BASE = `${API_BASE}/api/archive`

/**
 * 枚举当前 Store 状态，推送到后端写入 current_draft.json。
 */
export function saveDraftToBackend(state: {
  step: number
  style: unknown
  world: unknown
  world_description: string
  characters: unknown[]
  plot: unknown
  plot_idea: string
  chapter: unknown
  chapters: unknown[]
  timeline: unknown[]
  novel_title: string
  maxUnlockedStep: number
  chapterOutline: unknown
  generationConfig: unknown
  male_lead_name: string | null
  female_lead_name: string | null
  temp_injection: string | null
  world_style_hint: string
  character_extra_hint: string
  plot_hint: string
  chapter_prev_summary: string
  sourceInspirationId: string
}) {
  return post<{ ok: boolean }>(`${ARCHIVE_BASE}/save`, {
    step: state.step,
    style: state.style ?? null,
    world: state.world ?? null,
    world_description: state.world_description,
    characters: state.characters,
    plot: state.plot ?? null,
    plot_idea: state.plot_idea,
    chapter: state.chapter ?? null,
    chapters: state.chapters,
    timeline: state.timeline,
    novel_title: state.novel_title,
    max_unlocked_step: state.maxUnlockedStep,
    chapter_outline: state.chapterOutline ?? null,
    generation_config: state.generationConfig ?? null,
    male_lead_name: state.male_lead_name,
    female_lead_name: state.female_lead_name,
    temp_injection: state.temp_injection,
    world_style_hint: state.world_style_hint,
    character_extra_hint: state.character_extra_hint,
    plot_hint: state.plot_hint,
    chapter_prev_summary: state.chapter_prev_summary,
    source_inspiration_id: state.sourceInspirationId,
  })
}

/** 从后端物理草稿箱加载整本书的快照。 */
export function loadDraftFromBackend() {
  return fetch(`${ARCHIVE_BASE}/load`, {
    headers: { 'X-Test-Passkey': getPasskeyHeader(), 'X-Novel-Title': getNovelTitle() },
  }).then((r) => {
    if (!r.ok) throw new Error('加载草稿失败')
    return r.json() as Promise<{ draft: Record<string, unknown> | null }>
  })
}

/** 增量存档 — 只发送变化的字段，后端合并到已有草稿。 */
export function saveDraftIncremental(changedFields: Record<string, unknown>) {
  return patch<{ ok: boolean }>(`${ARCHIVE_BASE}/save`, changedFields)
}

/** 小说正式完结，删除后端物理草稿 + 阅后即焚。
 *
 * @param sourceInspirationId 开书时消耗的脑洞灵感 ID，传入后后端会物理删除该脑洞
 */
export function finalizeDraftBackend(sourceInspirationId?: string) {
  return post<{ ok: boolean }>(`${ARCHIVE_BASE}/finalize`, {
    source_inspiration_id: sourceInspirationId ?? '',
  })
}

/* ── 按章存取（百万字长篇核心） ──────────────────────────── */

/** 获取所有章节的元数据列表（不含 content）。 */
export async function fetchChapterMetaList(): Promise<{ chapters: Record<string, unknown>[] }> {
  try {
    const r = await fetch(`${ARCHIVE_BASE}/chapters`, {
      headers: { 'X-Test-Passkey': getPasskeyHeader(), 'X-Novel-Title': getNovelTitle() },
    })
    if (!r.ok) return { chapters: [] }
    const data = await r.json()
    return data?.chapters ? data : { chapters: [] }
  } catch {
    return { chapters: [] }
  }
}

/** 加载单章正文。 */
export async function fetchChapterContent(chapterNumber: number): Promise<Record<string, unknown> | null> {
  try {
    const r = await fetch(`${ARCHIVE_BASE}/chapter/${chapterNumber}`, {
      headers: { 'X-Test-Passkey': getPasskeyHeader(), 'X-Novel-Title': getNovelTitle() },
    })
    if (!r.ok) return null
    const data = await r.json()
    return data?.chapter ?? null
  } catch {
    return null
  }
}

/** 保存单章正文到后端。 */
export function saveChapterContent(chapterNumber: number, chapterData: unknown) {
  return post<{ ok: boolean }>(`${ARCHIVE_BASE}/chapter/${chapterNumber}`, chapterData)
}

/** 删除单章正文。 */
export function deleteChapterContent(chapterNumber: number) {
  return post<{ ok: boolean }>(`${ARCHIVE_BASE}/chapter/${chapterNumber}`, {})
}

/* ── 书名重新生成 ───────────────────────── */

export function generateNovelTitle(
  worldSetting: WorldSetting,
  styleProfile: StyleProfile | null,
  characters: Character[],
  plotOutline: PlotOutline | null,
) {
  return post<{ title: string }>(`${BASE}/novel_title`, {
    world_setting: worldSetting,
    style_profile: styleProfile ?? null,
    characters,
    plot_outline: plotOutline ?? null,
  })
}

/* ── 风格分析 ───────────────────────────── */

export function analyzeStyle(genre: string, rawText: string) {
  return post<StyleProfile>(`${BASE}/analyze/style`, {
    genre,
    raw_text: rawText,
  })
}

/* ── 章节流式生成（SSE / 打字机效果） ────── */

export interface StreamCallbacks {
  onChunk: (text: string) => void
  onDone: (title: string, wordCount: number) => void
  onError: (message: string) => void
}

export async function fetchChapterStream(
  worldSetting: WorldSetting,
  characters: Character[],
  plotOutline: PlotOutline,
  previousSummary: string,
  chapterNumber: number,
  callbacks: StreamCallbacks,
  styleProfile?: StyleProfile,
  timeline: TimelineEntry[] = [],
  targetTotalChapters: number | null = null,
): Promise<void> {
  const { onChunk, onDone, onError } = callbacks

  const res = await fetch(`${BASE}/chapter/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Test-Passkey': getPasskeyHeader(),
      'X-Novel-Title': getNovelTitle(),
    },
    body: JSON.stringify({
      world_setting: worldSetting,
      characters,
      plot_outline: plotOutline,
      previous_summary: previousSummary,
      chapter_number: chapterNumber,
      style_profile: styleProfile ?? null,
      timeline,
      target_total_chapters: targetTotalChapters,
    }),
  })

  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail ?? res.statusText
    onError(detail)
    return
  }

  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      // 保留最后不完整的一行到下次解析
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data: ')) continue

        try {
          const data = JSON.parse(trimmed.slice(6))
          switch (data.type) {
            case 'chunk':
              onChunk(data.content)
              break
            case 'done':
              onDone(data.title, data.word_count)
              break
            case 'error':
              onError(data.message)
              break
          }
        } catch {
          // 跳过解析失败的 SSE 行
        }
      }
    }
  } finally {
    reader.releaseLock()
  }
}

/* ── 分层记忆系统 — 摘要生成 API ──────────────────────── */

export interface VolumeSummaryResponse {
  volume_number: number
  start_chapter: number
  end_chapter: number
  title: string
  summary: string
  key_events: string[]
}

export interface NovelSummaryResponse {
  title: string
  summary: string
  genre: string
  total_chapters: number
}

/** 将 10-20 章的详细摘要合并为卷级摘要。 */
export function generateVolumeSummary(
  volumeNumber: number,
  startChapter: number,
  endChapter: number,
  chapterSummaries: { chapter_number: number; summary: string; state_changes: string }[],
  worldSetting?: WorldSetting,
) {
  return post<VolumeSummaryResponse>(`${BASE}/volume_summary`, {
    volume_number: volumeNumber,
    start_chapter: startChapter,
    end_chapter: endChapter,
    chapter_summaries: chapterSummaries,
    world_setting: worldSetting ?? null,
  })
}

/** 基于卷级摘要生成全书级摘要。 */
export function generateNovelSummary(
  title: string,
  genre: string,
  totalChapters: number,
  volumeSummaries: { volume_number: number; title: string; summary: string }[],
  worldDescription = '',
) {
  return post<NovelSummaryResponse>(`${BASE}/novel_summary`, {
    title,
    genre,
    total_chapters: totalChapters,
    volume_summaries: volumeSummaries,
    world_description: worldDescription,
  })
}

/* ── 弧线续写引擎 ─────────────────────────────── */

interface ArcContinuationResponse {
  title: string
  summary: string
  order: number
  planned_chapters: number
  start_chapter: number
  end_chapter: number | null
  status: string
  core_conflict: string
  key_characters: string[]
  resolution: string
}

interface ArcSummaryResponse {
  arc_id: string
  arc_title: string
  start_chapter: number
  end_chapter: number
  summary: string
  key_events: string[]
  character_arcs: string[]
}

export function generateArcContinuation(
  worldSetting: WorldSetting,
  characters: Character[],
  plotOutline: PlotOutline,
  timeline: TimelineEntry[],
  volumeSummaries: { volume_number: number; title: string; summary: string }[],
  novelSummary: { summary: string } | null,
  currentArcs: { order: number; title: string; summary: string; status: string }[],
  nextArcOrder: number,
  nextStartChapter: number,
) {
  return post<ArcContinuationResponse>(`${BASE}/arc_continuation`, {
    world_setting: worldSetting,
    characters,
    plot_outline: plotOutline,
    timeline,
    volume_summaries: volumeSummaries,
    novel_summary: novelSummary,
    current_arcs: currentArcs,
    next_arc_order: nextArcOrder,
    next_start_chapter: nextStartChapter,
  })
}

export function generateArcSummary(
  arc: { id: string; title: string; start_chapter: number; end_chapter: number },
  chapterSummaries: { chapter_number: number; summary: string; state_changes?: string }[],
) {
  return post<ArcSummaryResponse>(`${BASE}/arc_summary`, {
    arc,
    chapter_summaries: chapterSummaries,
  })
}

/* ── 存储配置 API ─────────────────────────────── */

const CONFIG_BASE = `${API_BASE}/api/config`

interface StorageConfigResponse {
  storage_root: string
  is_default: boolean
  config_file: string
}

/** 获取当前存储配置。 */
export async function getStorageConfig(): Promise<StorageConfigResponse> {
  const r = await fetch(`${CONFIG_BASE}/storage`, {
    headers: { 'X-Test-Passkey': getPasskeyHeader() },
  })
  if (!r.ok) throw new Error('获取存储配置失败')
  return r.json()
}

/** 修改存储根目录。 */
export async function setStorageConfig(storageRoot: string): Promise<{ ok: boolean; storage_root: string }> {
  const r = await fetch(`${CONFIG_BASE}/storage`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Test-Passkey': getPasskeyHeader(),
    },
    body: JSON.stringify({ storage_root: storageRoot }),
  })
  if (!r.ok) {
    const detail = (await r.json().catch(() => null))?.detail ?? r.statusText
    throw new Error(detail)
  }
  return r.json()
}
