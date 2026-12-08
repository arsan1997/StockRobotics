// แปลงข้อผิดพลาดจาก Supabase เป็นข้อความภาษาไทย (ไม่แสดงข้อความดิบให้ผู้ใช้เห็น)

export const MSG_WRONG = 'ไอดีหรือรหัสผ่านไม่ถูกต้อง ลองอีกครั้ง หรือติดต่อแอดมิน'
export const MSG_DISABLED = 'บัญชีนี้ถูกปิดใช้งาน กรุณาติดต่อแอดมิน'
export const MSG_NO_PROFILE = 'ไม่พบข้อมูลบัญชีนี้ในระบบ กรุณาติดต่อแอดมิน'
export const MSG_NETWORK = 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง'
export const MSG_TOO_MANY = 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่'
export const MSG_GENERIC = 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
export const MSG_PROFILE_LOAD = 'โหลดข้อมูลบัญชีไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วกด "ลองใหม่"'

interface ErrLike {
  name?: string
  status?: number
  code?: string
  message?: string
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const e = (err ?? {}) as ErrLike
  if (e.name === 'AuthRetryableFetchError' || e.name === 'TypeError') return true
  if (e.status === 0) return true
  const m = (e.message ?? '').toLowerCase()
  return m.includes('failed to fetch') || m.includes('network') || m.includes('load failed')
}

export function signInErrorMessage(err: unknown): string {
  if (isNetworkError(err)) return MSG_NETWORK
  const e = (err ?? {}) as ErrLike
  if (e.code === 'invalid_credentials' || e.status === 400) return MSG_WRONG
  if (e.status === 429 || e.code === 'over_request_rate_limit') return MSG_TOO_MANY
  return MSG_GENERIC
}
