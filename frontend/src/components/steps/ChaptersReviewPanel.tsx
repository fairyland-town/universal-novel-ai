/* ──────────────────────────────────────────────
   ChaptersReviewPanel — 已生成章节回顾面板
   可水平滑动浏览每一章的标题与正文
   ────────────────────────────────────────────── */

import { useState } from 'react'
import { useGenerationStore } from '../../stores/generationStore'

export default function ChaptersReviewPanel() {
  const chapters = useGenerationStore((s) => s.chapters)
  const [collapsed, setCollapsed] = useState(false)

  return (
    <div
      className={`
        relative transition-all duration-300 ease-in-out
        ${collapsed ? 'w-14' : 'w-80'}
      `}
    >
      {/* 折叠/展开触发器 */}
      <button
        onClick={() => setCollapsed((v) => !v)}
        className="
          absolute -left-3 top-6 z-10
          w-6 h-6 rounded-full
          bg-white/80 backdrop-blur border border-gray-200
          flex items-center justify-center
          text-xs text-gray-500 hover:text-gray-800
          shadow-sm hover:shadow-md
          transition-all
        "
        title={collapsed ? '展开章节回顾' : '折叠章节回顾'}
      >
        {collapsed ? '▶' : '◀'}
      </button>

      {/* 面板主体 */}
      <div
        className={`
          h-full overflow-y-auto rounded-2xl
          bg-white/40 backdrop-blur-xl
          border border-white/50 shadow-lg
          transition-all duration-300
          ${collapsed ? 'opacity-0 pointer-events-none p-0' : 'opacity-100 p-4'}
        `}
      >
        {!collapsed && (
          <>
            {/* 标题 */}
            <div className="flex items-center gap-2 mb-4">
              <span className="text-lg">📚</span>
              <div>
                <h3 className="font-semibold text-sm text-gray-800">已生成章节</h3>
                <p className="text-[10px] text-gray-400 leading-tight">共 {chapters.length} 章</p>
              </div>
            </div>

            {chapters.length === 0 ? (
              <div className="text-center py-10 text-gray-400 text-xs">
                <p className="text-2xl mb-2">📭</p>
                <p>暂无已保存章节</p>
                <p className="mt-1">生成并保存后，</p>
                <p>可在此随时回顾</p>
              </div>
            ) : (
              /* ── 章节卡片流（水平滑动） ── */
              <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
                {chapters.map((ch) => (
                  <ChapterCard key={`${ch.chapter_number}-${ch.id ?? ch.title}`} chapter={ch} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/* ── 单张章节卡片（可展开查看正文） ──────── */

function ChapterCard({ chapter }: { chapter: import('../../types').Chapter }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="bg-white/60 backdrop-blur-sm rounded-xl shadow-sm border border-white/70 hover:shadow-md transition-all shrink-0 w-64 snap-start">
      {/* 点击展开/折叠 */}
      <button
        className="w-full text-left p-3 focus:outline-none"
        onClick={() => setExpanded(!expanded)}
      >
        {/* 章序号 + 标题 */}
        <div className="flex items-start justify-between gap-2">
          <span className="text-[10px] font-bold text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded-full shrink-0 mt-0.5">
            第 {chapter.chapter_number} 章
          </span>
          <span className="text-[9px] text-gray-300 shrink-0">
            {chapter.word_count ?? chapter.content.length} 字
          </span>
        </div>
        <p className="text-xs font-semibold text-gray-700 mt-1 leading-relaxed line-clamp-1">
          {chapter.title || `第 ${chapter.chapter_number} 章`}
        </p>
        <p className="text-[10px] text-gray-400 mt-1">
          {expanded ? '▲ 收起' : '▼ 点击查看全文'}
        </p>
      </button>

      {/* 展开后的正文 */}
      {expanded && (
        <div className="px-3 pb-3">
          <div className="bg-white/80 rounded-lg p-3 border border-gray-100 max-h-80 overflow-y-auto">
            <p className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap">
              {chapter.content || <span className="text-gray-300 italic">暂无正文</span>}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
