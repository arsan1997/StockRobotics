import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import { cleanSearch, dayRange, type ItemName, type MoveLine, type MoveRow, type MovementKind, type Names, type TypeKey } from '../../lib/history'

export const PAGE_SIZE = 12
const EXPORT_PAGE = 1000
const EXPORT_MAX = 50000

export interface Office {
  id: string
  name: string
  active: boolean
}

export interface Lookups {
  offices: Office[]
  names: Names
}

export interface Filters {
  from: string
  to: string
  office: string
  type: '' | TypeKey
  q: string
}

function client() {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  return supabase
}
function fail(e: PostgrestError | null): void {
  if (e) throw e
}

/** ชื่อสำนักงาน / อุปกรณ์ / คน (รวมที่ถูกซ่อนแล้ว เพราะประวัติเก่าอาจอ้างถึง) */
export async function loadLookups(): Promise<Lookups> {
  const sb = client()
  const [o, i, p] = await Promise.all([
    sb.from('offices').select('id, name, active').order('name').order('id'),
    sb.from('items').select('id, name, unit').order('sort_order').order('name').range(0, 4999),
    sb.from('profiles').select('id, display_name').range(0, 4999),
  ])
  fail(o.error)
  fail(i.error)
  fail(p.error)
  const offices = (o.data ?? []) as Office[]
  return {
    offices,
    names: {
      offices: new Map(offices.map((x) => [x.id, x.name])),
      items: new Map(((i.data ?? []) as (ItemName & { id: string })[]).map((x) => [x.id, { name: x.name, unit: x.unit }])),
      people: new Map(((p.data ?? []) as { id: string; display_name: string }[]).map((x) => [x.id, x.display_name])),
    },
  }
}

const SELECT =
  'id, kind, from_office_id, to_office_id, school_id, trip_id, note, created_by, created_at, schools(name), lines:movement_lines(item_id, qty, broken_qty, lost_qty)'

interface RawRow {
  id: number
  kind: MovementKind
  from_office_id: string | null
  to_office_id: string | null
  school_id: string | null
  trip_id: string | null
  note: string | null
  created_by: string
  created_at: string
  schools: { name: string } | null
  lines: MoveLine[] | null
}

const toRow = (r: RawRow): MoveRow => ({
  id: r.id,
  kind: r.kind,
  from_office_id: r.from_office_id,
  to_office_id: r.to_office_id,
  school_id: r.school_id,
  trip_id: r.trip_id,
  note: r.note,
  created_by: r.created_by,
  created_at: r.created_at,
  school_name: r.schools?.name ?? null,
  lines: (r.lines ?? []).slice().sort((a, b) => (a.item_id < b.item_id ? -1 : a.item_id > b.item_id ? 1 : 0)),
})

const q = (v: string) => `"${v.replace(/["\\]/g, '')}"` // ค่าในตัวกรองแบบ or ต้องใส่เครื่องหมายคำพูด

/**
 * ค้นหาฝั่งเซิร์ฟเวอร์ (ครอบคลุมทุกหน้า ไม่ใช่แค่หน้าที่เปิดอยู่):
 * หมายเหตุ (ilike) + คนบันทึก/สำนักงาน (เทียบชื่อในเครื่อง) + โรงเรียน (ค้นชื่อในฐานข้อมูล)
 * + อุปกรณ์ (หาเลขการบันทึกที่มีอุปกรณ์นั้น ไม่เกิน 300 ครั้งล่าสุดในช่วงวันที่)
 */
async function searchClause(term: string, lk: Lookups, range: { start: string; end: string }): Promise<string> {
  const sb = client()
  const t = term.toLocaleLowerCase('th')
  const has = (s: string) => s.toLocaleLowerCase('th').includes(t)
  const parts = [`note.ilike.*${term}*`]

  const people = [...lk.names.people].filter(([, n]) => has(n)).map(([id]) => id)
  if (people.length) parts.push(`created_by.in.(${people.slice(0, 200).join(',')})`)

  const offices = lk.offices.filter((o) => has(o.name)).map((o) => q(o.id))
  if (offices.length) parts.push(`from_office_id.in.(${offices.join(',')})`, `to_office_id.in.(${offices.join(',')})`)

  const items = [...lk.names.items].filter(([, it]) => has(it.name)).map(([id]) => id)
  const [s, l] = await Promise.all([
    sb.from('schools').select('id').ilike('name', `%${term}%`).limit(100),
    items.length
      ? sb
          .from('movement_lines')
          .select('movement_id, movements!inner(created_at)')
          .in('item_id', items.slice(0, 200))
          .gte('movements.created_at', range.start)
          .lt('movements.created_at', range.end)
          .order('movement_id', { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] as { movement_id: number }[], error: null }),
  ])
  fail(s.error)
  fail(l.error)
  const schools = ((s.data ?? []) as { id: string }[]).map((x) => x.id)
  if (schools.length) parts.push(`school_id.in.(${schools.join(',')})`)
  const moves = [...new Set(((l.data ?? []) as { movement_id: number }[]).map((x) => x.movement_id))]
  if (moves.length) parts.push(`id.in.(${moves.join(',')})`)
  return parts.join(',')
}

interface Prepared {
  range: { start: string; end: string }
  search: string | null
}
async function prepare(f: Filters, lk: Lookups): Promise<Prepared> {
  const range = dayRange(f.from, f.to)
  const term = cleanSearch(f.q)
  return { range, search: term ? await searchClause(term, lk, range) : null }
}

/** สร้างคำค้นตามตัวกรอง (ใช้ทั้งหน้าตารางและไฟล์ Excel) */
function buildQuery(f: Filters, { range, search }: Prepared, withCount: boolean) {
  const sb = client()

  const isReturn = f.type === 'test_return_ok' || f.type === 'test_return_bad'
  // หุ่นกลับครบ/ไม่ครบ: ดูจากบรรทัดที่มีเสียหรือหาย (ฝังตาราง movement_lines อีกชุดชื่อ bad)
  const select = isReturn
    ? SELECT + (f.type === 'test_return_bad' ? ', bad:movement_lines!inner(id)' : ', bad:movement_lines(id)')
    : SELECT
  let query = sb
    .from('movements')
    .select(select, withCount ? { count: 'exact' } : undefined)
    .gte('created_at', range.start)
    .lt('created_at', range.end)

  if (f.type) {
    const kind: MovementKind = isReturn ? 'test_return' : f.type === 'count_school' ? 'count' : (f.type as MovementKind)
    query = query.eq('kind', kind)
    // ตรวจนับสำนักงาน / ตรวจนับโรงเรียน แยกกันด้วยโรงเรียนที่ผูกไว้
    if (f.type === 'count') query = query.is('school_id', null)
    if (f.type === 'count_school') query = query.not('school_id', 'is', null)
  }
  if (isReturn) {
    query = query.or('broken_qty.gt.0,lost_qty.gt.0', { referencedTable: 'bad' })
    if (f.type === 'test_return_ok') query = query.is('bad', null)
  }

  const officeOr = f.office ? `from_office_id.eq.${q(f.office)},to_office_id.eq.${q(f.office)}` : null
  if (officeOr && search) query = query.or(`and(or(${officeOr}),or(${search}))`)
  else if (officeOr || search) query = query.or((officeOr ?? search)!)

  return query.order('created_at', { ascending: false }).order('id', { ascending: false })
}

export async function loadPage(f: Filters, lk: Lookups, page: number): Promise<{ rows: MoveRow[]; total: number }> {
  const from = page * PAGE_SIZE
  const { data, error, count } = await buildQuery(f, await prepare(f, lk), true).range(from, from + PAGE_SIZE - 1)
  fail(error)
  return { rows: ((data ?? []) as unknown as RawRow[]).map(toRow), total: count ?? 0 }
}

/** ทุกแถวที่ตรงตัวกรอง (ดึงทีละ 1000) — onProgress บอกจำนวนที่ได้แล้ว */
export async function loadAll(f: Filters, lk: Lookups, onProgress?: (n: number) => void): Promise<MoveRow[]> {
  const out: MoveRow[] = []
  const prep = await prepare(f, lk)
  for (let from = 0; from < EXPORT_MAX; from += EXPORT_PAGE) {
    const { data, error } = await buildQuery(f, prep, false).range(from, from + EXPORT_PAGE - 1)
    fail(error)
    const rows = ((data ?? []) as unknown as RawRow[]).map(toRow)
    out.push(...rows)
    onProgress?.(out.length)
    if (rows.length < EXPORT_PAGE) break
  }
  return out
}

export function errorText(e: unknown): string {
  const err = e as { message?: string; code?: string } | null
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'ไม่มีอินเทอร์เน็ต'
  if (err?.message) console.warn('[history]', err.message)
  return 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง'
}
