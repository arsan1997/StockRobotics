import { createContext, useContext } from 'react'
import type { User } from '@supabase/supabase-js'
import type { Profile, Role } from './types'

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'error'

export interface AuthValue {
  status: AuthStatus
  user: User | null
  profile: Profile | null
  role: Role | null
  /** แอดมิน หรือ แอดมินสูงสุด */
  isAdmin: boolean
  /** แอดมินสูงสุด (จัดการบัญชีได้) */
  isSuper: boolean
  /** รหัสสำนักงานที่ดูแล (จาก profile_offices) */
  officeIds: string[]
  /** ข้อความภาษาไทยที่ต้องแสดงในหน้าเข้าสู่ระบบ (เช่น บัญชีถูกปิด) หรือเมื่อโหลดข้อมูลบัญชีไม่ได้ */
  message: string | null
  /** true เมื่อผู้ใช้กด "ออกจากระบบ" เอง (ไม่ต้องจำหน้าเดิม ล็อกอินครั้งหน้าไปหน้าภาพรวม) */
  manualSignOut: boolean
  /** แก้ข้อมูลของสำนักงานนี้ได้ไหม: แอดมิน หรือเจ้าหน้าที่ที่ดูแลทุกสำนักงาน/ดูแลสำนักงานนี้ */
  canEditOffice: (officeId: string) => boolean
  /** ส่งกลับ null เมื่อสำเร็จ หรือข้อความภาษาไทยเมื่อไม่สำเร็จ */
  signIn: (id: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  /** โหลดข้อมูลบัญชีใหม่ (ใช้ตอนโหลดไม่สำเร็จ) */
  retry: () => void
  clearMessage: () => void
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const v = useContext(AuthContext)
  if (!v) throw new Error('useAuth ต้องใช้ภายใน <AuthProvider>')
  return v
}
