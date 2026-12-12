import { supabase } from './supabase'
import { MSG_NETWORK, isNetworkError } from '../auth/messages'

/** ข้อความภาษาไทยสำหรับข้อผิดพลาด (ไม่แสดงข้อความดิบจากระบบ) */
export function errMsg(e: unknown, fallback = 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง'): string {
  const err = (e ?? {}) as { code?: string; message?: string }
  // ข้อความที่ฟังก์ชันในฐานข้อมูลตั้งใจส่งมา (ภาษาไทย) ใช้ code P0001
  if (err.code === 'P0001' && err.message) return err.message
  if (isNetworkError(e)) return MSG_NETWORK
  if (err.code === '42501') return 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้'
  return fallback
}

/** เรียกฟังก์ชันบันทึกในฐานข้อมูล — โยน Error ข้อความไทยถ้าไม่สำเร็จ */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error(MSG_NETWORK)
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(errMsg(error))
  return data as T
}
