import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { ItemName, MoveLine, MoveRow, MovementKind, Names } from '../../lib/history'

export interface Office {
  id: string
  name: string
}
export interface Item {
  id: string
  name: string
  unit: string
  kind: 'loan' | 'give'
  /** ชื่อไฟล์รูปหุ่นใน /robots (ถ้ารายการนี้คือตัวหุ่น) */
  icon: string | null
}
export interface Stock {
  good: number
  broken: number
  testing: number
}
export interface Trip {
  id: string
  school_name: string
  office_id: string
  out_at: string | null
  expected_return_date: string | null
  by: string
  items: { item_id: string; taken: number }[]
}
export interface SchoolHold {
  school_id: string
  school_name: string
  office_id: string | null
  items: { item_id: string; qty: number }[]
}
export interface OverviewData {
  offices: Office[]
  /** อุปกรณ์หุ่นยนต์ที่ใช้งานอยู่ (เรียงตามลำดับที่แอดมินตั้ง) */
  items: Item[]
  /** office_id → item_id → ตัวเลข */
  stock: Map<string, Map<string, Stock>>
  trips: Trip[]
  schools: SchoolHold[]
  names: Names
  loadedAt: Date
}

function client() {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  return supabase
}
function fail(e: PostgrestError | null): void {
  if (e) throw e
}

interface RawItem extends ItemName {
  id: string
  kind: 'loan' | 'give'
  project: string
  active: boolean
}

export async function loadOverview(): Promise<OverviewData> {
  const sb = client()
  const [o, i, s, t, ss, k, p] = await Promise.all([
    sb.from('offices').select('id, name').eq('active', true).order('name').order('id'),
    sb.from('items').select('id, name, unit, kind, project, active').order('sort_order').order('name').range(0, 4999),
    sb.from('office_stock').select('office_id, item_id, good, broken, testing').order('office_id').order('item_id').range(0, 9999),
    sb
      .from('test_trips')
      .select('id, office_id, out_at, out_by, created_by, expected_return_date, schools(name), test_trip_items(item_id, taken)')
      .eq('status', 'out')
      .order('expected_return_date', { ascending: true, nullsFirst: false })
      .range(0, 499),
    sb.from('school_stock').select('school_id, item_id, qty, schools(name, office_id)').gt('qty', 0).range(0, 9999),
    sb.from('kit_rules').select('item_id, robot_types(icon)').eq('basis', 'student').not('item_id', 'is', null).range(0, 999),
    sb.from('profiles').select('id, display_name').range(0, 4999),
  ])
  fail(o.error)
  fail(i.error)
  fail(s.error)
  fail(t.error)
  fail(ss.error)
  fail(p.error)
  // รูปหุ่นเป็นของเสริม — โหลดไม่ได้ก็แสดงต่อได้

  const icons = new Map<string, string>()
  for (const r of (k.data ?? []) as unknown as { item_id: string; robot_types: { icon: string | null } | null }[]) {
    if (r.robot_types?.icon) icons.set(r.item_id, r.robot_types.icon)
  }
  const allItems = (i.data ?? []) as RawItem[]
  for (const it of allItems) if (it.name.startsWith('รีโมท Botley')) icons.set(it.id, 'botley-remote')
  const items: Item[] = allItems
    .filter((x) => x.active && x.project === 'robotics')
    .map((x) => ({ id: x.id, name: x.name, unit: x.unit, kind: x.kind, icon: icons.get(x.id) ?? null }))
  const robotics = new Set(items.map((x) => x.id))

  const stock = new Map<string, Map<string, Stock>>()
  for (const r of (s.data ?? []) as (Stock & { office_id: string; item_id: string })[]) {
    if (!robotics.has(r.item_id)) continue
    if (!stock.has(r.office_id)) stock.set(r.office_id, new Map())
    stock.get(r.office_id)!.set(r.item_id, { good: r.good, broken: r.broken, testing: r.testing })
  }

  const people = new Map(((p.data ?? []) as { id: string; display_name: string }[]).map((x) => [x.id, x.display_name]))
  const offices = (o.data ?? []) as Office[]

  type RawTrip = {
    id: string
    office_id: string
    out_at: string | null
    out_by: string | null
    created_by: string
    expected_return_date: string | null
    schools: { name: string } | null
    test_trip_items: { item_id: string; taken: number | null }[] | null
  }
  const order = new Map(items.map((x, n) => [x.id, n]))
  const trips: Trip[] = ((t.data ?? []) as unknown as RawTrip[]).map((r) => ({
    id: r.id,
    office_id: r.office_id,
    out_at: r.out_at,
    expected_return_date: r.expected_return_date,
    school_name: r.schools?.name ?? 'โรงเรียน (ไม่พบชื่อ)',
    by: people.get(r.out_by ?? r.created_by) ?? 'ไม่ทราบชื่อ',
    items: (r.test_trip_items ?? [])
      .filter((x) => (x.taken ?? 0) > 0)
      .map((x) => ({ item_id: x.item_id, taken: x.taken ?? 0 }))
      .sort((a, b) => (order.get(a.item_id) ?? 1e9) - (order.get(b.item_id) ?? 1e9)),
  }))

  const holds = new Map<string, SchoolHold>()
  for (const r of (ss.data ?? []) as unknown as {
    school_id: string
    item_id: string
    qty: number
    schools: { name: string; office_id: string | null } | null
  }[]) {
    if (!robotics.has(r.item_id)) continue
    let h = holds.get(r.school_id)
    if (!h) {
      h = { school_id: r.school_id, school_name: r.schools?.name ?? 'โรงเรียน (ไม่พบชื่อ)', office_id: r.schools?.office_id ?? null, items: [] }
      holds.set(r.school_id, h)
    }
    h.items.push({ item_id: r.item_id, qty: r.qty })
  }
  for (const h of holds.values()) h.items.sort((a, b) => (order.get(a.item_id) ?? 1e9) - (order.get(b.item_id) ?? 1e9))

  return {
    offices,
    items,
    stock,
    trips,
    schools: [...holds.values()],
    names: {
      offices: new Map(offices.map((x) => [x.id, x.name])),
      items: new Map(allItems.map((x) => [x.id, { name: x.name, unit: x.unit }])),
      people,
    },
    loadedAt: new Date(),
  }
}

/** กิจกรรมล่าสุด 5 รายการ (เฉพาะสำนักงานที่เลือก ถ้ามี) */
export async function loadRecent(officeId: string): Promise<MoveRow[]> {
  const sb = client()
  let q = sb
    .from('movements')
    .select('id, kind, from_office_id, to_office_id, school_id, trip_id, note, created_by, created_at, schools(name), lines:movement_lines(item_id, qty, broken_qty, lost_qty)')
  if (officeId) q = q.or(`from_office_id.eq."${officeId.replace(/["\\]/g, '')}",to_office_id.eq."${officeId.replace(/["\\]/g, '')}"`)
  const { data, error } = await q.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(5)
  fail(error)
  return ((data ?? []) as unknown as (Omit<MoveRow, 'school_name' | 'lines'> & {
    kind: MovementKind
    schools: { name: string } | null
    lines: MoveLine[] | null
  })[]).map(({ schools, lines, ...r }) => ({ ...r, school_name: schools?.name ?? null, lines: lines ?? [] }))
}

export function errorText(e: unknown): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'ไม่มีอินเทอร์เน็ต'
  const m = (e as { message?: string } | null)?.message
  return m ? `(${m})` : ''
}

/* ---------- โหมด "ของที่โรงเรียน" (โหลดเมื่อเปิดดู) ---------- */
export interface SchoolRow {
  id: string
  name: string
  office_id: string | null
  robot_types: string[]
  student_count: number
}
export interface SchoolsView {
  schools: SchoolRow[]
  /** school_id → ของที่โรงเรียนมี (qty = ทั้งหมดรวมเสีย, broken = เสีย) */
  stock: Map<string, { item_id: string; qty: number; broken: number }[]>
  /** school_id → (ชื่อหุ่นใน edu → robot_type_id ที่เลือก) */
  variants: Map<string, Map<string, string>>
  /** school_id → ตรวจนับโรงเรียนล่าสุด */
  lastCount: Map<string, { at: string; by: string }>
  /** school_id → นัดไปทดสอบที่ยังไม่กลับ */
  tripOut: Map<string, { out_at: string | null; expected_return_date: string | null }>
}

async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: PostgrestError | null }>,
  optional = false,
): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999)
    if (error) {
      if (optional) return out
      throw error
    }
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

export async function loadSchoolsView(people: Map<string, string>): Promise<SchoolsView> {
  const sb = client()
  const [schools, stock, variants, counts, trips] = await Promise.all([
    fetchAll<SchoolRow>((f, t) =>
      sb.from('schools').select('id, name, office_id, robot_types, student_count').eq('active', true).order('name').order('id').range(f, t),
    ),
    fetchAll<{ school_id: string; item_id: string; qty: number; broken: number }>((f, t) =>
      sb.from('school_stock').select('school_id, item_id, qty, broken').gt('qty', 0).order('school_id').order('item_id').range(f, t),
    ),
    fetchAll<{ school_id: string; edu_name: string; robot_type_id: string }>((f, t) =>
      sb.from('school_robot_variants').select('school_id, edu_name, robot_type_id').order('school_id').order('edu_name').range(f, t),
    ),
    // stock_counts.school_id มีหลังติดตั้งการตรวจนับโรงเรียน — ยังไม่มีก็ข้าม (แสดงว่ายังไม่เคยตรวจนับ)
    fetchAll<{ school_id: string; created_at: string; created_by: string }>(
      (f, t) =>
        sb
          .from('stock_counts')
          .select('school_id, created_at, created_by')
          .not('school_id', 'is', null)
          .order('created_at', { ascending: false })
          .range(f, t),
      true,
    ),
    fetchAll<{ school_id: string; out_at: string | null; expected_return_date: string | null }>((f, t) =>
      sb.from('test_trips').select('school_id, out_at, expected_return_date').eq('status', 'out').order('id').range(f, t),
    ),
  ])
  const stockMap = new Map<string, { item_id: string; qty: number; broken: number }[]>()
  for (const r of stock) {
    const l = stockMap.get(r.school_id) ?? []
    l.push({ item_id: r.item_id, qty: r.qty, broken: r.broken })
    stockMap.set(r.school_id, l)
  }
  const varMap = new Map<string, Map<string, string>>()
  for (const r of variants) {
    if (!varMap.has(r.school_id)) varMap.set(r.school_id, new Map())
    varMap.get(r.school_id)!.set(r.edu_name, r.robot_type_id)
  }
  const lastCount = new Map<string, { at: string; by: string }>()
  for (const r of counts) if (!lastCount.has(r.school_id)) lastCount.set(r.school_id, { at: r.created_at, by: people.get(r.created_by) ?? 'ไม่ทราบชื่อ' })
  const tripOut = new Map<string, { out_at: string | null; expected_return_date: string | null }>()
  for (const r of trips) if (!tripOut.has(r.school_id)) tripOut.set(r.school_id, { out_at: r.out_at, expected_return_date: r.expected_return_date })
  return { schools, stock: stockMap, variants: varMap, lastCount, tripOut }
}
