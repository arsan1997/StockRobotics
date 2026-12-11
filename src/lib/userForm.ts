/* =========================================================
   จัดการผู้ใช้: สุ่มรหัสผ่าน / ตรวจฟอร์ม / เวลาเข้าใช้ล่าสุดแบบภาษาไทย
   โค้ดล้วน — `node scripts/test-user-form.mjs` import ตรงได้
   ========================================================= */

/** ตัวอักษรที่ใช้สุ่ม: ไม่มีตัวที่หน้าตาคล้ายกัน (0/O, 1/l/I) */
export const PW_CHARS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'

/**
 * สุ่มรหัสผ่าน 12 ตัวด้วย crypto.getRandomValues (ไม่มีความเอนเอียงจาก modulo)
 * fill = ฟังก์ชันเติมตัวเลขสุ่ม (ทดสอบใส่เองได้)
 */
export function generatePassword(
  length = 12,
  fill: (a: Uint8Array<ArrayBuffer>) => Uint8Array = (a) => crypto.getRandomValues(a),
): string {
  const n = PW_CHARS.length
  const limit = 256 - (256 % n) // ตัดค่าที่ทำให้บางตัวอักษรออกบ่อยกว่า
  let out = ''
  while (out.length < length) {
    for (const b of fill(new Uint8Array(length * 2))) {
      if (b < limit) out += PW_CHARS[b % n]
      if (out.length === length) break
    }
  }
  return out
}

export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/
export const normalizeUsername = (s: string) => s.trim().toLowerCase()

export type Role = 'admin' | 'staff' | 'viewer'

export interface UserFormValues {
  username: string
  displayName: string
  password: string
  role: Role
  allOffices: boolean
  officeIds: string[]
}

export interface UserFormErrors {
  username?: string
  displayName?: string
  password?: string
  offices?: string
}

/** ตรวจฟอร์มสร้าง/แก้บัญชี (แก้ไข: ไม่ตรวจไอดีและรหัสผ่าน) */
export function validateUser(v: UserFormValues, mode: 'create' | 'edit'): UserFormErrors {
  const e: UserFormErrors = {}
  if (mode === 'create') {
    const u = normalizeUsername(v.username)
    if (!u) e.username = 'กรุณากรอกไอดี'
    else if (!USERNAME_RE.test(u)) e.username = 'ไอดีใช้ได้เฉพาะภาษาอังกฤษตัวเล็ก ตัวเลข จุด ขีด (3–32 ตัว)'
    if (!v.password) e.password = 'กรุณาใส่รหัสผ่านเริ่มต้น'
    else if (v.password.length < 8) e.password = 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร'
    else if (v.password.length > 72) e.password = 'รหัสผ่านยาวเกิน 72 ตัวอักษร'
  }
  const name = v.displayName.replace(/\s+/g, ' ').trim()
  if (!name) e.displayName = 'กรุณากรอกชื่อที่แสดง'
  else if (name.length > 60) e.displayName = 'ชื่อที่แสดงยาวเกิน 60 ตัวอักษร'
  if (v.role === 'staff' && !v.allOffices && v.officeIds.length === 0) e.offices = 'เลือกสำนักงานที่ดูแลอย่างน้อย 1 แห่ง'
  return e
}

/** เวลาเข้าใช้ล่าสุด: "ตอนนี้" / "5 นาทีที่แล้ว" / "วันนี้ 08:10" / "เมื่อวาน 18:00" / "7 ธ.ค." / "2 ต.ค. 2568" */
export function lastSeenText(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return 'ยังไม่เคยเข้าใช้'
  const d = new Date(iso)
  const diff = now.getTime() - d.getTime()
  if (diff < 2 * 60_000) return 'ตอนนี้'
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} นาทีที่แล้ว`
  const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
  const y = new Date(now)
  y.setDate(now.getDate() - 1)
  if (d.toDateString() === now.toDateString()) return `วันนี้ ${time}`
  if (d.toDateString() === y.toDateString()) return `เมื่อวาน ${time}`
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}
