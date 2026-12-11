import type { IconName } from './Icon'

export interface NavItem {
  to: string
  label: string
  icon: IconName
}

export const NAV_MAIN: NavItem[] = [
  { to: '/', label: 'ภาพรวม', icon: 'home' },
  { to: '/testing', label: 'ไปทดสอบ', icon: 'truck' },
  { to: '/move', label: 'โอนของ', icon: 'swap' },
  { to: '/count', label: 'ตรวจนับ', icon: 'clipboard' },
  { to: '/history', label: 'ประวัติ', icon: 'history' },
  { to: '/directory', label: 'โรงเรียน / สำนักงาน', icon: 'school' },
]

export const NAV_ADMIN: NavItem[] = [
  { to: '/admin/items', label: 'จัดการอุปกรณ์', icon: 'box' },
  { to: '/admin/users', label: 'จัดการผู้ใช้', icon: 'users' },
]

/** ชื่อหน้าตาม path (ใช้ที่แถบบนบนมือถือ) */
export function labelForPath(pathname: string, isAdmin: boolean): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const main = NAV_MAIN.find((i) => i.to === path)
  if (main) return main.label
  // หน้าย่อย เช่น /testing/new, /testing/:id/edit
  const parent = NAV_MAIN.find((i) => i.to !== '/' && path.startsWith(i.to + '/'))
  if (parent) return parent.label
  if (!isAdmin && (path === '/admin' || path.startsWith('/admin/'))) return 'ไม่มีสิทธิ์'
  const admin = NAV_ADMIN.find((i) => i.to === path)
  if (admin) return admin.label
  return 'ไม่พบหน้านี้'
}
