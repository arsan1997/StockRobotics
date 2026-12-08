import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './context'
import { FullScreenLoading, ProfileErrorScreen } from '../components/Screens'
import { AdminOnlyNotice } from '../pages/AdminOnlyNotice'

/** ต้องเข้าสู่ระบบก่อน — ถ้ายังไม่เข้า พาไปหน้า /login และจำหน้าที่ตั้งใจจะไปไว้
 *  (ยกเว้นผู้ใช้กด "ออกจากระบบ" เอง → ไม่จำ ล็อกอินครั้งหน้าไปหน้าภาพรวม) */
export function RequireAuth() {
  const { status, manualSignOut } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullScreenLoading />
  if (status === 'error') return <ProfileErrorScreen />
  if (status !== 'signedIn') {
    if (manualSignOut) return <Navigate to="/login" replace />
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search + location.hash }} />
  }
  return <Outlet />
}

/** หน้าสำหรับแอดมินเท่านั้น (ฝั่งฐานข้อมูลต้องกันด้วย RLS อีกชั้น) */
export function RequireAdmin() {
  const { isAdmin } = useAuth()
  return isAdmin ? <Outlet /> : <AdminOnlyNotice />
}
