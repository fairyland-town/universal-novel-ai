import { Outlet } from 'react-router-dom'

/**
 * 浏览器模式 Layout — 最简包裹，保留原有 Web 体验。
 * 不添加任何额外 UI，仅作为路由 <Outlet /> 的容器。
 */
export default function BrowserLayout() {
  return (
    <div className="min-h-screen bg-gray-50">
      <Outlet />
    </div>
  )
}
