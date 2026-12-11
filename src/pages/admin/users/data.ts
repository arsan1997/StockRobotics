import { FunctionsHttpError, type PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../../lib/supabase'
import type { Role } from '../../../lib/userForm'

export interface UserRow {
  id: string
  username: string
  display_name: string
  role: Role
  all_offices: boolean
  active: boolean
  officeIds: string[]
}
export interface Office {
  id: string
  name: string
}

export const NOT_READY = 'ระบบจัดการผู้ใช้ยังไม่พร้อม (ยังไม่ได้ติดตั้งบนเซิร์ฟเวอร์)'

function client() {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  return supabase
}
function fail(e: PostgrestError | null): void {
  if (e) throw e
}

/** รายชื่อบัญชี + สำนักงานที่ดูแล (แอดมินอ่านได้โดยตรง) */
export async function loadUsers(): Promise<{ users: UserRow[]; offices: Office[] }> {
  const sb = client()
  const [p, po, o] = await Promise.all([
    sb.from('profiles').select('id, username, display_name, role, all_offices, active').order('display_name').range(0, 4999),
    sb.from('profile_offices').select('user_id, office_id').range(0, 9999),
    sb.from('offices').select('id, name').eq('active', true).order('name').order('id'),
  ])
  fail(p.error)
  fail(po.error)
  fail(o.error)
  const byUser = new Map<string, string[]>()
  for (const r of (po.data ?? []) as { user_id: string; office_id: string }[]) {
    const l = byUser.get(r.user_id) ?? []
    l.push(r.office_id)
    byUser.set(r.user_id, l)
  }
  return {
    users: ((p.data ?? []) as Omit<UserRow, 'officeIds'>[]).map((u) => ({ ...u, officeIds: byUser.get(u.id) ?? [] })),
    offices: (o.data ?? []) as Office[],
  }
}

export type FnResult<T> = { ok: true; data: T } | { ok: false; message: string; notReady?: boolean }

/** เรียก Edge Function admin-users แล้วแปลงข้อผิดพลาดเป็นข้อความภาษาไทย */
export async function adminUsers<T = { ok: true }>(body: Record<string, unknown>): Promise<FnResult<T>> {
  try {
    const { data, error } = await client().functions.invoke('admin-users', { body })
    if (!error) return { ok: true, data: data as T }
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response
      const b = (await res.json().catch(() => null)) as { error?: unknown } | null
      if (b && typeof b.error === 'string') return { ok: false, message: b.error }
      // ไม่มีข้อความจากฟังก์ชันของเรา = ฟังก์ชันยังไม่ถูกติดตั้ง (404 จาก Supabase) หรือระบบตอบผิดปกติ
      if (res.status === 404) return { ok: false, message: NOT_READY, notReady: true }
      return { ok: false, message: `ระบบตอบกลับผิดพลาด (${res.status}) ลองใหม่อีกครั้ง` }
    }
    // ต่อไม่ได้เลย (ยังไม่ติดตั้ง / ถูกบล็อก CORS / ไม่มีเน็ต)
    if (!navigator.onLine) return { ok: false, message: 'ไม่มีเน็ต — ตรวจอินเทอร์เน็ตแล้วลองใหม่' }
    return { ok: false, message: NOT_READY, notReady: true }
  } catch {
    return { ok: false, message: navigator.onLine ? NOT_READY : 'ไม่มีเน็ต — ตรวจอินเทอร์เน็ตแล้วลองใหม่', notReady: navigator.onLine }
  }
}
