/* ──────────────────────────────────────────────
   useAutoSaveDraft — 后端物理草稿箱自动存/取 Hook

   职责：
   1. 页面首次加载时，从后端 GET /api/archive/load 读取草稿
   2. 订阅 Store 状态变化，防抖 2s 后自动写入后端草稿箱
   3. 仅在有实际小说数据（world 存在）时写入，避免空状态覆盖
   ────────────────────────────────────────────── */

import { useEffect, useRef } from 'react'
import {
  loadDraftFromBackend,
  saveDraftToBackend,
} from '../services/api'
import { useGenerationStore } from '../stores/generationStore'

const AUTO_SAVE_DEBOUNCE_MS = 2000

/* ── 后端 snake_case → 前端 camelCase 字段映射表 ── */
const SNAKE_TO_CAMEL: Record<string, string> = {
  max_unlocked_step: 'maxUnlockedStep',
  chapter_outline: 'chapterOutline',
  generation_config: 'generationConfig',
  male_lead_name: 'male_lead_name',
  female_lead_name: 'female_lead_name',
  temp_injection: 'temp_injection',
  world_style_hint: 'world_style_hint',
  character_extra_hint: 'character_extra_hint',
  plot_hint: 'plot_hint',
  chapter_prev_summary: 'chapter_prev_summary',
  novel_title: 'novel_title',
  world_description: 'world_description',
  plot_idea: 'plot_idea',
  source_inspiration_id: 'sourceInspirationId',
}

/** 将后端 JSON 的蛇形 key 转为前端 Store 驼峰 key */
function toCamelCaseKeys(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    const camelKey = SNAKE_TO_CAMEL[key] ?? key
    result[camelKey] = value
  }
  return result
}

export function useAutoSaveDraft() {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  /* ── 1. 页面首次加载：从后端草稿箱恢复进度 ── */
  useEffect(() => {
    const doLoad = async () => {
      try {
        const res = await loadDraftFromBackend()
        if (res.draft) {
          // 将后端 snake_case 转为前端 camelCase
          const draft = toCamelCaseKeys(res.draft as Record<string, unknown>)

          // 过滤掉运行时字段（isGenerating 不应从草稿恢复）
          delete draft.isGenerating

          // 合并到 Store，触发 persist 中间件同步到 localStorage
          useGenerationStore.setState(draft)
        } else {
          // 后端无数据（新通行证），清除 localStorage 残留的旧通行证数据
          useGenerationStore.getState().reset()
        }
      } catch {
        // 后端草稿读取失败不做干扰，前端继续使用 localStorage 存档
      }
    }
    doLoad()
  }, [])

  /* ── 2. 订阅 Store 变化，防抖写入后端草稿箱 ── */
  useEffect(() => {
    const unsub = useGenerationStore.subscribe((state) => {
      // 仅当有实际小说数据时才存
      if (!state.world) return

      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        // 章节正文已通过 saveChapterContent 单独保存，
        // 此处剥离 chapter.content 防止覆盖后端按章存储
        const stateForSave = {
          ...state,
          chapter: state.chapter ? { ...state.chapter, content: '' } : null,
        }
        saveDraftToBackend(stateForSave as typeof state).catch(() => {
          // 静默失败，不阻塞用户操作
        })
      }, AUTO_SAVE_DEBOUNCE_MS)
    })

    return () => {
      unsub()
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])
}
