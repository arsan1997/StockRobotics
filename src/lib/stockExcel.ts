// สร้างเนื้อหาไฟล์ Excel สต็อกรวม (คำนวณล้วน ไม่แตะฐานข้อมูล/หน้าจอ — ทดสอบได้ด้วย node scripts/test-stock-excel.mjs)
// ชีต: สรุปรวม → สำนักงานละ 1 ชีต → โรงเรียน
import type { CellObject, Row, Sheet } from 'write-excel-file/universal-single-thread'
import { shortOffice } from './format.ts'
import { groupItems } from './kit.ts'
import type { Group, Item, KitLine, Office, OfficeStock, School, SchoolStock } from './types'

export interface StockExcelInput {
  groups: Group[]
  items: Item[]
  lines: KitLine[]
  offices: Office[]
  schools: School[]
  officeStock: OfficeStock[]
  schoolStock: SchoolStock[]
  /** เวลาที่กดดาวน์โหลด */
  downloadedAt: Date
  /** เวลาที่ดึงตัวเลขจากฐานข้อมูลจริง */
  loadedAt: Date
  /** false = ดึงล่าสุดไม่ได้ ใช้ข้อมูลที่โหลดไว้ก่อนหน้า */
  fresh: boolean
}

export interface StockSheet {
  sheet: string
  data: Row[]
  columns: { width: number }[]
  stickyRowsCount: number
  stickyColumnsCount: number
}
// ให้ TypeScript ตรวจว่ารูปแบบตรงกับที่ไลบรารีรับ
export type StockWorkbook = (StockSheet & Sheet<Blob>)[]

export const SUMMARY_SHEET = 'สรุปรวม'
export const SCHOOL_SHEET = 'โรงเรียน'
const HIDDEN = ' (ซ่อนแล้ว)'
const CLOSED = ' (ปิดแล้ว)'
const TZ = 'Asia/Bangkok'

const thaiDate = (d: Date, month: 'short' | 'long' = 'long') =>
  d.toLocaleDateString('th-TH', { timeZone: TZ, day: 'numeric', month, year: 'numeric' })
const thaiDateTime = (d: Date) =>
  `${thaiDate(d)} ${d.toLocaleTimeString('th-TH', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })} น.`

/** ชื่อไฟล์ใช้วันที่ของตัวเลขในไฟล์ (ไม่ใช่วันที่กด ถ้าเป็นข้อมูลเก่า) */
export const stockFileName = (loadedAt: Date) =>
  `สต็อกหุ่นยนต์-${loadedAt.toLocaleDateString('en-CA', { timeZone: TZ })}.xlsx`

// ---------- ช่องในตาราง ----------
type Style = Omit<CellObject, 'value' | 'type'>
/** ข้อความ: ระบุชนิดเป็นข้อความเสมอ จึงไม่กลายเป็นสูตร แม้ขึ้นต้นด้วย = + - @ */
const text = (value: string, style: Style = {}) => ({ alignVertical: 'top', ...style, value, type: String }) as CellObject
const num = (value: number, style: Style = {}) => ({ alignVertical: 'top', ...style, value, type: Number, format: '#,##0' }) as CellObject

const HEAD: Style = {
  fontWeight: 'bold', backgroundColor: '#E9EDF7', wrap: true, alignVertical: 'center',
  bottomBorderStyle: 'thin', bottomBorderColor: '#3F5AA8',
}
const HEAD_NUM: Style = { ...HEAD, align: 'right' }
const TOTAL: Style = { fontWeight: 'bold', backgroundColor: '#F1F2F4' }
const MUTED: Style = { textColor: '#6B7280' }
/** ชื่อยาวขึ้นบรรทัดใหม่ในช่อง (คอลัมน์ที่ตรึงต้องแคบพอให้เลื่อนดูบนมือถือได้) */
const WRAP: Style = { wrap: true }

// ---------- ชื่อชีต ----------
const key = (s: string) => s.normalize('NFC').toLowerCase()

/** ตัดความยาวโดยไม่ตัดกลางสระ/วรรณยุกต์ */
function cut(s: string, max: number) {
  if (s.length <= max) return s
  let out = ''
  for (const { segment } of new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(s)) {
    if (out.length + segment.length > max) break
    out += segment
  }
  return out
}
const trimEdge = (s: string) => s.replace(/^['\s]+|['\s]+$/g, '')

/** ชื่อชีตตามกฎ Excel: ห้าม []:*?/\ · ไม่เกิน 31 ตัว · ไม่ขึ้นต้น/ลงท้ายด้วย ' · ไม่ซ้ำ (ไม่สนตัวพิมพ์) — เพิ่มชื่อลง used ให้ด้วย */
export function sheetName(name: string, used: Set<string>, suffix = ''): string {
  // eslint-disable-next-line no-control-regex
  const base = trimEdge(name.replace(/[[\]:*?/\\\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ')) || 'สำนักงาน'
  for (let n = 1; ; n++) {
    const tail = suffix + (n > 1 ? ` (${n})` : '')
    const s = trimEdge(cut(base, 31 - tail.length)) + tail
    if (!used.has(key(s))) {
      used.add(key(s))
      return s
    }
  }
}

// ---------- สร้างทั้งไฟล์ ----------
export function buildStockWorkbook(inp: StockExcelInput): StockWorkbook {
  const { groups, items, lines, schools } = inp
  const stock = new Map(inp.officeStock.map((s) => [`${s.office_id}|${s.item_id}`, s]))
  const qty = (o: string, i: string) => stock.get(`${o}|${i}`)?.qty ?? 0
  const out = (o: string, i: string) => stock.get(`${o}|${i}`)?.out_qty ?? 0
  const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0)

  // สำนักงานที่ปิดแล้วแต่ยังมีของ ต้องแสดงด้วย ไม่งั้นยอดรวมไม่ตรง (ต่อท้ายสำนักงานที่ใช้อยู่)
  const holding = new Set(inp.officeStock.filter((s) => s.qty || s.out_qty).map((s) => s.office_id))
  const offices = [...inp.offices.filter((o) => o.active), ...inp.offices.filter((o) => !o.active && holding.has(o.id))]
  const label = (o: Office) => o.name + (o.active ? '' : CLOSED)

  /** ของแต่ละชนิดหุ่น: หุ่น → อุปกรณ์ → ของที่ซ่อนแล้วแต่ยังมียอด (แยกไว้ ไม่นับในรวมหุ่น) */
  const sections = (hasStock: (itemId: string) => boolean) =>
    groups.map((g) => ({
      g,
      ...groupItems(items, lines, g.key),
      hidden: items.filter((i) => i.group_key === g.key && !i.active && hasStock(i.id)),
    }))

  const when = `ดาวน์โหลดเมื่อ ${thaiDateTime(inp.downloadedAt)} · ข้อมูล ณ ${thaiDateTime(inp.loadedAt)}${
    inp.fresh ? '' : ' (ตอนดาวน์โหลดดึงข้อมูลล่าสุดไม่ได้ ตัวเลขอาจเปลี่ยนไปแล้ว)'}`
  const whenRow: Row = [text(when, inp.fresh ? MUTED : { textColor: '#C2410C', fontWeight: 'bold' })]
  const title = (s: string): Row => [text(s, { fontWeight: 'bold', fontSize: 14 })]

  /** ตารางรายการของ: values = ตัวเลขแต่ละคอลัมน์ของรายการนั้น */
  const itemRows = (hasStock: (id: string) => boolean, values: (id: string) => number[]): Row[] => {
    const rows: Row[] = []
    const add = (list: Item[]) => {
      const each = list.map((i) => values(i.id))
      return values('').map((_, c) => sum(each, (v) => v[c]))
    }
    const allRobots: Item[] = []
    for (const { g, robots, acc, hidden } of sections(hasStock)) {
      const line = (i: Item, mark = ''): Row => {
        const st = mark ? MUTED : {}
        return [text(g.name, { ...st, ...WRAP }), text(i.name + mark, { ...st, ...WRAP }), text(i.unit, st), ...values(i.id).map((v) => num(v, st))]
      }
      rows.push(...robots.map((i) => line(i)))
      rows.push([text(g.name, TOTAL), text('รวมหุ่น', TOTAL), text('ตัว', TOTAL), ...add(robots).map((v) => num(v, TOTAL))])
      rows.push(...acc.map((i) => line(i)), ...hidden.map((i) => line(i, HIDDEN)))
      allRobots.push(...robots)
    }
    rows.push([text('ทุกชนิด', TOTAL), text('รวมหุ่นทั้งหมด', TOTAL), text('ตัว', TOTAL), ...add(allRobots).map((v) => num(v, TOTAL))])
    return rows
  }
  const itemHead = ['ชนิดหุ่น', 'รายการ', 'หน่วย'].map((s) => text(s, HEAD))
  const itemCols = [{ width: 11 }, { width: 23 }, { width: 8 }]

  // 1) สรุปรวม
  const anyStock = (id: string) => offices.some((o) => qty(o.id, id) || out(o.id, id))
  const summary: StockSheet = {
    sheet: SUMMARY_SHEET,
    data: [
      title('สต็อกหุ่นยนต์ — สรุปรวมทุกสำนักงาน'),
      whenRow,
      [text('ช่องของแต่ละสำนักงาน = อยู่ที่สำนักงาน + ไปทดสอบอยู่ · ไม่รวมของที่โรงเรียน (ดูชีต "โรงเรียน")', MUTED)],
      [
        ...itemHead,
        ...['อยู่ที่สำนักงาน', 'ไปทดสอบอยู่', 'รวมทั้งหมด'].map((s) => text(s, HEAD_NUM)),
        ...offices.map((o) => text(label(o), HEAD_NUM)),
      ],
      ...itemRows(anyStock, (id) => {
        const q = sum(offices, (o) => qty(o.id, id))
        const t = sum(offices, (o) => out(o.id, id))
        return [q, t, q + t, ...offices.map((o) => qty(o.id, id) + out(o.id, id))]
      }),
    ],
    columns: [...itemCols, { width: 15 }, { width: 14 }, { width: 13 }, ...offices.map(() => ({ width: 18 }))],
    stickyRowsCount: 4,
    stickyColumnsCount: 2,
  }

  // 2) สำนักงานละ 1 ชีต ("History" เป็นชื่อที่ Excel สงวนไว้)
  const used = new Set([SUMMARY_SHEET, SCHOOL_SHEET, 'History'].map(key))
  const officeSheets = offices.map((o): StockSheet => ({
    sheet: sheetName(o.name, used, o.active ? '' : CLOSED),
    data: [
      title(label(o)),
      whenRow,
      [...itemHead, ...['อยู่ที่สำนักงาน', 'ไปทดสอบอยู่', 'รวม'].map((s) => text(s, HEAD_NUM))],
      ...itemRows(
        (id) => !!(qty(o.id, id) || out(o.id, id)),
        (id) => [qty(o.id, id), out(o.id, id), qty(o.id, id) + out(o.id, id)],
      ),
    ],
    columns: [...itemCols, { width: 15 }, { width: 14 }, { width: 12 }],
    stickyRowsCount: 3,
    stickyColumnsCount: 0,
  }))

  // 3) โรงเรียน
  const atSchool = new Map(inp.schoolStock.map((s) => [`${s.school_id}|${s.item_id}`, s.qty]))
  const holdingSchools = new Set(inp.schoolStock.filter((s) => s.qty).map((s) => s.school_id))
  const heldItems = new Set(inp.schoolStock.filter((s) => s.qty).map((s) => s.item_id))
  const cols = sections((id) => heldItems.has(id))
    .map(({ g, robots, acc, hidden }) => ({ g, its: [...robots, ...acc, ...hidden] }))
    .filter((c) => c.its.length)
  const officeOrder = new Map(
    [...inp.offices.filter((o) => o.active), ...inp.offices.filter((o) => !o.active)].map((o, idx) => [o.id, { idx, name: label(o) }]),
  )
  const officeOf = (s: School) => officeOrder.get(s.office_id ?? '') ?? { idx: Infinity, name: 'ไม่ระบุสำนักงาน' }
  const schoolRows = schools
    .filter((s) => s.active || holdingSchools.has(s.id))
    .map((s) => ({ s, o: officeOf(s) }))
    .sort((a, b) => (a.o.idx === b.o.idx ? a.s.name.localeCompare(b.s.name, 'th', { numeric: true }) : a.o.idx < b.o.idx ? -1 : 1))
    .map(({ s, o }): Row => {
      const at = s.robots_recorded_at
      return [
        text(shortOffice(o.name), WRAP),
        text(s.name + (s.active ? '' : ' (ไม่ใช้งานแล้ว)'), WRAP),
        // "ยังไม่ได้บันทึก" ≠ 0 → เว้นช่องตัวเลขว่าง (ใช้เกณฑ์เดียวกับหน้าโรงเรียน)
        at ? text(`บันทึกแล้ว ${thaiDate(new Date(at), 'short')}`) : text('ยังไม่ได้บันทึก', { textColor: '#C2410C' }),
        ...cols.flatMap((c) => c.its.map((i) => (at ? num(atSchool.get(`${s.id}|${i.id}`) ?? 0) : null))),
      ]
    })
  const school: StockSheet = {
    sheet: SCHOOL_SHEET,
    data: [
      title('ของที่โรงเรียนมี'),
      whenRow,
      [text('ของในชีตนี้ไม่รวมอยู่ในยอดของชีต "สรุปรวม" · ช่องว่าง = ยังไม่ได้บันทึก (ไม่ใช่ 0)', MUTED)],
      [
        ...[0, 1, 2].map(() => text('', { backgroundColor: '#E9EDF7' })),
        // ชื่อชนิดหุ่นคร่อมคอลัมน์ของชนิดนั้น
        ...cols.flatMap((c) => c.its.map((_, i) =>
          i ? null : text(c.g.name, { ...HEAD, align: 'center', ...(c.its.length > 1 ? { columnSpan: c.its.length } : {}) }))),
      ],
      [
        ...['สำนักงาน', 'โรงเรียน', 'สถานะ / วันที่บันทึก'].map((s) => text(s, HEAD)),
        ...cols.flatMap((c) => c.its.map((i) => text(`${i.name}${i.active ? '' : HIDDEN} (${i.unit})`, HEAD_NUM))),
      ],
      ...schoolRows,
    ],
    columns: [{ width: 13 }, { width: 22 }, { width: 24 }, ...cols.flatMap((c) => c.its.map(() => ({ width: 16 })))],
    stickyRowsCount: 5,
    stickyColumnsCount: 2,
  }

  return [summary, ...officeSheets, school]
}
