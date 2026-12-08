import { FunctionsHttpError, type PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'

export interface Office {
  id: string
  name: string
}

export interface School {
  id: string
  edu_school_id: string | null
  name: string
  office_id: string | null
  academic_year: string | null
  term: string | null
  /** 0 = ไม่มีข้อมูลเด็กจาก edu */
  student_count: number
  robot_types: string[]
  synced_at: string | null
}

export interface Classroom {
  id: string
  school_id: string
  name: string
  student_count: number
}

export interface RobotTypeRow {
  id: string
  edu_name: string
  variant: string | null
  name: string
  icon: string | null
  sort_order: number
}

export interface VariantChoice {
  school_id: string
  edu_name: string
  robot_type_id: string
  updated_by: string | null
  updated_at: string
}

export interface SyncRun {
  id: number
  started_at: string
  finished_at: string | null
  status: 'running' | 'success' | 'error'
  message: string | null
  triggered_by: string | null
}

export interface DirectoryData {
  offices: Office[]
  schools: School[]
  /** ห้องเรียนของแต่ละโรงเรียน (เรียงตามชื่อห้อง) */
  rooms: Map<string, Classroom[]>
  /** ชนิดหุ่นที่ใช้งานอยู่ */
  types: RobotTypeRow[]
  /** รุ่นที่เลือกไว้: key = `${school_id}|${edu_name}` */
  variants: Map<string, VariantChoice>
  /** ชื่อที่แสดงของผู้ใช้ (ใช้กับ "เลือกโดย" / "กดเองโดย") */
  people: Map<string, string>
  /** เจ้าหน้าที่ที่ดูแลแต่ละสำนักงาน */
  staffByOffice: Map<string, string[]>
  /** ของที่โรงเรียนมี เช่น "หุ่น Botley 10 · รีโมท Botley 10" */
  schoolHas: Map<string, string>
  /** ของในสำนักงาน (พร้อมใช้ + เสีย) */
  officeStock: Map<string, number>
  lastRun: SyncRun | null
  lastSuccess: SyncRun | null
}

const PAGE = 1000

function client() {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  return supabase
}

function fail(e: PostgrestError | null): void {
  if (e) throw e
}

/** อ่านทุกแถว (Supabase ส่งกลับครั้งละไม่เกิน 1,000 แถว) */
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

const roomSort = (a: Classroom, b: Classroom) => a.name.localeCompare(b.name, 'th', { numeric: true })

export async function loadDirectory(): Promise<DirectoryData> {
  const sb = client()
  // ห้องเรียนโหลดทั้งหมดตั้งแต่แรก (~500 แถว) เพราะต้องใช้นับจำนวนห้องในตารางและแท็บสำนักงานอยู่แล้ว
  const [offices, schools, rooms, typesRes, variants, profiles, profOffices, schoolStock, itemsRes, officeStock, lastRunRes, lastOkRes] =
    await Promise.all([
      fetchAll<Office>((f, t) => sb.from('offices').select('id, name').eq('active', true).order('name').order('id').range(f, t)),
      fetchAll<School>((f, t) =>
        sb
          .from('schools')
          .select('id, edu_school_id, name, office_id, academic_year, term, student_count, robot_types, synced_at')
          .eq('active', true)
          .order('name')
          .order('id')
          .range(f, t),
      ),
      fetchAll<Classroom>((f, t) =>
        sb.from('classrooms').select('id, school_id, name, student_count').eq('active', true).order('id').range(f, t),
      ),
      sb.from('robot_types').select('id, edu_name, variant, name, icon, sort_order').eq('active', true).order('sort_order').order('name'),
      fetchAll<VariantChoice>((f, t) =>
        sb.from('school_robot_variants').select('school_id, edu_name, robot_type_id, updated_by, updated_at').order('school_id').order('edu_name').range(f, t),
      ),
      fetchAll<{ id: string; display_name: string; role: string; all_offices: boolean; active: boolean }>((f, t) =>
        sb.from('profiles').select('id, display_name, role, all_offices, active').order('display_name').order('id').range(f, t),
      ),
      fetchAll<{ user_id: string; office_id: string }>((f, t) =>
        sb.from('profile_offices').select('user_id, office_id').order('user_id').order('office_id').range(f, t),
      ),
      fetchAll<{ school_id: string; item_id: string; qty: number }>((f, t) =>
        sb.from('school_stock').select('school_id, item_id, qty').gt('qty', 0).order('school_id').order('item_id').range(f, t),
      ),
      sb.from('items').select('id, name, sort_order').order('sort_order').order('name'),
      fetchAll<{ office_id: string; good: number; broken: number }>((f, t) =>
        sb.from('office_stock').select('office_id, good, broken').order('office_id').order('item_id').range(f, t),
      ),
      sb.from('sync_runs').select('id, started_at, finished_at, status, message, triggered_by').order('started_at', { ascending: false }).limit(1),
      sb
        .from('sync_runs')
        .select('id, started_at, finished_at, status, message, triggered_by')
        .eq('status', 'success')
        .order('started_at', { ascending: false })
        .limit(1),
    ])
  fail(typesRes.error)
  fail(itemsRes.error)
  fail(lastRunRes.error)
  fail(lastOkRes.error)

  const roomMap = new Map<string, Classroom[]>()
  for (const r of rooms) {
    const list = roomMap.get(r.school_id)
    if (list) list.push(r)
    else roomMap.set(r.school_id, [r])
  }
  for (const list of roomMap.values()) list.sort(roomSort)

  const people = new Map(profiles.map((p) => [p.id, p.display_name]))
  const staffByOffice = new Map<string, string[]>()
  const activeStaff = profiles.filter((p) => p.active && p.role === 'staff')
  for (const o of offices) {
    const ids = new Set(profOffices.filter((po) => po.office_id === o.id).map((po) => po.user_id))
    staffByOffice.set(
      o.id,
      activeStaff.filter((p) => p.all_offices || ids.has(p.id)).map((p) => p.display_name),
    )
  }

  const items = (itemsRes.data ?? []) as { id: string; name: string; sort_order: number }[]
  const itemOrder = new Map(items.map((i, k) => [i.id, k]))
  const itemName = new Map(items.map((i) => [i.id, i.name]))
  const hasLists = new Map<string, { k: number; text: string }[]>()
  for (const s of schoolStock) {
    const list = hasLists.get(s.school_id) ?? []
    list.push({ k: itemOrder.get(s.item_id) ?? 9999, text: `${itemName.get(s.item_id) ?? 'รายการที่ไม่พบ'} ${s.qty.toLocaleString('th-TH')}` })
    hasLists.set(s.school_id, list)
  }
  const schoolHas = new Map(
    [...hasLists].map(([id, list]) => [id, list.sort((a, b) => a.k - b.k).map((x) => x.text).join(' · ')]),
  )

  const stockMap = new Map<string, number>()
  for (const r of officeStock) stockMap.set(r.office_id, (stockMap.get(r.office_id) ?? 0) + r.good + r.broken)

  return {
    offices,
    schools,
    rooms: roomMap,
    types: (typesRes.data ?? []) as RobotTypeRow[],
    variants: new Map(variants.map((v) => [`${v.school_id}|${v.edu_name}`, v])),
    people,
    staffByOffice,
    schoolHas,
    officeStock: stockMap,
    lastRun: ((lastRunRes.data ?? [])[0] as SyncRun | undefined) ?? null,
    lastSuccess: ((lastOkRes.data ?? [])[0] as SyncRun | undefined) ?? null,
  }
}

/* ---------- บันทึก ---------- */

export async function setSchoolVariant(schoolId: string, eduName: string, robotTypeId: string | null) {
  const { error } = await client().rpc('set_school_robot_variant', {
    p_school_id: schoolId,
    p_edu_name: eduName,
    p_robot_type_id: robotTypeId,
  })
  return error
}

export type SyncResult =
  | { kind: 'ok'; offices: number; schools: number; classrooms: number; unknownRobotTypes: string[]; missingStudentCounts: number }
  | { kind: 'busy' }
  | { kind: 'error'; message: string }

/** ดึงข้อมูลล่าสุดจาก edu (Edge Function sync-directory — ส่ง token ของผู้ใช้ไปให้อัตโนมัติ) */
export async function runSync(): Promise<SyncResult> {
  const { data, error } = await client().functions.invoke('sync-directory', { body: {} })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response
      if (res.status === 409) return { kind: 'busy' }
      const body = (await res.json().catch(() => null)) as { error?: string } | null
      return { kind: 'error', message: body?.error || `ระบบตอบกลับผิดพลาด (${res.status})` }
    }
    return { kind: 'error', message: 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' }
  }
  // ฟังก์ชันส่งชื่อ office_count / school_count / classroom_count (รองรับชื่อสั้นไว้ด้วย)
  const d = (data ?? {}) as {
    offices?: number
    schools?: number
    classrooms?: number
    office_count?: number
    school_count?: number
    classroom_count?: number
    unknownRobotTypes?: string[]
    missingStudentCounts?: number
  }
  return {
    kind: 'ok',
    offices: d.office_count ?? d.offices ?? 0,
    schools: d.school_count ?? d.schools ?? 0,
    classrooms: d.classroom_count ?? d.classrooms ?? 0,
    unknownRobotTypes: d.unknownRobotTypes ?? [],
    missingStudentCounts: d.missingStudentCounts ?? 0,
  }
}

/* ---------- ข้อความ ---------- */

export function errorText(e: unknown): string {
  const err = e as Partial<PostgrestError> | null
  const code = err?.code ?? ''
  if (['22023', '42501', 'P0002'].includes(code) && err?.message) return err.message
  const msg = String(err?.message ?? '')
  if (/fetch|network/i.test(msg)) return 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'
  return 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง' + (msg ? ` (${msg})` : '')
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** "วันนี้ 05:00 น." / "เมื่อวาน 05:00 น." / "8 ธ.ค. 2569 05:00 น." */
export function whenText(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(d, now)) return `วันนี้ ${time}`
  if (sameDay(d, yesterday)) return `เมื่อวาน ${time}`
  return `${d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} ${time}`
}
