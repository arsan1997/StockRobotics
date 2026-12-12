import { BrowserRouter, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAuth } from './auth/guards'
import { useAuth } from './auth/context'
import { ConfigMissingScreen } from './components/Screens'
import { Shell } from './components/Shell'
import { isSupabaseConfigured } from './lib/supabase'
import { DataProvider } from './state/data'
import { UiProvider, usePageHead } from './state/ui'
import { LoginPage } from './pages/LoginPage'
import StockPage, { OfficeGroupPage } from './pages/StockPage'
import CountPage from './pages/CountPage'
import MovePage from './pages/MovePage'
import SchoolsPage, { SchoolGroupPage, SchoolPage } from './pages/SchoolsPage'
import SchoolEditPage from './pages/SchoolEditPage'
import TestPage, { TripBackPage, TripEditPage, TripPlanPage } from './pages/TestPage'
import HistoryPage from './pages/HistoryPage'
import SettingsPage, { KitGroupsPage, KitPage } from './pages/SettingsPage'
import UsersPage from './pages/UsersPage'
import type { ReactNode } from 'react'

function NotFound() {
  usePageHead('ไม่พบหน้านี้', { back: true })
  return <div className="empty">ไม่พบหน้านี้ — เลือกเมนูด้านล่าง</div>
}

function ViewerBlock() {
  usePageHead('ดูได้อย่างเดียว', { back: true })
  return <div className="empty">บัญชีนี้ดูได้อย่างเดียว ถ้าต้องบันทึกของ ติดต่อแอดมิน</div>
}

/** หน้าที่ต้องบันทึก: บัญชีดูอย่างเดียวเข้าไม่ได้ (ฐานข้อมูลกันซ้ำอีกชั้น) */
function Writer({ children }: { children: ReactNode }) {
  const { role } = useAuth()
  return role === 'viewer' ? <ViewerBlock /> : <>{children}</>
}

function SignedIn() {
  return (
    <DataProvider>
      <Shell />
    </DataProvider>
  )
}

function App() {
  if (!isSupabaseConfigured) return <ConfigMissingScreen />
  return (
    <AuthProvider>
      <UiProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<SignedIn />}>
                <Route index element={<StockPage />} />
                <Route path="office/:group" element={<OfficeGroupPage />} />
                <Route path="count/:group?" element={<Writer><CountPage /></Writer>} />
                <Route path="move/:group?" element={<Writer><MovePage /></Writer>} />
                <Route path="schools" element={<SchoolsPage />} />
                <Route path="school/:id" element={<SchoolPage />} />
                <Route path="school/:id/:group" element={<SchoolGroupPage />} />
                <Route path="schooledit/:id" element={<Writer><SchoolEditPage /></Writer>} />
                <Route path="test" element={<TestPage />} />
                <Route path="test/:sid/:group?" element={<Writer><TripPlanPage /></Writer>} />
                <Route path="tripedit/:id" element={<Writer><TripEditPage /></Writer>} />
                <Route path="back/:id" element={<Writer><TripBackPage /></Writer>} />
                <Route path="history" element={<HistoryPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="settings/items" element={<KitGroupsPage />} />
                <Route path="settings/items/:group" element={<KitPage />} />
                <Route path="settings/users" element={<UsersPage />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
      </UiProvider>
    </AuthProvider>
  )
}

export default App
