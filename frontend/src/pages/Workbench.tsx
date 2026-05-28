import { useAutoSaveDraft } from '../components/useAutoSaveDraft'
import { isTauri } from '../lib/tauri'
import StyleStep from '../components/steps/StyleStep'
import WorldStep from '../components/steps/WorldStep'
import CharacterStep from '../components/steps/CharacterStep'
import PlotStep from '../components/steps/PlotStep'
import ChapterStep from '../components/steps/ChapterStep'

const STEPS = [
  { label: '风格设定', key: 'style' },
  { label: '世界设定', key: 'world' },
  { label: '角色生成', key: 'character' },
  { label: '剧情生成', key: 'plot' },
  { label: '章节生成', key: 'chapter' },
]

import { useGenerationStore } from '../stores/generationStore'

export default function Workbench() {
  /* ── 启用后端物理草稿箱自动存档/读档 ── */
  useAutoSaveDraft()

  const step = useGenerationStore((s) => s.step)
  const maxUnlockedStep = useGenerationStore((s) => s.maxUnlockedStep)
  const setStep = useGenerationStore((s) => s.setStep)
  const setMaxUnlockedStep = useGenerationStore((s) => s.setMaxUnlockedStep)
  const setNavigatedBack = useGenerationStore((s) => s.setNavigatedBack)

  const inTauri = isTauri()

  const nextStep = () => {
    const next = Math.min(step + 1, 4)
    setStep(next)
    setMaxUnlockedStep(next)
  }
  const prevStep = () => {
    setStep(Math.max(step - 1, 0))
    setNavigatedBack(false)
  }

  /** 点击顶部导航栏节点跳转 */
  const handleNavClick = (targetIndex: number) => {
    if (targetIndex > maxUnlockedStep) return
    setStep(targetIndex)
    setNavigatedBack(targetIndex < maxUnlockedStep)
  }

  return (
    <div className={inTauri ? '' : 'max-w-4xl mx-auto px-4 py-8'}>
      {/* ── 智能导航栏（仅浏览器模式显示，桌面模式由 Sidebar 替代） ── */}
      {!inTauri && (
        <nav className="mb-10 border-b border-slate-800 pb-4">
          <div className="flex items-center justify-between w-full">
            {/* ── 左侧：步骤进度条 ── */}
            <div className="flex items-center gap-2 overflow-x-auto flex-1 min-w-0">
              {STEPS.map((s, i) => {
                const active = i === step
                const done = i < step
                const isClickable = i <= maxUnlockedStep
                const isLocked = !isClickable
                return (
                  <div key={s.key} className="flex items-center gap-2 whitespace-nowrap flex-shrink-0">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => handleNavClick(i)}
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white shadow-md'
                          : done
                            ? 'bg-green-500 text-white'
                            : isClickable
                              ? 'bg-gray-100 text-gray-600 border border-gray-300'
                              : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                      } ${isClickable && !active ? 'hover:ring-2 hover:ring-indigo-300 hover:shadow-sm' : ''}`}
                    >
                      {done ? '✓' : i + 1}
                    </button>
                    <span
                      className={`text-sm font-medium select-none hidden sm:inline ${
                        active ? 'text-indigo-600' : isLocked ? 'text-gray-300' : 'text-gray-500'
                      }`}
                    >
                      {s.label}
                    </span>
                    {i < STEPS.length - 1 && (
                      <div
                        className={`w-8 h-0.5 mx-1 transition-colors flex-shrink-0 ${
                          i < maxUnlockedStep ? 'bg-green-400' : 'bg-gray-200'
                        }`}
                      />
                    )}
                  </div>
                )
              })}
            </div>

            {/* ── 右侧：切换通行证 + 重置按钮 ── */}
            <div className="ml-auto flex-shrink-0 pl-4 flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const { confirmAsync } = await import('../components/ui/ConfirmDialog')
                  const ok = await confirmAsync({
                    title: '切换通行证',
                    message: '切换通行证将清除本地通行证并刷新页面，是否继续？',
                    confirmText: '切换',
                  })
                  if (ok) {
                    localStorage.removeItem('novel_test_passkey')
                    window.location.reload()
                  }
                }}
                className="flex flex-col items-center gap-1 px-3 py-2 rounded-lg bg-indigo-500/10 text-indigo-500 hover:bg-indigo-500/20 hover:text-indigo-600 transition-all duration-200 shadow-sm border border-indigo-200/40 group"
                title="切换通行证"
              >
                <span className="text-xl leading-none">🔑</span>
                <span className="text-[10px] leading-tight font-semibold tracking-wide opacity-80">切换通行证</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  useGenerationStore.getState().finalizeNovel()
                }}
                className="flex flex-col items-center gap-1 px-3 py-2 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 hover:text-red-600 transition-all duration-200 shadow-sm border border-red-200/40 group"
                title="重置所有进度，回到初始状态"
              >
                <span className="text-xl leading-none group-hover:rotate-180 transition-transform duration-500 inline-block">🔄</span>
                <span className="text-[10px] leading-tight font-semibold tracking-wide opacity-80">重置当前创作</span>
              </button>
            </div>
          </div>
        </nav>
      )}


      {/* ── Step 内容 ── */}
      <div className={inTauri ? '' : 'bg-white rounded-xl shadow-sm border border-gray-200 p-6'}>
        {step === 0 && <StyleStep onConfirm={nextStep} />}
        {step === 1 && <WorldStep onConfirm={nextStep} onBack={prevStep} />}
        {step === 2 && (
          <CharacterStep onConfirm={nextStep} onBack={prevStep} />
        )}
        {step === 3 && <PlotStep onConfirm={nextStep} onBack={prevStep} />}
        {step === 4 && <ChapterStep onBack={prevStep} />}
      </div>
    </div>
  )
}
