import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { KitAppliesTo, KitBasis, KitItem, KitRule } from '../../lib/kitCalc'

/* ---------- ชนิดข้อมูล ---------- */
export type TripStatus = 'scheduled' | 'out' | 'returned' | 'cancelled'
export type TripMode = 'largest_room' | 'all_rooms'

export interface Office {
  id: string
  name: string
}
export interface Item extends KitItem {
  kind: 'loan' | 'give'
}
export interface RobotType {
  id: string
  edu_name: string
  variant: string | null
  name: string
  icon: string | null
  spare_sets: number
}
export interface TypeRule extends KitRule {
  robotTypeId: string
}
export interface School {
  id: string
  name: string
  office_id: string | null
  academic_year: string | null
  term: string | null
  student_count: number
  robot_types: string[]
}
export interface Classroom {
  id: string
  school_id: string
  name: string
  student_count: number
}
export interface Person {
  id: string
  display_name: string
  role: string
  all_offices: boolean
  active: boolean
}

/** สิ่งที่เก็บใน test_trips.plan ไว้เปิดแก้ / แสดงในรายการ */
export interface TripPlanJson {
  robotTypes?: { robot_type_id: string; edu_name: string; variant: string | null; name: string; icon: string | null; spare_sets: number }[]
  unknownTypes?: string[]
  overrides?: Record<string, number>
  fieldSplit?: Record<string, Record<string, number>>
  extras?: { item_id: string; qty: number }[]
  classroom?: { id: string; name: string; count: number } | null
  pickedRooms?: string[]
  manualKids?: Record<string, number>
  time?: string | null
  responsible?: { id: string; name: string } | null
}

export interface TripItemRow {
  item_id: string
  needed: number
  school_has: number
  planned: number
  taken: number | null
  returned_good: number | null
  returned_broken: number | null
  lost: number | null
  items: { name: string; unit: string } | null
}

export interface Trip {
  id: string
  school_id: string
  office_id: string
  scheduled_date: string
  expected_return_date: string | null
  status: TripStatus
  mode: TripMode
  classroom_ids: string[]
  student_basis: number
  note: string | null
  plan: TripPlanJson
  created_by: string
  created_at: string
  out_by: string | null
  out_at: string | null
  returned_by: string | null
  returned_at: string | null
  schools: { name: string } | null
  test_trip_items: TripItemRow[]
}

const PAGE = 1000

function client() {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  return supabase
}
function fail(e: PostgrestError | null): void {
  if (e) throw e
}
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: PostgrestError | null }>,
): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1)
    fail(error)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}

const TRIP_SELECT =
  'id, school_id, office_id, scheduled_date, expected_return_date, status, mode, classroom_ids, student_basis, note, plan, created_by, created_at, out_by, out_at, returned_by, returned_at, schools(name), test_trip_items(item_id, needed, school_has, planned, taken, returned_good, returned_broken, lost, items(name, unit))'

/* ---------- หน้ารายการนัด ---------- */
export interface TripsData {
  trips: Trip[]
  offices: Office[]
  people: Map<string, string>
  items: Item[]
}

export async function loadTrips(): Promise<TripsData> {
  const sb = client()
  const [trips, offices, people, items] = await Promise.all([
    fetchAll<Trip>((f, t) =>
      sb.from('test_trips').select(TRIP_SELECT).order('scheduled_date', { ascending: false }).order('created_at', { ascending: false }).range(f, t),
    ),
    fetchAll<Office>((f, t) => sb.from('offices').select('id, name').order('name').order('id').range(f, t)),
    fetchAll<{ id: string; display_name: string }>((f, t) => sb.from('profiles').select('id, display_name').order('id').range(f, t)),
    loadItems(),
  ])
  return { trips, offices, people: new Map(people.map((p) => [p.id, p.display_name])), items }
}

async function loadItems(): Promise<Item[]> {
  const sb = client()
  const rows = await fetchAll<{ id: string; name: string; unit: string; kind: 'loan' | 'give' }>((f, t) =>
    sb.from('items').select('id, name, unit, kind').eq('active', true).eq('project', 'robotics').order('sort_order').order('name').range(f, t),
  )
  return rows.map((r) => ({ ...r, active: true }))
}

/* ---------- หน้านัดไปทดสอบ ---------- */
interface RuleRow {
  id: string
  robot_type_id: string
  item_id: string | null
  label: string | null
  basis: KitBasis
  base_item_id: string | null
  qty: number | string
  per: number | string
  applies_to: KitAppliesTo
  kit_rule_choices: { item_id: string; sort_order: number }[] | null
}

export interface NewTripBase {
  offices: Office[]
  schools: School[]
  rooms: Map<string, Classroom[]>
  items: Item[]
  itemMap: Map<string, Item>
  types: RobotType[]
  rules: TypeRule[]
  /** พร้อมใช้ (good) ต่อสำนักงาน ต่อรายการ */
  good: Map<string, Map<string, number>>
  people: Person[]
  lastSync: string | null
}

export async function loadNewTripBase(): Promise<NewTripBase> {
  const sb = client()
  const [offices, schools, rooms, items, types, rules, stock, people, sync] = await Promise.all([
    fetchAll<Office>((f, t) => sb.from('offices').select('id, name').eq('active', true).order('name').order('id').range(f, t)),
    fetchAll<School>((f, t) =>
      sb
        .from('schools')
        .select('id, name, office_id, academic_year, term, student_count, robot_types')
        .eq('active', true)
        .order('name')
        .order('id')
        .range(f, t),
    ),
    fetchAll<Classroom>((f, t) => sb.from('classrooms').select('id, school_id, name, student_count').eq('active', true).order('id').range(f, t)),
    loadItems(),
    fetchAll<RobotType>((f, t) =>
      sb.from('robot_types').select('id, edu_name, variant, name, icon, spare_sets').eq('active', true).order('sort_order').order('name').range(f, t),
    ),
    fetchAll<RuleRow>((f, t) =>
      sb
        .from('kit_rules')
        .select('id, robot_type_id, item_id, label, basis, base_item_id, qty, per, applies_to, kit_rule_choices(item_id, sort_order)')
        .order('sort_order')
        .order('id')
        .range(f, t),
    ),
    fetchAll<{ office_id: string; item_id: string; good: number }>((f, t) =>
      sb.from('office_stock').select('office_id, item_id, good').order('office_id').order('item_id').range(f, t),
    ),
    fetchAll<Person>((f, t) => sb.from('profiles').select('id, display_name, role, all_offices, active').order('display_name').order('id').range(f, t)),
    sb.from('sync_runs').select('finished_at').eq('status', 'success').order('started_at', { ascending: false }).limit(1),
  ])
  const roomMap = new Map<string, Classroom[]>()
  for (const r of rooms) {
    const l = roomMap.get(r.school_id)
    if (l) l.push(r)
    else roomMap.set(r.school_id, [r])
  }
  for (const l of roomMap.values()) l.sort((a, b) => a.name.localeCompare(b.name, 'th', { numeric: true }))
  const good = new Map<string, Map<string, number>>()
  for (const r of stock) {
    let m = good.get(r.office_id)
    if (!m) good.set(r.office_id, (m = new Map()))
    m.set(r.item_id, r.good)
  }
  return {
    offices,
    schools,
    rooms: roomMap,
    items,
    itemMap: new Map(items.map((i) => [i.id, i])),
    types,
    rules: rules.map((r) => ({
      id: r.id,
      robotTypeId: r.robot_type_id,
      items: r.item_id ? [r.item_id] : [...(r.kit_rule_choices ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((c) => c.item_id),
      label: r.label,
      basis: r.basis,
      baseItemId: r.base_item_id,
      qty: Number(r.qty),
      per: Number(r.per),
      appliesTo: r.applies_to,
    })),
    good,
    people: people.filter((p) => p.active),
    lastSync: ((sync.data ?? [])[0] as { finished_at: string | null } | undefined)?.finished_at ?? null,
  }
}

/** ของที่โรงเรียนมีแล้ว + รุ่นหุ่นที่เลือกไว้ */
export interface SchoolTripOut {
  out_at: string | null
  expected_return_date: string | null
}

export async function loadSchoolExtra(
  schoolId: string,
): Promise<{ has: Map<string, number>; variants: Map<string, string>; tripOut: SchoolTripOut | null }> {
  const sb = client()
  const [s, v, t] = await Promise.all([
    sb.from('school_stock').select('item_id, qty').eq('school_id', schoolId).gt('qty', 0).range(0, 4999),
    sb.from('school_robot_variants').select('edu_name, robot_type_id').eq('school_id', schoolId),
    sb.from('test_trips').select('out_at, expected_return_date').eq('school_id', schoolId).eq('status', 'out').limit(1),
  ])
  fail(s.error)
  fail(v.error)
  return {
    tripOut: ((t.data ?? [])[0] as SchoolTripOut | undefined) ?? null,
    has: new Map(((s.data ?? []) as { item_id: string; qty: number }[]).map((r) => [r.item_id, r.qty])),
    variants: new Map(((v.data ?? []) as { edu_name: string; robot_type_id: string }[]).map((r) => [r.edu_name, r.robot_type_id])),
  }
}

export async function loadTrip(id: string): Promise<Trip | null> {
  const { data, error } = await client().from('test_trips').select(TRIP_SELECT).eq('id', id).maybeSingle()
  fail(error)
  return (data as Trip | null) ?? null
}

/* ---------- บันทึก ---------- */
export type Result<T = void> = { ok: true; value: T } | { ok: false; message: string }

function errorText(e: { message?: string; code?: string } | null | undefined): string {
  const code = e?.code ?? ''
  if (['22023', '42501', 'P0002'].includes(code) && e?.message) return e.message
  const msg = e?.message ?? ''
  if (/fetch|network|load failed/i.test(msg)) return 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'
  return 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง' + (msg ? ` (${msg})` : '')
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<Result<T>> {
  try {
    const { data, error } = await client().rpc(fn, args)
    return error ? { ok: false, message: errorText(error) } : { ok: true, value: data as T }
  } catch (e) {
    return { ok: false, message: errorText(e as Error) }
  }
}

export const tripSave = (p: {
  id: string | null
  office_id: string
  school_id: string
  scheduled_date: string
  expected_return_date: string | null
  mode: TripMode
  classroom_ids: string[]
  student_basis: number
  plan: TripPlanJson
  items: { item_id: string; needed: number; school_has: number; planned: number }[]
  note: string | null
  client_ref: string | null
}) =>
  rpc<string>('trip_save', {
    p_id: p.id,
    p_office_id: p.office_id,
    p_school_id: p.school_id,
    p_scheduled_date: p.scheduled_date,
    p_expected_return_date: p.expected_return_date,
    p_mode: p.mode,
    p_classroom_ids: p.classroom_ids,
    p_student_basis: p.student_basis,
    p_plan: p.plan,
    p_items: p.items,
    p_note: p.note,
    p_client_ref: p.client_ref,
  })

export const tripDepart = (id: string, taken: { item_id: string; qty: number }[]) => rpc('trip_depart', { p_trip_id: id, p_taken: taken })
export const tripReturn = (id: string, lines: { item_id: string; good: number; broken: number; lost: number }[], note: string | null) =>
  rpc('trip_return', { p_trip_id: id, p_lines: lines, p_note: note })
export const tripCancel = (id: string) => rpc('trip_cancel', { p_trip_id: id })
export const setSchoolVariant = (schoolId: string, edu: string, typeId: string) =>
  rpc('set_school_robot_variant', { p_school_id: schoolId, p_edu_name: edu, p_robot_type_id: typeId })

/* ---------- วันที่ ---------- */
/** วันนี้ตามเวลาเครื่อง (YYYY-MM-DD) */
export function todayIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
/** "15 ธ.ค." หรือ "15 ธ.ค. 2569" */
export function dayText(iso: string, withYear = false): string {
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso)
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) })
}
/** จำนวนวันจาก a ถึง b (YYYY-MM-DD) */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
}
