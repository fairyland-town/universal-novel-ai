import { useState } from 'react'
import { generatePlot, generateStoryOutlineIdea, generateBookDescription } from '../../services/api'
import { useGenerationStore } from '../../stores/generationStore'
import { useReadOnlyToast } from '../useReadOnlyToast'
import ReadOnlyBanner from '../ReadOnlyBanner'
import Loading from '../common/Loading'
import type { PlotOutline, Act } from '../../types'
import NovelTitleBanner from '../NovelTitleBanner'


interface Props {
  onConfirm: () => void
  onBack: () => void
}

export default function PlotStep({ onConfirm, onBack }: Props) {
  const {
    world,
    characters,
    style,
    plot,
    isGenerating,
    plot_idea,
    book_description,
    setPlot,
    setPlotIdea,
    setBookDescription,
    setGenerating,
    updatePlot,
    plot_hint,
    setPlotHint,
    isNavigatedBack,
  } = useGenerationStore()

  /* ── 只读模式：顶栏穿梭回看 ──────────── */
  const readOnly = isNavigatedBack

  /* ── 只读 Toast 拦截 ───────────────────── */
  const { readOnlyCaptureHandler, ToastContainer } = useReadOnlyToast()


  const [error, setError] = useState('')
  const [ideaLoading, setIdeaLoading] = useState(false)
  const [descLoading, setDescLoading] = useState(false)

  /** 下一步解锁条件：一键推演内容 或 手动输入内容，满足其一即可 */
  const canUnlock = plot_idea.trim() !== '' || plot_hint.trim() !== ''



  /** 确认并合并数据到 Store */
  const handleConfirm = () => {
    const mergedIdea = [plot_idea, plot_hint].filter(Boolean).join('\n\n')
    if (plot) {
      // 已有结构化大纲 → 将推演/手动内容合并到 core_conflict
      // 如果 plot_idea 有内容（一键推演场景），直接替换避免重复追加
      // 如果只有 plot_hint（手动输入场景），追加到原有内容

      if (plot_idea.trim()) {
        updatePlot('core_conflict', mergedIdea)
      } else if (mergedIdea.trim()) {
        updatePlot('core_conflict', plot.core_conflict
          ? `${plot.core_conflict}\n\n${mergedIdea}`
          : mergedIdea,
        )
      }
    } else {
      // 没有结构化大纲 → 用推演/手动内容创建最小 plot 对象
      setPlot({
        id: `plot-${Date.now()}`,
        world_id: world?.id ?? '',
        main_characters: characters.map((c) => c.name),
        core_conflict: mergedIdea,
        acts: [],
        theme: null,
        narrative_perspective: null,
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
    }
    onConfirm()
  }

  const handleGenerate = async () => {
    if (!plot_hint.trim() || !world || characters.length === 0) return
    setError('')
    setGenerating(true)
    try {
      const result = await generatePlot(world, characters, plot_hint.trim(), style ?? undefined)

      setPlot(result)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '生成失败')
    } finally {
      setGenerating(false)
    }
  }

  /** 📖 AI 一键生成本书简介 */
  const handleGenerateDescription = async () => {
    if (!world || characters.length === 0) return
    setError('')
    setDescLoading(true)
    try {
      const result = await generateBookDescription(
        world,
        style,
        characters,
        plot,
      )
      setBookDescription(result.description)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '简介生成失败')
    } finally {
      setDescLoading(false)
    }
  }

  /** 🎲 一键推演剧情大纲 */

  const handleIdeaPush = async () => {
    if (!world || characters.length === 0) return
    setError('')
    setIdeaLoading(true)
    try {
      // 拼装世界观描述文本：世界名称 + 核心规则 + 历史背景 + 其他关键字段
      const descParts: string[] = []
      descParts.push(`世界名称：${world.name}`)
      if (world.power_system?.length) descParts.push(`力量体系：${world.power_system.join('、')}`)
      if (world.core_rules) descParts.push(`核心规则：${world.core_rules}`)
      if (world.historical_background) descParts.push(`历史背景：${world.historical_background}`)
      if (world.geography?.length) descParts.push(`地理环境：${world.geography.join('、')}`)
      if (world.world_tone) descParts.push(`世界基调：${world.world_tone}`)
      if (world.cultural_features?.length) descParts.push(`文化特征：${world.cultural_features.join('、')}`)
      if (world.technological_level) descParts.push(`科技水平：${world.technological_level}`)
      const worldDescription = descParts.join('\n')

      const result = await generateStoryOutlineIdea(worldDescription, characters)
      setPlotIdea(result.idea)

      // 同时构建 plot 对象，使推演结果立即展示在下方结果区域
      // 并作为下一步「章节生成」的核心上下文
      setPlot({
        id: `plot-${Date.now()}`,
        world_id: world.id,
        main_characters: characters.map((c) => c.name),
        core_conflict: result.idea,
        acts: [],
        theme: null,
        narrative_perspective: null,
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '推演失败')
    } finally {
      setIdeaLoading(false)
    }
  }

  const handleChange = (key: keyof PlotOutline, value: PlotOutline[keyof PlotOutline]) => {
    updatePlot(key, value)
  }

  const handleActChange = (actIndex: number, key: keyof Act, value: Act[keyof Act]) => {
    if (!plot) return
    const acts = [...plot.acts]
    acts[actIndex] = { ...acts[actIndex], [key]: value }
    updatePlot('acts', acts)
  }

  return (
    <div
      onClickCapture={(e) => readOnlyCaptureHandler(readOnly, e)}
    >
      {/* ── 只读 Alert ──────────────────────────────── */}
      <ReadOnlyBanner />

      {/* ── 只读 Toast 容器 ─────────────────────────── */}
      <ToastContainer />

      <NovelTitleBanner />
      <h2 className="text-xl font-bold mb-4">📜 剧情大纲</h2>

      {world && (
        <p className="text-sm text-gray-500 mb-1">
          世界：<span className="font-medium text-gray-700">{world.name}</span>
        </p>
      )}
      <p className="text-sm text-gray-500 mb-4">
        角色数：<span className="font-medium text-gray-700">{characters.length}</span>
      </p>

      {/* ── 🎲 一键推演区域 ─────────────────────────────── */}
      <div className="mb-6 p-4 border border-dashed border-indigo-200 rounded-lg bg-indigo-50/50">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <label className="block text-sm font-medium text-indigo-700 mb-1.5">
              🎲 一键智能推演大纲
            </label>
            <p className="text-xs text-indigo-600 leading-relaxed">
              ✨ 智能推演大师：AI 将深度融合世界观与角色，推演全书剧情架构、节奏曲线及黄金前三章精华细纲。
            </p>
          </div>
          <button
            className="shrink-0 flex items-center gap-1.5 bg-indigo-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            disabled={ideaLoading || isGenerating || characters.length === 0 || readOnly}
            onClick={handleIdeaPush}
          >
            {ideaLoading ? (
              <Loading mini text="天道推演中，AI 正在架构黄金三章剧情大纲…" />
            ) : (
              <>
                <span className="text-lg">🎲</span>
                一键推演
              </>
            )}
          </button>
        </div>

        {/* AI 推演结果 — 可编辑 */}
        <textarea
          className="w-full border border-indigo-200 rounded-lg p-3 mt-3 focus:ring-2 focus:ring-indigo-400 focus:outline-none text-sm bg-white min-h-[120px]"
          rows={5}
          placeholder={ideaLoading ? '' : '🎯 点击上方「一键推演」，AI 将根据世界观与角色卡自动生成全书剧情架构、节奏曲线及黄金前三章精华细纲。\n\n生成后您可在此直接编辑微调...'}
          value={plot_idea}
          onChange={(e) => setPlotIdea(e.target.value)}
          disabled={ideaLoading}
          readOnly={readOnly}
        />
      </div>

      {/* ── 原有手动输入分区 ─────────────────────── */}
      <div className="border-t border-gray-200 pt-4 mb-6">
        <p className="text-xs text-gray-500 mb-2">
          ✍️ 手动补充剧情诉求
        </p>
        <div className="space-y-3">
          <textarea
            className="w-full border border-gray-300 rounded-lg p-3 focus:ring-2 focus:ring-indigo-400 focus:outline-none"
            rows={3}
            placeholder="例如：我想在前三章加入一个特殊的退婚情节，或者设定主角其实是反派的私生子...（若已使用一键推演，此处可作为额外补充）"
            value={plot_hint}
            onChange={(e) => setPlotHint(e.target.value)}
            readOnly={readOnly}
          />
        </div>

        <button
          className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed mt-3"
          disabled={!plot_hint.trim() || isGenerating || characters.length === 0 || readOnly}

          onClick={handleGenerate}
        >
          {isGenerating ? <Loading mini text="天道推演中，AI 正在架构剧情大纲…" /> : '🚀 生成剧情大纲'}
        </button>
      </div>

      {error && <p className="text-red-500 text-sm mt-2">{error}</p>}

      {/* 结果展示 — 可编辑 */}
      {plot && (
        <div className="mt-6 space-y-3">
          <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
            <EditableArea
              label="核心冲突"
              value={plot.core_conflict}
              onChange={(v) => handleChange('core_conflict', v)}
              readOnly={readOnly}
            />
            <div className="grid grid-cols-2 gap-2 mt-2">
              <EditableField
                label="主题"
                value={plot.theme ?? ''}
                onChange={(v) => handleChange('theme', v || null)}
                readOnly={readOnly}
              />
              <EditableField
                label="叙事视角"
                value={plot.narrative_perspective ?? ''}
                onChange={(v) => handleChange('narrative_perspective', v || null)}
                readOnly={readOnly}
              />
            </div>
          </div>

          {plot.acts.map((act, i) => (
            <div key={act.order} className="border border-gray-200 rounded-lg p-4 space-y-2">
              <p className="text-xs text-gray-400 font-mono">第 {act.order} 幕</p>
              <EditableField
                label="标题"
                value={act.title}
                onChange={(v) => handleActChange(i, 'title', v)}
                readOnly={readOnly}
              />
              <EditableArea
                label="概要"
                value={act.summary}
                onChange={(v) => handleActChange(i, 'summary', v)}
                readOnly={readOnly}
              />
            </div>
          ))}
        </div>
      )}

      {/* ── 📖 本书简介区域（剧情大纲与书名之间） ──────────────── */}
      <div className="mt-8 pt-6 border-t-2 border-dashed border-indigo-200">
        <div className="flex items-center justify-between mb-3">
          <label className="block text-sm font-medium text-indigo-700">
            📖 本书简介（封底文案）
          </label>
          <button
            className="shrink-0 flex items-center gap-1.5 bg-indigo-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm"
            disabled={descLoading || !world || characters.length === 0 || readOnly}
            onClick={handleGenerateDescription}
          >
            {descLoading ? (
              <Loading mini text="AI 生成本书简介中…" />
            ) : (
              <>
                <span>✨</span>
                AI 生成简介
              </>
            )}
          </button>
        </div>
        <p className="text-xs text-gray-500 mb-2">
          AI 将基于世界观、风格、角色和剧情大纲，生成一段 150~300 字的封底文案风格的本书简介。
        </p>
        <textarea
          className="w-full border border-indigo-200 rounded-lg p-3 focus:ring-2 focus:ring-indigo-400 focus:outline-none text-sm bg-white min-h-[80px]"
          rows={3}
          placeholder="点击「AI 生成简介」按钮，AI 将自动生成本书封底文案风格的简介…"
          value={book_description}
          onChange={(e) => setBookDescription(e.target.value)}
          disabled={descLoading}
          readOnly={readOnly}
        />
      </div>

      {/* 底部按钮 */}
      <div className="flex items-center justify-between mt-6">
        <div className="flex gap-3">
          <button
            className="border border-gray-300 text-gray-600 px-5 py-2.5 rounded-lg font-medium hover:bg-gray-50"
            onClick={onBack}
          >
            ← 返回
          </button>
          {canUnlock && (
            <button
              className="bg-green-600 text-white px-6 py-2.5 rounded-lg font-medium hover:bg-green-700"
              onClick={handleConfirm}
            >
              🚀 确认，下一步
            </button>
          )}
        </div>

        {/* 🧹 清空本页输入：只清空手动补充剧情诉求 + 一键推演文本，不触碰已生成 plot */}
        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              useGenerationStore.getState().clearCurrentStepData(3)
              setError('')
            }}
            className="flex items-center gap-1.5 px-4 py-2 text-sm text-gray-400 border border-gray-200 rounded-md hover:text-red-500 hover:border-red-200 hover:bg-red-50 transition-colors"
            title="清空当前页面的输入内容"
          >
            🧹 清空本页输入
          </button>
        )}
      </div>

    </div>
  )
}

/* ── 辅助编辑组件 ──────────────────── */

function EditableField({
  label,
  value,
  onChange,
  readOnly,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  readOnly?: boolean
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-500 mb-0.5">{label}</label>
      <input
        className="w-full border border-gray-300 rounded px-2 py-1 text-sm focus:ring-2 focus:ring-indigo-400 focus:outline-none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
      />
    </div>
  )
}

function EditableArea({
  label,
  value,
  onChange,
  readOnly,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  readOnly?: boolean
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-500 mb-0.5">{label}</label>
      <textarea
        className="w-full border border-gray-300 rounded px-2 py-1 text-sm focus:ring-2 focus:ring-indigo-400 focus:outline-none"
        rows={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
      />
    </div>
  )
}
