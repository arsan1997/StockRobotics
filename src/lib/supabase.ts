import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// รองรับทั้งชื่อใหม่ (publishable key) และชื่อเดิม (anon key)
const publicKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined

/** true เมื่อกรอกค่า Supabase ใน .env.local แล้ว */
export const isSupabaseConfigured = Boolean(url && publicKey)

// ถ้ายังไม่ได้ตั้งค่า จะเป็น null — หน้าเว็บต้องเช็ก isSupabaseConfigured ก่อนใช้
export const supabase = isSupabaseConfigured ? createClient(url!, publicKey!) : null
