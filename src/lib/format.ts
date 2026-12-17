// รูปแบบตัวเลข / วันที่ (เวลาไทย)
export const fmt = (n: number) => n.toLocaleString('th-TH')

const TZ = 'Asia/Bangkok'
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ }) // YYYY-MM-DD

/** "วันนี้" / "เมื่อวาน" / "8 ธ.ค. 2569" */
export function dayLabel(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  const today = new Date()
  const yest = new Date(today.getTime() - 864e5)
  if (dayKey(d) === dayKey(today)) return 'วันนี้'
  if (dayKey(d) === dayKey(yest)) return 'เมื่อวาน'
  return d.toLocaleDateString('th-TH', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' })
}

export const hhmm = (iso: string | Date) =>
  (typeof iso === 'string' ? new Date(iso) : iso).toLocaleTimeString('th-TH', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })

export const whenLabel = (iso: string) => `${dayLabel(iso)} ${hhmm(iso)} น.`

/** วันเวลาเต็มเสมอ: "17 ธ.ค. 2569 · 14:30 น." */
export const fullWhen = (iso: string) =>
  `${new Date(iso).toLocaleDateString('th-TH', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' })} · ${hhmm(iso)} น.`

export const isToday = (iso: string) => dayKey(new Date(iso)) === dayKey(new Date())

/** ตัด "สำนักงาน" นำหน้าออก */
export const shortOffice = (name: string) => name.replace(/^สำนักงาน\s*/, '') || name

/** แปลงข้อความเป็นตัวเลขจำนวนเต็มไม่ติดลบ (ว่าง = 0) */
export const toInt = (v: string) => {
  const n = parseInt(v.replace(/[^\d]/g, ''), 10)
  return Number.isFinite(n) ? Math.min(n, 99999) : 0
}
