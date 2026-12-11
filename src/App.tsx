import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAdmin, RequireAuth } from './auth/guards'
import { AppShell } from './components/AppShell'
import { ConfigMissingScreen } from './components/Screens'
import { isSupabaseConfigured } from './lib/supabase'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'

// หน้าของแอดมิน โหลดแยกไฟล์ (คนทั่วไปไม่ต้องโหลด)
const ItemsPage = lazy(() => import('./pages/admin/items/ItemsPage'))
const UsersPage = lazy(() => import('./pages/admin/users/UsersPage'))
const DirectoryPage = lazy(() => import('./pages/directory/DirectoryPage'))
const CountPage = lazy(() => import('./pages/count/CountPage'))
const MovePage = lazy(() => import('./pages/move/MovePage'))
const TestingPage = lazy(() => import('./pages/testing/TestingPage'))
const TripNewPage = lazy(() => import('./pages/testing/TripNewPage'))
const OverviewPage = lazy(() => import('./pages/overview/OverviewPage'))
const HistoryPage = lazy(() => import('./pages/history/HistoryPage'))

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
              <Route
                index
                element={
                  <Suspense fallback={<PageLoading />}>
                    <OverviewPage />
                  </Suspense>
                }
              />
              <Route
                path="testing"
                element={
                  <Suspense fallback={<PageLoading />}>
                    <TestingPage />
                  </Suspense>
                }
              />
              <Route
                path="testing/new"
                element={
                  <Suspense fallback={<PageLoading />}>
                    <TripNewPage />
                  </Suspense>
                }
              />
              <Route
                path="testing/:id/edit"
                element={
                  <Suspense fallback={<PageLoading />}>
                    <TripNewPage />
                  </Suspense>
                }
              />
              <Route
                path="move"
                element={
                  <Suspense fallback={<PageLoading />}>
                    <MovePage />
                  </Suspense>
                }
              />
              <Route
                path="count"
                element={
                  <Suspense fallback={<PageLoading />}>
                    <CountPage />
                  </Suspense>
                }
              />
              <Route
                path="history"
                element={
                  <Suspense fallback={<PageLoading />}>
                    <HistoryPage />
                  </Suspense>
                }
              />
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
                <Route
                  path="users"
                  element={
                    <Suspense fallback={<PageLoading />}>
                      <UsersPage />
                    </Suspense>
                  }
                />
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
