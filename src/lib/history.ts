/* =========================================================
   ประวัติ / ภาพรวม: แปลงการบันทึก (movements) เป็นข้อความภาษาไทย + ไฟล์ CSV สำหรับ Excel
   โค้ดล้วน ไม่พึ่ง React/Supabase — `node scripts/test-history.mjs` import ตรงได้
   (ห้ามใช้ไวยากรณ์เฉพาะ TS ที่ Node ตัดทิ้งไม่ได้ เช่น enum)
   ========================================================= */

export type MovementKind =
  | 'transfer'
  | 'give_school'
  | 'replace_broken'
  | 'test_out'
  | 'test_return'
  | 'count'
  | 'receive'
  | 'adjust'

/** ประเภทที่ใช้ในตัวกรอง (หุ่นกลับแยกเป็น ครบ / ไม่ครบ) */
export type TypeKey =
  | 'transfer'
  | 'give_school'
  | 'replace_broken'
  | 'test_out'
  | 'test_return_ok'
  | 'test_return_bad'
  | 'count'
  | 'count_school'
  | 'receive'
  | 'adjust'

export interface MoveLine {
  item_id: string
  qty: number
  broken_qty: number
  lost_qty: number
}

export interface MoveRow {
  id: number
  kind: MovementKind
  from_office_id: string | null
  to_office_id: string | null
  school_id: string | null
  trip_id: string | null
  note: string | null
  created_by: string
  created_at: string
  /** ชื่อโรงเรียน (ดึงมาพร้อมกัน) */
  school_name?: string | null
  lines: MoveLine[]
}

export interface ItemName {
  name: string
  unit: string
}

/** ชื่อที่ใช้แปลงรหัสเป็นข้อความ */
export interface Names {
  items: Map<string, ItemName>
  offices: Map<string, string>
  people: Map<string, string>
}

export type Tone = 'b-info' | 'b-orange' | 'b-danger' | 'b-warn' | 'b-ok' | 'b-muted' | 'b-outline'

export const TYPE_INFO: Record<TypeKey, { label: string; tone: Tone }> = {
  transfer: { label: 'โอนของ', tone: 'b-info' },
  give_school: { label: 'ให้โรงเรียน', tone: 'b-orange' },
  replace_broken: { label: 'เปลี่ยนหุ่นเสีย', tone: 'b-danger' },
  test_out: { label: 'ออกไปทดสอบ', tone: 'b-warn' },
  test_return_ok: { label: 'หุ่นกลับครบ', tone: 'b-ok' },
  test_return_bad: { label: 'กลับไม่ครบ', tone: 'b-danger' },
  count: { label: 'ตรวจนับ', tone: 'b-muted' },
  count_school: { label: 'ตรวจนับโรงเรียน', tone: 'b-muted' },
  receive: { label: 'รับของเข้า', tone: 'b-info' },
  adjust: { label: 'แก้ตัวเลข', tone: 'b-outline' },
}

/** ตัวเลือกในช่อง "ประเภท" (เรียงตามแบบ) — ไม่มี "แก้รายการอุปกรณ์" เพราะยังไม่มีตารางเก็บประวัติการแก้อุปกรณ์ */
export const TYPE_OPTIONS: TypeKey[] = [
  'transfer',
  'give_school',
  'replace_broken',
  'test_out',
  'test_return_ok',
  'test_return_bad',
  'count',
  'count_school',
]

/** กลับไม่ครบ = มีเสียหรือหายอย่างน้อย 1 บรรทัด */
export const hasLoss = (lines: MoveLine[]) => lines.some((l) => (l.broken_qty ?? 0) > 0 || (l.lost_qty ?? 0) > 0)

/** ตรวจนับโรงเรียน = บันทึกตรวจนับที่ผูกกับโรงเรียน และไม่ผูกสำนักงาน */
export const isSchoolCount = (m: { kind: MovementKind; school_id?: string | null; from_office_id?: string | null; to_office_id?: string | null }) =>
  m.kind === 'count' && !!m.school_id && !m.from_office_id && !m.to_office_id

export function typeKeyOf(m: {
  kind: MovementKind
  lines: MoveLine[]
  school_id?: string | null
  from_office_id?: string | null
  to_office_id?: string | null
}): TypeKey {
  if (m.kind === 'test_return') return hasLoss(m.lines) ? 'test_return_bad' : 'test_return_ok'
  if (isSchoolCount(m)) return 'count_school'
  return m.kind
}

export const isTypeKey = (v: string): v is TypeKey => Object.prototype.hasOwnProperty.call(TYPE_INFO, v)

/** "สำนักงานขอนแก่น" → "ขอนแก่น" (ใช้ในตารางให้สั้น) */
export const shortOffice = (name: string) => name.replace(/^สำนักงาน\s*/, '') || name

/** +1 / −1 (ใช้เครื่องหมายลบแบบตัวพิมพ์ ให้อ่านง่าย) */
export const signed = (n: number) => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0')

const num = (n: number) => n.toLocaleString('th-TH')

function itemOf(names: Names, id: string): ItemName {
  return names.items.get(id) ?? { name: 'รายการที่ถูกลบ', unit: '' }
}
const officeOf = (names: Names, id: string | null) => (id ? shortOffice(names.offices.get(id) ?? id) : '')
const schoolOf = (m: MoveRow) => m.school_name || (m.school_id ? 'โรงเรียน (ไม่พบชื่อ)' : '')

/** "หุ่น Botley 1 ตัว, สนาม 2 แผ่น" */
function qtyList(names: Names, lines: MoveLine[]): string {
  if (!lines.length) return 'ไม่มีรายการ'
  return lines
    .map((l) => {
      const it = itemOf(names, l.item_id)
      return `${it.name} ${num(l.qty)}${it.unit ? ' ' + it.unit : ''}`
    })
    .join(', ')
}

/** รายละเอียดภาษาไทยของการบันทึก 1 ครั้ง */
export function describeMovement(m: MoveRow, names: Names): string {
  const from = officeOf(names, m.from_office_id)
  const to = officeOf(names, m.to_office_id)
  switch (m.kind) {
    case 'transfer':
      return `โอน ${qtyList(names, m.lines)} ${from} → ${to}`
    case 'give_school':
      return `ให้ ${qtyList(names, m.lines)} → ${schoolOf(m)}`
    case 'replace_broken': {
      const l = m.lines[0]
      if (!l) return 'เปลี่ยนหุ่นเสีย'
      const what = l.broken_qty > 0 ? 'เอาตัวเสียกลับมาซ่อม' : l.lost_qty > 0 ? 'ตัวเสียตัดออกจากระบบ' : ''
      return `เปลี่ยน ${qtyList(names, m.lines)}${what ? ' · ' + what : ''}`
    }
    case 'test_out':
      return `พาไป ${qtyList(names, m.lines)}`
    case 'test_return': {
      let g = 0
      let b = 0
      let x = 0
      for (const l of m.lines) {
        b += l.broken_qty
        x += l.lost_qty
        g += l.qty - l.broken_qty
      }
      const head = ['กลับ: ดี ' + num(g), b ? 'เสีย ' + num(b) : '', x ? 'หาย ' + num(x) : ''].filter(Boolean).join(' ')
      const bad = m.lines
        .filter((l) => l.broken_qty > 0 || l.lost_qty > 0)
        .map((l) => {
          const parts = [l.broken_qty ? 'เสีย ' + num(l.broken_qty) : '', l.lost_qty ? 'หาย ' + num(l.lost_qty) : '']
          return `${itemOf(names, l.item_id).name} ${parts.filter(Boolean).join(' ')}`
        })
      return bad.length ? `${head} (${bad.join(', ')})` : head
    }
    case 'count':
    case 'adjust': {
      const head = isSchoolCount(m) ? `ตรวจนับโรงเรียน ${schoolOf(m)}` : m.kind === 'count' ? 'ตรวจนับ' : 'แก้ตัวเลข'
      const parts = m.lines
        .filter((l) => l.qty || l.broken_qty)
        .map((l) => {
          const p = [l.qty ? 'ทั้งหมด ' + signed(l.qty) : '', l.broken_qty ? 'เสีย ' + signed(l.broken_qty) : '']
          return `${itemOf(names, l.item_id).name} ${p.filter(Boolean).join(' ')}`
        })
      return parts.length ? `${head}: ${parts.join(', ')}` : `${head}: ตรงกับระบบทุกรายการ`
    }
    case 'receive':
      return `รับเข้า ${qtyList(names, m.lines)}`
    default:
      return qtyList(names, m.lines)
  }
}

/** คอลัมน์ "สำนักงาน / ปลายทาง" */
export function routeText(m: MoveRow, names: Names): string {
  const from = officeOf(names, m.from_office_id)
  const to = officeOf(names, m.to_office_id)
  const school = schoolOf(m)
  switch (m.kind) {
    case 'transfer':
      return `${from} → ${to}`
    case 'give_school':
    case 'test_out':
      return `${from} → ${school}`
    case 'replace_broken':
      return `${from} ↔ ${school}`
    case 'test_return':
      return `${school} → ${to}`
    default:
      return to || from || school || '—'
  }
}

/** ต้นทาง / ปลายทาง แยกช่อง (ใช้ในไฟล์ Excel) */
export function fromTo(m: MoveRow, names: Names): [string, string] {
  const from = m.from_office_id ? (names.offices.get(m.from_office_id) ?? m.from_office_id) : ''
  const to = m.to_office_id ? (names.offices.get(m.to_office_id) ?? m.to_office_id) : ''
  const school = schoolOf(m)
  switch (m.kind) {
    case 'test_return':
      return [school, to]
    case 'give_school':
    case 'replace_broken':
    case 'test_out':
      return [from, school]
    case 'count':
    case 'receive':
    case 'adjust':
      return ['', to || from || school]
    default:
      return [from, to || school]
  }
}

/* ---------- วันที่ ---------- */
const pad = (n: number) => String(n).padStart(2, '0')

/** YYYY-MM-DD ตามเวลาเครื่อง */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return isoDay(d)
}
/** ช่วงเวลาสำหรับค้นในฐานข้อมูล: ตั้งแต่ 00:00 ของวันแรก ถึงก่อน 00:00 ของวันถัดจากวันสุดท้าย (เวลาเครื่อง) */
export function dayRange(from: string, to: string): { start: string; end: string } {
  return {
    start: new Date(from + 'T00:00:00').toISOString(),
    end: new Date(addDays(to, 1) + 'T00:00:00').toISOString(),
  }
}
/** "2026-12-08 09:12" (เวลาเครื่อง) — Excel อ่านเป็นวันเวลาได้ */
export function localDateTime(iso: string): string {
  const d = new Date(iso)
  return `${isoDay(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** เลยวันที่ควรกลับมากี่วัน (0 = ยังไม่เลย) */
export function overdueDays(expected: string | null, today: string): number {
  if (!expected) return 0
  const d = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(expected + 'T00:00:00Z')) / 86400000)
  return d > 0 ? d : 0
}

/* ---------- ค้นหา ---------- */
/** ตัดอักขระที่มีความหมายพิเศษในตัวกรองของฐานข้อมูล (, ( ) * % " \ :) */
export function cleanSearch(q: string): string {
  return q.replace(/[,()*%"\\:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
}

/* ---------- CSV สำหรับ Excel ---------- */
/**
 * 1 ช่องของ CSV: ข้อความที่ขึ้นต้นด้วย = + - @ (หรือ tab / ขึ้นบรรทัด) ใส่ ' นำหน้า กัน Excel มองเป็นสูตร
 * ตัวเลขจริง (number) ไม่ต้องใส่ ' — ระบบสร้างเอง ไม่ใช่ข้อความที่ผู้ใช้พิมพ์
 */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  let s = v
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

/** ทั้งไฟล์: ขึ้นต้นด้วย BOM ให้ Excel อ่านภาษาไทยถูก, ขึ้นบรรทัดแบบ \r\n */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export const CSV_HEADER = [
  'วันเวลา',
  'ประเภท',
  'จาก',
  'ถึง (สำนักงาน / โรงเรียน)',
  'รายการ',
  'จำนวน',
  'เสีย',
  'หาย',
  'หมายเหตุ',
  'ใครบันทึก',
]

/** 1 แถวต่อ 1 บรรทัดรายการ (การบันทึกที่ไม่มีรายการ เช่น ตรวจนับแล้วตรงทุกอย่าง = 1 แถวว่างรายการ) */
export function csvRows(moves: MoveRow[], names: Names): (string | number | null)[][] {
  const out: (string | number | null)[][] = [CSV_HEADER]
  for (const m of moves) {
    const head = [localDateTime(m.created_at), TYPE_INFO[typeKeyOf(m)].label, ...fromTo(m, names)]
    const tail = [m.note ?? '', names.people.get(m.created_by) ?? '']
    if (!m.lines.length) {
      out.push([...head, '', null, null, null, ...tail])
      continue
    }
    for (const l of m.lines) {
      out.push([...head, itemOf(names, l.item_id).name, l.qty, l.broken_qty, l.lost_qty, ...tail])
    }
  }
  return out
}

export const csvFileName = (d: Date) => `stockrobotics-history-${isoDay(d).replace(/-/g, '')}.csv`
