import { useCallback, useEffect, useRef, useState } from 'react'
import {
 fetchChapterContent,
 fetchChapterStream,
 generateArcContinuation,
 generateArcSummary,
 generateChapterFromOutline,
 generateChapterOutline,
 generateNovelSummary,
 generateTimelineUpdate,
 generateVolumeSummary,
} from '../../services/api'
import { useGenerationStore } from '../../stores/generationStore'
import { useReadOnlyToast } from '../useReadOnlyToast'
import ReadOnlyBanner from '../ReadOnlyBanner'
import NovelTitleBanner from '../NovelTitleBanner'
import Loading from '../common/Loading'
import type { Chapter, StoryArc } from '../../types'
import TimelinePanel from './TimelinePanel'
import ChaptersReviewPanel from './ChaptersReviewPanel'

interface Props {
 onBack: () => void
}

export default function ChapterStep({ onBack }: Props) {
 const {
  world, characters, style, plot,
  chapter, isGenerating, timeline,
  chapterOutline, generationConfig,
  temp_injection,
  setChapter, setGenerating, updateChapter,
  addTimelineEntry,
  addChapter,
  setChapterOutline,
  updateChapterOutlineItem,
  addChapterOutlineItem,
  removeChapterOutlineItem,
  setGenerationConfig,
  setTempInjection,
  isNavigatedBack,
  chapters,
  addVolumeSummary, setNovelSummary,
  arcs, currentArcIndex, arcSummaries,
  addArc, updateArc, setCurrentArcIndex, addArcSummary,
 } = useGenerationStore()

 /* ── 初始化迁移：已有 chapter 但未加入 chapters[] ── */
 useEffect(() => {
  if (chapter && chapter.content) {
   const exists = chapters.some((c) => c.chapter_number === chapter.chapter_number)
   if (!exists) {
    addChapter(chapter)
   }
  }
 }, []) // eslint-disable-line react-hooks/exhaustive-deps

 /* ── 按需加载：从 localStorage 恢复的 chapter 无 content，从后端加载 ── */
 useEffect(() => {
  if (chapter && !chapter.content) {
   fetchChapterContent(chapter.chapter_number).then((data) => {
    if (data) {
     const fullChapter = data as unknown as Chapter
     useGenerationStore.setState({ chapter: fullChapter })
    }
   })
  }
 }, []) // eslint-disable-line react-hooks/exhaustive-deps

 /* ── 只读模式：顶栏穿梭回看 ──────────── */
 const readOnly = isNavigatedBack

 /* ── 🔒 童锁：独立于只读，上锁后只能查看 ── */
 const [childLock, setChildLock] = useState(false)
 const locked = readOnly || childLock

 /* ── 只读 Toast 拦截 ───────────────────── */
 const { readOnlyCaptureHandler, ToastContainer } = useReadOnlyToast()

 /** 如果 store 中已有 chapter，初始化时保持其章节序号；否则从 timeline 推算下一章 */
 const initialChapterNum = chapter
  ? chapter.chapter_number
  : timeline.length > 0
   ? timeline[timeline.length - 1].chapter_number + 1
   : 1
 const [chapterNum, setChapterNum] = useState(initialChapterNum)
 const [prevSummary, setPrevSummary] = useState('')
 const [error, setError] = useState('')

 /* ── 移动端 Tab ──────────────── */
 const [mobileTab, setMobileTab] = useState<'editor' | 'timeline' | 'review'>('editor')

 /* ── 流式/扩写 状态 ─────────── */
 const [streamContent, setStreamContent] = useState('')
 const [streamTitle, setStreamTitle] = useState('')
 const [streaming, setStreaming] = useState(false)
 const aborterRef = useRef<AbortController | null>(null)
 const textareaRef = useRef<HTMLTextAreaElement>(null)
 const streamContentRef = useRef('')

 /* ── 细纲生成状态 ───────────── */
 const [generatingOutline, setGeneratingOutline] = useState(false)

 /* ── 记忆提取状态 ───────────── */
 const [savingMemory, setSavingMemory] = useState(false)
 /** 从持久化 timeline 推导当前章节是否已保存（而非依赖本地状态，防止刷新后回退） */
 const chapterSaved = chapter
  ? timeline.some((t) => t.chapter_number === chapter.chapter_number)
  : false

 /* ── 🎬 导演加戏成功徽章 ────── */
 const [showSuccessBadge, setShowSuccessBadge] = useState(false)

 /* ── 自动滚动 ───────────────── */
 useEffect(() => {
  if (textareaRef.current) {
   textareaRef.current.scrollTop = textareaRef.current.scrollHeight
  }
 }, [streamContent])

 useEffect(() => {
  return () => {
   aborterRef.current?.abort()
  }
 }, [])

 /* ── 细纲：折叠面板 ─────────── */
 const [outlineCollapsed, setOutlineCollapsed] = useState(false)

 /* ================================================================
   第一步：生成本章细纲
   ================================================================ */
 const handleGenerateOutline = async () => {
  if (!world || !plot) return
  setError('')
  setGeneratingOutline(true)
  setGenerating(true)

  try {
   const store = useGenerationStore.getState()
   const currentArc = arcs.length > 0 && currentArcIndex < arcs.length ? arcs[currentArcIndex] : null
   const outline = await generateChapterOutline(
    world,
    characters,
    plot,
    prevSummary.trim(),
    chapterNum,
    style ?? undefined,
    timeline,
    generationConfig.target_total_chapters,
    generationConfig.words_per_chapter,
    store.volumeSummaries,
    store.novelSummary,
    store.arcSummaries,
    currentArc,
   )
   setChapterOutline(outline)
   setOutlineCollapsed(false)
  } catch (e: unknown) {
   setError(e instanceof Error ? e.message : '细纲生成失败')
  } finally {
   setGeneratingOutline(false)
   setGenerating(false)
  }
 }

 /* ================================================================
   第二步：确认细纲 → 扩写正文
   ================================================================ */
 const handleConfirmOutlineAndGenerate = async () => {
  if (!world || !plot || !chapterOutline) return
  setError('')
  setGenerating(true)
  setStreaming(true)
  setStreamContent('')
  setStreamTitle('')

  try {
   const store = useGenerationStore.getState()
   const currentArc = arcs.length > 0 && currentArcIndex < arcs.length ? arcs[currentArcIndex] : null
   const result = await generateChapterFromOutline(
    world,
    characters,
    plot,
    prevSummary.trim(),
    chapterNum,
    chapterOutline,
    generationConfig.target_total_chapters,
    generationConfig.words_per_chapter,
    style ?? undefined,
    timeline,
    temp_injection, // ← 传递导演加戏指令
    store.volumeSummaries,
    store.novelSummary,
    store.arcSummaries,
    currentArc,
   )
   setStreamContent(result.content)
   setStreamTitle(result.title)
   setStreaming(false)
   setGenerating(false)
   setChapter(result)

   /* ── 🎬 导演加戏成功反馈 ── */
   if (temp_injection?.trim()) {
    setShowSuccessBadge(true)
    setTempInjection('') // 清空加戏框
    setTimeout(() => setShowSuccessBadge(false), 3000)
   }
  } catch (e: unknown) {
   setStreaming(false)
   setGenerating(false)
   setError(e instanceof Error ? e.message : '扩写生成失败')
  }
 }

 /* ================================================================
   原有：流式生成（保留兼容）
   ================================================================ */
 const handleGenerateStream = async () => {
  if (!world || !plot) return
  setError('')
  setGenerating(true)
  setStreaming(true)
  setStreamContent('')
  setStreamTitle('')

  const controller = new AbortController()
  aborterRef.current = controller

  try {
   await fetchChapterStream(
    world,
    characters,
    plot,
    prevSummary.trim(),
    chapterNum,
    {
     onChunk: (text: string) => {
      setStreamContent((prev) => {
       const next = prev + text
       streamContentRef.current = next
       return next
      })
     },
     onDone: (title: string, wordCount: number) => {
      setStreaming(false)
      setGenerating(false)
      const content = streamContentRef.current
      setChapter({
       plot_id: plot.id,
       chapter_number: chapterNum,
       title,
       content,
       word_count: wordCount,
       status: 'drafting',
      } as Chapter)
     },
     onError: (message: string) => {
      setStreaming(false)
      setGenerating(false)
      setError(message)
     },
    },
    style ?? undefined,
    timeline,
    generationConfig.target_total_chapters,
   )
  } catch (e: unknown) {
   if ((e as Error).name === 'AbortError') return
   setStreaming(false)
   setGenerating(false)
   setError(e instanceof Error ? e.message : '流式生成失败')
  }
 }

 const handleChange = (key: keyof Chapter, value: Chapter[keyof Chapter]) => {
  updateChapter(key, value)
 }

 /* ── 确认并保存本章 → 记忆提取 ── */
 const handleSaveAndExtractMemory = useCallback(async () => {
  if (!chapter || !world || !chapter.content) return
  setSavingMemory(true)
  setError('')

  try {
   // 先将本章加入已生成章节列表
   addChapter(chapter)

   const entry = await generateTimelineUpdate(
    chapter.content,
    chapter.chapter_number,
    world,
    characters,
   )
   addTimelineEntry(entry)
   setPrevSummary(entry.summary)

   // ── 自动触发卷级摘要（每 10 章） ──
   const store = useGenerationStore.getState()
   const tl = store.timeline
   const chNum = chapter.chapter_number

   if (chNum > 0 && chNum % 10 === 0) {
    const volNum = Math.ceil(chNum / 10)
    const startCh = (volNum - 1) * 10 + 1
    const endCh = chNum
    const chapterSummaries = tl
     .filter((t) => t.chapter_number >= startCh && t.chapter_number <= endCh)
     .map((t) => ({
      chapter_number: t.chapter_number,
      summary: t.summary,
      state_changes: t.state_changes,
     }))

    if (chapterSummaries.length >= 5) {
     try {
      const volResult = await generateVolumeSummary(
       volNum, startCh, endCh, chapterSummaries, world,
      )
      addVolumeSummary(volResult)

      // ── 有 2+ 卷时自动更新全书摘要 ──
      const updatedVolumes = [...store.volumeSummaries, volResult]
      if (updatedVolumes.length >= 2) {
       const novelResult = await generateNovelSummary(
        world.novel_title || world.name,
        store.style?.genre || '通用',
        chNum,
        updatedVolumes,
        store.world_description,
       )
       setNovelSummary(novelResult)
      }
     } catch {
      // 摘要生成失败不阻塞主流程
     }
    }
   }

   // ── 弧线续写引擎：每 10 章检查弧线状态 ──
   if (chNum % 10 === 0 && store.arcs.length > 0 && plot) {
    const arcIdx = store.currentArcIndex
    const activeArc = store.arcs[arcIdx]
    if (activeArc && activeArc.status === 'active') {
     const arcChapter = chNum - activeArc.start_chapter + 1
     const arcProgress = arcChapter / activeArc.planned_chapters

     // 弧线进度 >= 80%：自动生成下一个弧线规划
     if (arcProgress >= 0.8) {
      try {
       const nextOrder = store.arcs.length + 1
       const nextStart = activeArc.start_chapter + activeArc.planned_chapters
       const newArcData = await generateArcContinuation(
        world, characters, plot,
        store.timeline,
        store.volumeSummaries,
        store.novelSummary,
        store.arcs.map((a) => ({
         order: a.order, title: a.title,
         summary: a.summary, status: a.status,
        })),
        nextOrder,
        nextStart,
       )
       const newArc: StoryArc = {
        ...newArcData,
        id: crypto.randomUUID(),
        status: 'planned',
       }
       addArc(newArc)
      } catch {
       // 弧线规划失败不阻塞主流程
      }
     }

     // 弧线完成：生成弧线摘要
     if (chNum >= activeArc.start_chapter + activeArc.planned_chapters - 1) {
      try {
       const arcTl = store.timeline.filter(
        (t) => t.chapter_number >= activeArc.start_chapter
         && t.chapter_number <= activeArc.start_chapter + activeArc.planned_chapters - 1,
       )
       const arcSummaryResult = await generateArcSummary(
        { id: activeArc.id, title: activeArc.title,
          start_chapter: activeArc.start_chapter,
          end_chapter: activeArc.start_chapter + activeArc.planned_chapters - 1 },
        arcTl.map((t) => ({
         chapter_number: t.chapter_number,
         summary: t.summary,
         state_changes: t.state_changes,
        })),
       )
       addArcSummary(arcSummaryResult)
       // 标记当前弧线为 completed，激活下一个
       updateArc(arcIdx, { ...activeArc, status: 'completed',
         end_chapter: activeArc.start_chapter + activeArc.planned_chapters - 1 })
       if (arcIdx + 1 < store.arcs.length) {
        const nextArc = store.arcs[arcIdx + 1]
        updateArc(arcIdx + 1, { ...nextArc, status: 'active' })
        setCurrentArcIndex(arcIdx + 1)
       }
      } catch {
       // 弧线摘要失败不阻塞主流程
      }
     }
    }
   }
  } catch (e: unknown) {
   setError(e instanceof Error ? e.message : '记忆提取失败')
  } finally {
   setSavingMemory(false)
  }
 }, [chapter, world, characters, plot, timeline, addTimelineEntry, addChapter, addVolumeSummary, setNovelSummary, arcs, currentArcIndex, arcSummaries, addArc, updateArc, setCurrentArcIndex, addArcSummary])

 /* ── 生成下一章 ────────────── */
 const handleNextChapter = () => {
  setChapter(null)
  setChapterOutline(null)
  setChapterNum((n) => n + 1)
  setPrevSummary((prev) => {
   if (!prev && timeline.length > 0) {
    return timeline[timeline.length - 1].summary
   }
   return prev
  })
  setStreamContent('')
  setStreamTitle('')
  setShowSuccessBadge(false)
 }

 const displayContent = streaming ? streamContent : (chapter?.content ?? '')
 const displayTitle = streaming ? streamTitle : (chapter?.title ?? `第 ${chapterNum} 章`)

 /* ── 计算进度提示（智能完结 + 弧线感知） ── */
 const progressTip = (() => {
  // 弧线感知模式优先
  const activeArc = arcs.length > 0 && currentArcIndex < arcs.length ? arcs[currentArcIndex] : null
  if (activeArc && activeArc.status === 'active') {
   const arcChapter = chapterNum - activeArc.start_chapter + 1
   const arcPct = arcChapter / activeArc.planned_chapters
   if (arcPct >= 0.9) return { text: `🚨 弧线「${activeArc.title}」终章`, color: 'text-red-500 bg-red-50 dark:bg-[#FF3B30]/[0.08] border-red-200 dark:border-[#FF3B30]/[0.2]' }
   if (arcPct >= 0.7) return { text: `🔥 弧线「${activeArc.title}」高潮`, color: 'text-amber-500 bg-amber-50 dark:bg-[#FF9500]/[0.08] border-amber-200 dark:border-[#FF9500]/[0.2]' }
   return { text: `📐 弧线「${activeArc.title}」第 ${arcChapter}/${activeArc.planned_chapters} 章 (${Math.round(arcPct * 100)}%)`, color: 'text-purple-500 bg-purple-50 dark:bg-purple-500/[0.08] border-purple-200 dark:border-purple-500/[0.2]' }
  }
  // 全书完结模式
  const total = generationConfig.target_total_chapters
  if (!total || total <= 0) return null
  const pct = chapterNum / total
  if (pct >= 0.9) return { text: '🚨 完结冲刺：最终章', color: 'text-red-500 bg-red-50 dark:bg-[#FF3B30]/[0.08] border-red-200 dark:border-[#FF3B30]/[0.2]' }
  if (pct >= 0.7) return { text: '🔥 高潮阶段：收拢支线', color: 'text-amber-500 bg-amber-50 dark:bg-[#FF9500]/[0.08] border-amber-200 dark:border-[#FF9500]/[0.2]' }
  return { text: `📖 铺垫阶段：第 ${chapterNum}/${total} 章 (${Math.round(pct * 100)}%)`, color: 'text-indigo-500 bg-indigo-50 dark:bg-[#0A84FF]/[0.08] border-indigo-200 dark:border-[#0A84FF]/[0.2]' }
 })()

 return (
  <>
   {/* ── 只读 Toast 容器（fixed 定位，居于视口顶层） ── */}
   <ToastContainer />

   {/* ── 只读 Alert ──────────────────────────────── */}
   <ReadOnlyBanner />

   {/* ── 书名横幅 ──────────────────────────────── */}
   <NovelTitleBanner />

   <div
    className="flex flex-col md:flex-row md:gap-4 h-full"
    onClickCapture={(e) => readOnlyCaptureHandler(readOnly, e)}
   >
    {/* ── 移动端 Tab 栏 ── */}
    <div className="md:hidden flex gap-1 mb-3 bg-gray-100 dark:bg-white/[0.06] rounded-xl p-1">
     {([
      { key: 'editor', label: '✏️ 编辑' },
      { key: 'timeline', label: '🧠 时间线' },
      { key: 'review', label: '📚 章节回顾' },
     ] as const).map((tab) => (
      <button
       key={tab.key}
       onClick={() => setMobileTab(tab.key)}
       className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${
        mobileTab === tab.key
         ? 'bg-white dark:bg-[#2C2C2E] text-gray-800 dark:text-white shadow-sm'
         : 'text-gray-500 dark:text-[#98989D] hover:text-gray-700 dark:text-white/80'
       }`}
      >
       {tab.label}
      </button>
     ))}
    </div>

    {/* ── 左侧主编辑区 ── */}
    <div className={`flex-1 min-w-0 overflow-y-auto max-h-[80vh] pr-0 md:pr-2 ${mobileTab !== 'editor' ? 'hidden md:block' : ''}`}>

    <div className="flex items-center justify-between mb-4">
     <h2 className="text-xl font-bold text-[#1D1D1F] dark:text-white">📖 章节生成</h2>
     {/* ── 🔒 童锁切换按钮 ── */}
     <button
      type="button"
      onClick={() => setChildLock((v) => !v)}
      disabled={readOnly}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors shrink-0 ${
       childLock
        ? 'bg-rose-50 dark:bg-[#FF3B30]/[0.08] border-rose-200 dark:border-[#FF3B30]/[0.2] text-rose-600 dark:text-[#FF3B30] hover:bg-rose-100'
        : 'bg-gray-50 dark:bg-white/[0.04] border-gray-200 dark:border-white/[0.08] text-gray-500 dark:text-[#98989D] hover:bg-gray-100 dark:hover:bg-white/[0.06] '
      } ${readOnly ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
      title={
       readOnly
        ? '历史查看模式下无法操作童锁'
        : childLock
         ? '解锁后可修改和生成'
         : '上锁后只能查看，不能修改和生成'
      }
     >
      {childLock ? '🔒 已锁' : '🔓 童锁'}
     </button>
    </div>

    {world && (
     <p className="text-sm text-gray-500 dark:text-[#98989D] mb-1">
      世界：<span className="font-medium text-gray-700 dark:text-white/80">{world.name}</span>
     </p>
    )}
    {plot && (
     <p className="text-sm text-gray-500 dark:text-[#98989D] mb-4">
      核心冲突：<span className="font-medium text-gray-700 dark:text-white/80">{plot.core_conflict?.slice(0, 60)}</span>
     </p>
    )}

    {/* ── 🎬 导演加戏成功徽章 ── */}
    {showSuccessBadge && (
     <div className="mb-3 px-4 py-3 bg-emerald-50 dark:bg-[#34C759]/[0.08] border border-emerald-300 rounded-lg text-sm text-emerald-800 font-medium animate-fadeIn shadow-sm transition-opacity duration-500">
      ✅ 导演加戏已成功融入本章剧情！
     </div>
    )}

    {/* ────────────────────────────────
      生成配置面板（折叠）
    ──────────────────────────────── */}
    <details className="mb-4 border border-gray-200 dark:border-white/[0.08] rounded-lg bg-gray-50 dark:bg-white/[0.04] ">
     <summary className="px-4 py-2.5 text-sm font-medium text-gray-600 dark:text-white/70 cursor-pointer hover:bg-gray-100 dark:bg-white/[0.06] rounded-lg transition-colors select-none">
      ⚙️ 生成配置（完结章数 / 单章字数）
     </summary>
     <div className="p-4 space-y-3 border-t border-gray-200 dark:border-white/[0.08]">
      <div className="flex items-center gap-4">
       <label className="text-sm font-medium text-gray-600 dark:text-white/70 w-32 shrink-0">
        预期完结章数
       </label>
       <input
        type="number"
        className="w-40 border border-gray-300 dark:border-white/[0.1] rounded-lg p-2 text-sm focus:ring-2 focus:ring-indigo-400 focus:outline-none"
        min={1}
        placeholder="留空=自动"
        value={generationConfig.target_total_chapters ?? ''}
        onChange={(e) => {
         const val = e.target.value
         setGenerationConfig({
          target_total_chapters: val ? Math.max(1, Number(val)) : null,
         })
        }}
        disabled={locked}
       />
       <span className="text-xs text-gray-400 dark:text-[#98989D]/70">留空则不触发完结控场</span>
      </div>
      <div className="flex items-center gap-4">
       <label className="text-sm font-medium text-gray-600 dark:text-white/70 w-32 shrink-0">
        单章目标字数
       </label>
       <input
        type="number"
        className="w-40 border border-gray-300 dark:border-white/[0.1] rounded-lg p-2 text-sm focus:ring-2 focus:ring-indigo-400 focus:outline-none"
        min={500}
        max={50000}
        value={generationConfig.words_per_chapter}
        onChange={(e) => {
         setGenerationConfig({ words_per_chapter: Math.max(500, Number(e.target.value)) })
        }}
        disabled={locked}
       />
       <span className="text-xs text-gray-400 dark:text-[#98989D]/70">默认 3000</span>
      </div>
     </div>
    </details>

    {/* ── 弧线管理面板（超长篇） ── */}
    {arcs.length > 0 && (
     <details className="mb-4 border border-purple-200 dark:border-purple-500/20 rounded-lg bg-purple-50/50 dark:bg-purple-500/[0.04]">
      <summary className="px-4 py-2.5 text-sm font-medium text-purple-700 dark:text-purple-300 cursor-pointer hover:bg-purple-100 dark:hover:bg-purple-500/[0.08] rounded-lg transition-colors select-none">
       📐 弧线管理（{arcs.length} 条弧线 · 当前第 {currentArcIndex + 1} 条）
      </summary>
      <div className="p-4 space-y-2 border-t border-purple-200 dark:border-purple-500/20">
       {arcs.map((arc, idx) => {
        const isActive = idx === currentArcIndex && arc.status === 'active'
        const statusIcon = arc.status === 'completed' ? '✅' : arc.status === 'active' ? '🔥' : '⏳'
        return (
         <div
          key={arc.id}
          className={`p-3 rounded-lg border text-xs ${
           isActive
            ? 'border-purple-300 dark:border-purple-500/40 bg-purple-100/50 dark:bg-purple-500/[0.1]'
            : 'border-gray-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02]'
          }`}
         >
          <div className="flex items-center justify-between mb-1">
           <span className="font-medium text-gray-800 dark:text-white/90">
            {statusIcon} 弧线 {arc.order}：{arc.title}
           </span>
           <span className="text-gray-500 dark:text-white/50">
            第{arc.start_chapter}-{arc.start_chapter + arc.planned_chapters - 1}章
           </span>
          </div>
          {arc.core_conflict && (
           <p className="text-gray-600 dark:text-white/60 mt-1 line-clamp-2">
            冲突：{arc.core_conflict}
           </p>
          )}
          {isActive && (
           <div className="mt-2 w-full bg-gray-200 dark:bg-white/[0.1] rounded-full h-1.5">
            <div
             className="bg-purple-500 h-1.5 rounded-full transition-all"
             style={{
              width: `${Math.min(100, Math.round(((chapterNum - arc.start_chapter + 1) / arc.planned_chapters) * 100))}%`,
             }}
            />
           </div>
          )}
         </div>
        )
       })}
       {/* 手动触发弧线续写 */}
       {arcs.length > 0 && arcs[arcs.length - 1].status !== 'planned' && (
        <button
         className="mt-2 w-full px-3 py-2 text-xs font-medium text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-500/30 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-500/[0.1] transition-colors disabled:opacity-50"
         disabled={isGenerating}
         onClick={async () => {
          if (!world || !characters || !plot) return
          const lastArc = arcs[arcs.length - 1]
          try {
           const nextOrder = arcs.length + 1
           const nextStart = lastArc.start_chapter + lastArc.planned_chapters
           const newArcData = await generateArcContinuation(
            world, characters, plot,
            timeline,
            useGenerationStore.getState().volumeSummaries,
            useGenerationStore.getState().novelSummary,
            arcs.map((a) => ({ order: a.order, title: a.title, summary: a.summary, status: a.status })),
            nextOrder,
            nextStart,
           )
           const newArc: StoryArc = { ...newArcData, id: crypto.randomUUID(), status: 'planned' }
           addArc(newArc)
          } catch (e) {
           setError(e instanceof Error ? e.message : '弧线规划失败')
          }
         }}
        >
         ➕ 规划下一个弧线
        </button>
       )}
      </div>
     </details>
    )}

    {/* ── 智能完结进度提示 ── */}
    {progressTip && (
     <div className={`mb-3 px-3 py-2 rounded-lg border text-xs ${progressTip.color}`}>
      {progressTip.text}
     </div>
    )}

    {/* ── 记忆状态提示 ── */}
    {chapterSaved && (
     <div className="mb-3 px-3 py-2 bg-emerald-50 dark:bg-[#34C759]/[0.08] border border-emerald-200 dark:border-[#34C759]/[0.2] rounded-lg text-xs text-emerald-700 dark:text-[#34C759] animate-fadeIn">
      ✅ 本章记忆已保存到全局时间线，下一章节将自动继承前情提要
     </div>
    )}
    {timeline.length > 0 && !chapterSaved && (
     <div className="mb-3 px-3 py-2 bg-indigo-50 dark:bg-[#0A84FF]/[0.08] border border-indigo-100 dark:border-[#0A84FF]/[0.15] rounded-lg text-xs text-indigo-600 dark:text-[#64D2FF]/80">
      🧠 当前已累积 {timeline.length} 条剧情记忆，生成新章节时会自动注入前情提要
     </div>
    )}

    {/* ── 表单：章节序号 & 前文概要 ── */}
    <div className="space-y-3 mb-6">
     <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-white/80 mb-1">
       章节序号
      </label>
      <input
       type="number"
       className="w-24 border border-gray-300 dark:border-white/[0.1] rounded-lg p-2.5 bg-black/[0.02] dark:bg-[#1C1C1E] text-[#1D1D1F] dark:text-white focus:ring-2 focus:ring-indigo-400 focus:outline-none"
       min={1}
       value={chapterNum}
       onChange={(e) => setChapterNum(Math.max(1, Number(e.target.value)))}
       disabled={streaming || generatingOutline || locked}
      />
     </div>
     <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-white/80 mb-1">
       前文概要（可选，用于防止断层）
      </label>
      <textarea
       className="w-full border border-gray-300 dark:border-white/[0.1] rounded-lg p-3 bg-black/[0.02] dark:bg-[#1C1C1E] text-[#1D1D1F] dark:text-white placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:ring-2 focus:ring-indigo-400 focus:outline-none resize-none"
       rows={2}
       placeholder="上一章发生了什么..."
       value={prevSummary}
       onChange={(e) => setPrevSummary(e.target.value)}
       disabled={streaming || generatingOutline || locked}
      />
     </div>
    </div>

    {/* ═══════════════════════════════════════
      路线 B 第一步：细纲区域
      ═══════════════════════════════════════ */}
    <div className="mb-6 border border-indigo-200 dark:border-[#0A84FF]/[0.2] rounded-lg bg-indigo-50 dark:bg-[#0A84FF]/[0.08]">
     <div className="flex items-center justify-between px-4 py-3 border-b border-indigo-200 dark:border-[#0A84FF]/[0.2]">
      <h3 className="text-sm font-semibold text-indigo-700 dark:text-[#64D2FF]">📋 第一步：章内细纲</h3>
      <button
       className="bg-indigo-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
       disabled={isGenerating || locked}
       onClick={handleGenerateOutline}
      >
       {generatingOutline ? <Loading mini text="执笔泼墨中，AI 正在撰写正文爆款章节…" /> : '✨ 生成本章细纲'}
      </button>
     </div>

     {chapterOutline && (
      <div className="p-4">
       <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-indigo-600 dark:text-[#64D2FF]/80 font-medium">
         章节标题：{chapterOutline.title}
        </span>
        <button
         className="text-xs text-indigo-500 hover:text-indigo-700 dark:text-[#64D2FF] underline"
         onClick={() => setOutlineCollapsed(!outlineCollapsed)}
        >
         {outlineCollapsed ? '展开编辑' : '折叠'}
        </button>
       </div>

       {!outlineCollapsed && (
        <div className="space-y-2">
         {chapterOutline.items.map((item, idx) => (
          <div key={idx} className="flex gap-2 items-start bg-white dark:bg-[#2C2C2E] rounded-lg p-3 border border-indigo-100 dark:border-[#0A84FF]/[0.15] shadow-sm">
           <span className="text-xs font-bold text-indigo-400 mt-1.5 shrink-0 w-6">
            #{item.order}
           </span>
           <div className="flex-1 space-y-1">
            <input
             className="w-full border border-gray-200 dark:border-white/[0.08] rounded px-2 py-1 text-sm focus:ring-2 focus:ring-indigo-300 focus:outline-none"
             value={item.title}
             onChange={(e) => updateChapterOutlineItem(idx, { title: e.target.value })}
             placeholder="小节标题"
             disabled={locked}
            />
            <textarea
             className="w-full border border-gray-200 dark:border-white/[0.08] rounded px-2 py-1 text-xs focus:ring-2 focus:ring-indigo-300 focus:outline-none resize-none"
             rows={2}
             value={item.description}
             onChange={(e) => updateChapterOutlineItem(idx, { description: e.target.value })}
             placeholder="展开描述"
             disabled={locked}
            />
           </div>
           <button
            className="text-red-400 hover:text-red-600 text-lg leading-none mt-1 disabled:opacity-30"
            onClick={() => removeChapterOutlineItem(idx)}
            title="删除此小节"
            disabled={locked}
           >
            ×
           </button>
          </div>
         ))}

         {/* 添加/删除按钮行 */}
         <div className="flex gap-2">
          <button
           className="text-xs text-indigo-500 hover:text-indigo-700 dark:text-[#64D2FF] border border-dashed border-indigo-300 rounded-lg px-3 py-1.5 hover:bg-indigo-50 dark:bg-[#0A84FF]/[0.08] transition-colors disabled:opacity-30"
           onClick={() => addChapterOutlineItem()}
           disabled={locked}
          >
           + 添加情节小节
          </button>
         </div>

         {/* ── 🎬 导演临时加戏输入区 ── */}
         <div className="mt-3">
          <label className="block text-xs font-medium text-amber-700 mb-1">
           🎬 导演临时加戏 / 强塞配角（可选）
          </label>
          <textarea
           className="w-full border border-amber-200 dark:border-[#FF9500]/[0.2] rounded-lg p-2.5 text-xs focus:ring-2 focus:ring-amber-400 focus:outline-none resize-none bg-amber-50 dark:bg-[#FF9500]/[0.08]/40"
           rows={2}
           placeholder="例如：让男二号在这一章意外发现一件神秘法器，和女主产生误会..."
           value={temp_injection ?? ''}
           onChange={(e) => setTempInjection(e.target.value || null)}
           disabled={isGenerating || locked}
          />
         </div>

         {/* 确认细纲 → 扩写 */}
         <div className="mt-4 pt-3 border-t border-indigo-200 dark:border-[#0A84FF]/[0.2]">
          <button
           className="bg-emerald-600 text-white px-6 py-2.5 rounded-lg font-medium hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors w-full text-center"
           disabled={isGenerating || chapterOutline.items.length < 2 || locked}
           onClick={handleConfirmOutlineAndGenerate}
          >
           {streaming
            ? <Loading mini text={`正在扩写（目标 ${generationConfig.words_per_chapter} 字）…`} />
            : `🚀 确认细纲并生成正文（${generationConfig.words_per_chapter} 字目标）`}
          </button>
          {chapterOutline.items.length < 2 && (
           <p className="text-xs text-red-400 mt-1">至少需要 2 个小节才能扩写</p>
          )}
         </div>
        </div>
       )}
      </div>
     )}
    </div>

    {/* ═══════════════════════════════════════
      原有：流式生成（兼容模式）
      ═══════════════════════════════════════ */}
    <details className="mb-6 border border-gray-200 dark:border-white/[0.08] rounded-lg">
     <summary className="px-4 py-2.5 text-sm font-medium text-gray-600 dark:text-white/70 cursor-pointer hover:bg-gray-50 dark:bg-white/[0.04] rounded-lg transition-colors select-none">
      ⚡ 备用：直接流式生成（跳过细纲）
     </summary>
     <div className="p-4 border-t border-gray-200 dark:border-white/[0.08]">
      <button
       className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
       disabled={isGenerating || locked}
       onClick={handleGenerateStream}
      >
       {streaming ? <Loading mini text="执笔泼墨中，AI 正在撰写正文爆款章节…" /> : '🚀 流式生成章节'}
      </button>
     </div>
    </details>

    {error && <p className="text-red-500 text-sm mt-2">{error}</p>}

    {/* ── 正文输出 / 编辑区域 ── */}
    {(streaming || chapter) && (
     <div className="mt-6 border border-gray-200 dark:border-white/[0.08] rounded-lg p-4 bg-gray-50 dark:bg-white/[0.04] space-y-3">
      <div>
       <label className="block text-xs font-medium text-gray-500 dark:text-[#98989D] mb-0.5">章节标题</label>
       <input
        className="w-full border border-gray-300 dark:border-white/[0.1] rounded px-2 py-1 text-sm bg-black/[0.02] dark:bg-[#1C1C1E] text-[#1D1D1F] dark:text-white placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:ring-2 focus:ring-indigo-400 focus:outline-none"
        value={displayTitle}
        onChange={(v) => {
         setStreamTitle(v.target.value)
         handleChange('title', v.target.value)
        }}
        readOnly={streaming || locked}
       />
      </div>

      <div>
       <label className="block text-xs font-medium text-gray-500 dark:text-[#98989D] mb-0.5">
        正文内容
        {streaming && (
         <span className="text-indigo-500 font-normal ml-2">⏳ 打字机效果加载中...</span>
        )}
       </label>
       <textarea
        ref={textareaRef}
        className="w-full border border-gray-300 dark:border-white/[0.1] rounded px-2 py-1 text-sm bg-black/[0.02] dark:bg-[#1C1C1E] text-[#1D1D1F] dark:text-white placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:ring-2 focus:ring-indigo-400 focus:outline-none font-mono leading-relaxed"
        rows={16}
        value={displayContent}
        onChange={(v) => handleChange('content', v.target.value)}
        readOnly={streaming || locked}
       />
      </div>

      <div className="flex items-center justify-between">
       <p className="text-xs text-gray-400 dark:text-[#98989D]/70">
        字数：{displayContent.length}
        {streaming && '（流式传输中，实时累加）'}
        {!streaming && chapter && generationConfig.words_per_chapter > 0 && (
         <span className={displayContent.length < generationConfig.words_per_chapter * 0.7 ? ' text-red-400' : ' text-green-500'}>
          {' '}/ 目标 {generationConfig.words_per_chapter}
         </span>
        )}
       </p>
      </div>
     </div>
    )}

    {/* ── 底部按钮组 ── */}
    <div className="flex items-center justify-between mt-6">
     <div className="flex flex-wrap gap-3">
      <button
       className="border border-gray-300 dark:border-white/[0.1] text-gray-600 dark:text-white/70 px-5 py-2.5 rounded-lg font-medium hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors"
       onClick={onBack}
      >
       ← 返回
      </button>

      {/* 确认并保存本章 */}
      {!streaming && chapter && chapter.content && (
       <button
        className="bg-emerald-600 text-white px-5 py-2.5 rounded-lg font-medium hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        disabled={savingMemory || chapterSaved || locked}
        onClick={handleSaveAndExtractMemory}
       >
        {savingMemory
         ? <Loading mini text="AI 正在提取记忆…" />
         : chapterSaved
          ? '✅ 已保存'
          : '💾 确认并保存本章'}
       </button>
      )}

      {/* 生成下一章 */}
      {chapterSaved && (
       <button
        className="bg-amber-500 text-white px-5 py-2.5 rounded-lg font-medium hover:bg-amber-600 transition-colors animate-fadeIn"
        disabled={locked}
        onClick={handleNextChapter}
       >
        📝 生成下一章（第 {chapterNum + 1} 章）
       </button>
      )}
     </div>

     {/* 🧹 清空本页输入：清空当前页输入内容，不触碰已生成章节 */}
     {!locked && (
      <button
       type="button"
       onClick={() => {
        useGenerationStore.getState().clearCurrentStepData(4)
        setPrevSummary('')
        setError('')
       }}
       className="flex items-center gap-1.5 px-4 py-2 text-sm text-gray-400 dark:text-[#98989D]/70 border border-gray-200 dark:border-white/[0.08] rounded-md hover:text-red-500 hover:border-red-200 dark:border-[#FF3B30]/[0.2] hover:bg-red-50 dark:hover:bg-[#FF3B30]/[0.08] transition-colors shrink-0"
       title="清空当前页面的输入内容"
      >
       🧹 清空本页输入
      </button>
     )}

     {/* 🏁 正式完结：清除 localStorage 存档，回到首页 */}
     <button
      type="button"
      onClick={() => {
       useGenerationStore.getState().finalizeNovel()
      }}
      className="flex items-center gap-1.5 px-4 py-2 text-sm text-gray-400 dark:text-[#98989D]/70 border border-gray-200 dark:border-white/[0.08] rounded-md hover:text-red-500 hover:border-red-200 dark:hover:border-[#FF3B30]/[0.2] hover:bg-red-50 dark:hover:bg-[#FF3B30]/[0.08] transition-colors shrink-0"
      title="正式完结，清除所有进度"
     >
      🏁 正式完结
     </button>
    </div>
   </div>

   {/* ── 移动端：Tab 内容区 ── */}
   <div className={`md:hidden ${mobileTab === 'timeline' ? '' : 'hidden'}`}>
    <div className="bg-white dark:bg-[#2C2C2E] dark:bg-[#2C2C2E]/60 backdrop-blur-sm rounded-2xl border border-white/50 shadow-lg p-4 max-h-[70vh] overflow-y-auto">
     <TimelinePanel locked={locked} mobileInline />
    </div>
   </div>
   <div className={`md:hidden ${mobileTab === 'review' ? '' : 'hidden'}`}>
    <div className="bg-white dark:bg-[#2C2C2E] dark:bg-[#2C2C2E]/60 backdrop-blur-sm rounded-2xl border border-white/50 shadow-lg p-4 max-h-[70vh] overflow-y-auto">
     <ChaptersReviewPanel mobileInline />
    </div>
   </div>

   {/* ── PC 端：右侧面板组 ── */}
   <div className="hidden md:flex shrink-0 h-full flex-col gap-4">
    <TimelinePanel locked={locked} />
    <ChaptersReviewPanel />
   </div>
  </div>
  </>
 )
}
