/**
 * Tauri 环境检测 & 安全 API 封装
 * - 非 Tauri 环境下所有函数均为 no-op，不会抛错
 */

/** 运行时检测是否在 Tauri 容器中运行（v2 使用 __TAURI_INTERNALS__） */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/** 获取 API 基础 URL：Tauri 模式直连后端，浏览器模式走相对路径（Vite 代理） */
export function getApiBase(): string {
  if (isTauri()) {
    const port = import.meta.env.VITE_TAURI_BACKEND_PORT ?? '8000'
    return `http://127.0.0.1:${port}`
  }
  return ''
}

/** 最小化窗口（Tauri only） */
export async function windowMinimize(): Promise<void> {
  if (!isTauri()) return
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  getCurrentWindow().minimize()
}

/** 切换最大化（Tauri only） */
export async function windowToggleMaximize(): Promise<void> {
  if (!isTauri()) return
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  const win = getCurrentWindow()
  const maximized = await win.isMaximized()
  maximized ? win.unmaximize() : win.maximize()
}

/** 关闭窗口（Tauri only） */
export async function windowClose(): Promise<void> {
  if (!isTauri()) return
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  getCurrentWindow().close()
}
