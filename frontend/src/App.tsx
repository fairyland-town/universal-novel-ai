import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { isTauri } from './lib/tauri'
import { ConfirmProvider } from './components/ui/ConfirmDialog'
import DesktopLayout from './layout/DesktopLayout'
import BrowserLayout from './layout/BrowserLayout'
import OverviewPage from './pages/OverviewPage'
import Workbench from './pages/Workbench'
import LibraryPage from './pages/LibraryPage'
import SettingsPage from './pages/SettingsPage'

export default function App() {
  const Layout = isTauri() ? DesktopLayout : BrowserLayout

  return (
    <ConfirmProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/workbench" replace />} />
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/workbench" element={<Workbench />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ConfirmProvider>
  )
}
