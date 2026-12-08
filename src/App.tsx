import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAdmin, RequireAuth } from './auth/guards'
import { AppShell } from './components/AppShell'
import { ConfigMissingScreen } from './components/Screens'
import { isSupabaseConfigured } from './lib/supabase'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceholderPage } from './pages/PlaceholderPage'

// หน้าของแอดมิน โหลดแยกไฟล์ (คนทั่วไปไม่ต้องโหลด)
const ItemsPage = lazy(() => import('./pages/admin/items/ItemsPage'))
const DirectoryPage = lazy(() => import('./pages/directory/DirectoryPage'))

function PageLoading() {
  return (
    <p className="muted" role="status" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
      <span className="spinner" aria-hidden="true" /> กำลังโหลด…
    </p>
  )
}

function App() {
  if (!isSupabaseConfigured) return <ConfigMissingScreen />

  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppShell />}>
              <Route index element={<PlaceholderPage title="ภาพรวม" desc="ของในทุกสำนักงาน" />} />
              <Route path="testing" element={<PlaceholderPage title="ไปทดสอบ" desc="นัดพาหุ่นไปทดสอบที่โรงเรียน" />} />
              <Route path="move" element={<PlaceholderPage title="ย้ายของ" desc="ย้ายของระหว่างสำนักงาน" />} />
              <Route path="count" element={<PlaceholderPage title="ตรวจนับ" desc="นับของในคลังเทียบกับระบบ" />} />
              <Route path="history" element={<PlaceholderPage title="ประวัติ" desc="ทุกการบันทึก ใครทำ เมื่อไร" />} />
              <Route
                path="directory"
                element={
                  <Suspense fallback={<PageLoading />}>
                    <DirectoryPage />
                  </Suspense>
                }
              />
              <Route path="admin" element={<RequireAdmin />}>
                <Route index element={<NotFoundPage />} />
                <Route
                  path="items"
                  element={
                    <Suspense fallback={<PageLoading />}>
                      <ItemsPage />
                    </Suspense>
                  }
                />
                <Route path="users" element={<PlaceholderPage title="จัดการผู้ใช้" />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
