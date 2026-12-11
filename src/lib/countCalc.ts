/* =========================================================
   ตรวจนับ: เทียบตัวเลขที่นับกับในระบบ + คิวผลตรวจนับที่รอส่ง (ตอนไม่มีเน็ต)
   โค้ดล้วน ไม่พึ่ง React/Supabase — `node scripts/test-count.mjs` import ตรงได้
   ========================================================= */

/** ตัวเลขที่กรอก: [ทั้งหมด, เสีย] เป็นข้อความ ("" = ยังไม่กรอก) */
export type Counted = [string, string]
export type CountState = 'none' | 'ok' | 'diff' | 'bad'

export interface CountStatus {
  state: CountState
  total: number
  broken: number
  /** ต่างจากระบบ (นับได้ − ในระบบ) */
  dTotal: number
  dBroken: number
}

export const isCounted = (c: Counted | undefined): c is Counted => !!c && (c[0] !== '' || c[1] !== '')

/** สถานะของการ์ด — sysTotal = ทั้งหมดในระบบ (ดี + เสีย), sysBroken = เสียในระบบ */
export function countStatus(sysTotal: number, sysBroken: number, c: Counted | undefined): CountStatus {
  if (!isCounted(c)) return { state: 'none', total: 0, broken: 0, dTotal: 0, dBroken: 0 }
  const total = Number(c[0]) || 0
  const broken = Number(c[1]) || 0
  const dTotal = total - sysTotal
  const dBroken = broken - sysBroken
  const state: CountState = broken > total ? 'bad' : !dTotal && !dBroken ? 'ok' : 'diff'
  return { state, total, broken, dTotal, dBroken }
}

/** เก็บเฉพาะจำนวนเต็ม: ตัดทศนิยมทิ้ง ("2.5" → "2" ไม่ใช่ "25"), ตัดอักษรอื่นและจุลภาค ("1,000" → "1000"), ไม่เกิน 7 หลัก */
export const digitsOnly = (s: string) => s.split('.')[0].replace(/\D/g, '').slice(0, 7)

/**
 * กด − / + : ถ้าช่องนี้ยังว่าง เริ่มจากตัวเลขในระบบ / ช่องคู่ที่ยังว่าง ใส่ตัวเลขในระบบให้ด้วย
 * k = 0 (ทั้งหมด) หรือ 1 (เสีย)
 */
export function stepCount(c: Counted | undefined, sys: [number, number], k: 0 | 1, d: number): Counted {
  const cur: Counted = c ? [c[0], c[1]] : ['', '']
  const base = cur[k] === '' ? sys[k] : Number(cur[k]) || 0
  cur[k] = String(Math.max(0, base + d))
  const o = k === 0 ? 1 : 0
  if (cur[o] === '') cur[o] = String(sys[o])
  return cur
}

export interface CountLine {
  item_id: string
  total: number
  broken: number
  /** ตัวเลขในระบบที่เห็นบนการ์ดตอนนับ (ทั้งหมด = ดี + เสีย, เสีย) — ระบบไม่รับถ้าตัวเลขเปลี่ยนไปแล้ว */
  seen_total?: number
  seen_broken?: number
}

/** แปลงตัวเลขที่กรอกเป็นบรรทัดที่ส่งให้ระบบ (เฉพาะการ์ดที่นับแล้ว ตามลำดับรายการ) */
export function countLines(
  itemIds: readonly string[],
  counts: Readonly<Record<string, Counted>>,
  /** ตัวเลขในระบบที่แสดงบนการ์ด: [ทั้งหมด, เสีย] */
  seen?: (itemId: string) => [number, number],
): CountLine[] {
  return itemIds
    .filter((id) => isCounted(counts[id]))
    .map((id) => {
      const c = counts[id]
      const line: CountLine = { item_id: id, total: Number(c[0]) || 0, broken: Number(c[1]) || 0 }
      if (seen) {
        const [t, b] = seen(id)
        line.seen_total = t
        line.seen_broken = b
      }
      return line
    })
}

/* ---------- คิวรอส่ง (เก็บใน localStorage) ---------- */

export interface PendingCount {
  client_ref: string
  user_id: string
  /** 'office' = ตรวจนับสำนักงาน (ค่าเริ่มต้น — รายการเก่าไม่มีช่องนี้) / 'school' = ตรวจนับโรงเรียน */
  kind?: 'office' | 'school'
  /** ตรวจนับโรงเรียน: โรงเรียนที่นับ (office_id = สำนักงานของโรงเรียน) */
  school_id?: string
  school_name?: string
  office_id: string
  office_name: string
  lines: CountLine[]
  note: string | null
  created_at: string
  /** ข้อความผิดพลาดจากระบบ (ส่งแล้วระบบไม่รับ) — ไม่ส่งซ้ำอัตโนมัติ */
  error?: string
}

/** ส่วนที่ใช้ของ Storage (ทดสอบด้วย object ธรรมดาได้) */
export interface KV {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const PENDING_KEY = 'stockhub.pendingCounts'

/** ชนิดของผลตรวจนับที่รอส่ง (รายการเก่า = สำนักงาน) */
export const pendingKind = (p: PendingCount): 'office' | 'school' => (p.kind === 'school' && p.school_id ? 'school' : 'office')
/** ชื่อที่นับ (ใช้แสดงในข้อความรอส่ง) */
export const pendingPlace = (p: PendingCount): string => (pendingKind(p) === 'school' ? (p.school_name ?? 'โรงเรียน') : p.office_name)

export function readPending(kv: KV): PendingCount[] {
  try {
    const v = JSON.parse(kv.getItem(PENDING_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? (v as PendingCount[]).filter((p) => p && typeof p.client_ref === 'string') : []
  } catch {
    return []
  }
}

function writePending(kv: KV, list: PendingCount[]) {
  if (list.length) kv.setItem(PENDING_KEY, JSON.stringify(list))
  else kv.removeItem(PENDING_KEY)
}

/** เพิ่มเข้าคิว (เลขอ้างอิงเดิม = แทนที่ของเดิม ไม่ซ้ำ) */
export function addPending(kv: KV, p: PendingCount): PendingCount[] {
  const list = readPending(kv).filter((x) => x.client_ref !== p.client_ref)
  list.push(p)
  writePending(kv, list)
  return list
}

export function removePending(kv: KV, clientRef: string): PendingCount[] {
  const list = readPending(kv).filter((x) => x.client_ref !== clientRef)
  writePending(kv, list)
  return list
}

export function markPendingError(kv: KV, clientRef: string, error: string | undefined): PendingCount[] {
  const list = readPending(kv).map((x) => (x.client_ref === clientRef ? { ...x, error } : x))
  writePending(kv, list)
  return list
}

export type SendResult = 'ok' | 'network' | { error: string; code?: string }

/** รหัสที่ระบบตอบเมื่อตัวเลขในสำนักงานไม่ตรงกับที่เห็นตอนนับ (มีคนบันทึกระหว่างนับ / ระหว่างรอส่ง) */
export const STALE_CODE = '40001'
export const STALE_QUEUED_MSG = 'ตัวเลขเปลี่ยนระหว่างรอส่ง — ต้องนับใหม่'


/**
 * ส่งผลที่รอส่งของผู้ใช้คนนี้ทีละรายการ (ใช้เลขอ้างอิงเดิม ระบบไม่บันทึกซ้ำ)
 * - สำเร็จ → ออกจากคิว / เน็ตหลุด → หยุด รอรอบหน้า / ระบบไม่รับ → เก็บข้อความไว้ ไม่ส่งซ้ำอัตโนมัติ
 */
export async function flushPending(
  kv: KV,
  userId: string,
  send: (p: PendingCount) => Promise<SendResult>,
): Promise<{ sent: PendingCount[]; failed: PendingCount[]; stoppedOffline: boolean }> {
  const sent: PendingCount[] = []
  const failed: PendingCount[] = []
  for (const p of readPending(kv)) {
    if (p.user_id !== userId || p.error) continue
    const r = await send(p)
    if (r === 'network') return { sent, failed, stoppedOffline: true }
    if (r === 'ok') {
      removePending(kv, p.client_ref)
      sent.push(p)
    } else {
      // ตัวเลขเปลี่ยนระหว่างรอส่ง → ส่งซ้ำไม่ได้ ต้องนับใหม่
      const msg = r.code === STALE_CODE ? STALE_QUEUED_MSG : r.error
      markPendingError(kv, p.client_ref, msg)
      failed.push({ ...p, error: msg })
    }
  }
  return { sent, failed, stoppedOffline: false }
}
