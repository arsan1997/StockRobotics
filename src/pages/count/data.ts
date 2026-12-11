import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { CountLine, SendResult } from '../../lib/countCalc'
import { loadRobotCatalog } from '../../lib/robotCatalog'
import type { GroupRule, GroupType } from '../../lib/robotGroups'
import type { PickerSchool } from '../../components/SchoolPicker'

export interface Office {
  id: string
  name: string
}
export interface CountItem {
  id: string
  name: string
  unit: string
}
export interface StockRow {
  good: number
  broken: number
  testing: number
}
export interface LastCount {
  created_at: string
  by: string | null
}

function client() {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  return supabase
}
function fail(e: PostgrestError | null): void {
  if (e) throw e
}

export interface CountBase {
  offices: Office[]
  items: CountItem[]
  schools: PickerSchool[]
  /** ชนิดหุ่น + ของในชุด (ไม่มี = โหลดไม่ได้ — ยังนับได้ แค่ไม่มีชิปกรอง/ของในชุด) */
  catalog: { types: GroupType[]; rules: GroupRule[] } | null
}

/** สำนักงาน + รายการอุปกรณ์ + โรงเรียน + ชุดอุปกรณ์ (โหลดครั้งเดียว) */
export async function loadBase(): Promise<CountBase> {
  const sb = client()
  const [o, i, s, c] = await Promise.all([
    sb.from('offices').select('id, name').eq('active', true).order('name').order('id'),
    sb.from('items').select('id, name, unit').eq('active', true).eq('project', 'robotics').order('sort_order').order('name'),
    sb.from('schools').select('id, name, office_id, robot_types, student_count').eq('active', true).order('name').order('id').range(0, 4999),
    loadRobotCatalog().catch(() => null),
  ])
  fail(o.error)
  fail(i.error)
  fail(s.error)
  return {
    offices: (o.data ?? []) as Office[],
    items: (i.data ?? []) as CountItem[],
    schools: (s.data ?? []) as PickerSchool[],
    catalog: c,
  }
}

/** การตรวจนับล่าสุด (คอลัมน์ school_id ยังไม่มีก่อนติดตั้งการตรวจนับโรงเรียน → ไม่กรอง) */
async function lastCountOf(filter: { office?: string; school?: string }): Promise<LastCount | null> {
  const sb = client()
  const base = () => sb.from('stock_counts').select('created_at, created_by').order('created_at', { ascending: false }).limit(1)
  let res
  if (filter.school) {
    res = await base().eq('school_id', filter.school)
    if (res.error) return null // ยังไม่มีการตรวจนับโรงเรียนในฐานข้อมูล
  } else {
    res = await base().eq('office_id', filter.office!).is('school_id', null)
    if (res.error) res = await base().eq('office_id', filter.office!)
  }
  fail(res.error)
  const row = (res.data ?? [])[0] as { created_at: string; created_by: string } | undefined
  if (!row) return null
  const p = await sb.from('profiles').select('display_name').eq('id', row.created_by).maybeSingle()
  return { created_at: row.created_at, by: (p.data as { display_name: string } | null)?.display_name ?? null }
}

/** ตัวเลขในระบบของสำนักงานนี้ + การตรวจนับล่าสุด */
export async function loadOffice(officeId: string): Promise<{ stock: Map<string, StockRow>; last: LastCount | null }> {
  const sb = client()
  const [s, last] = await Promise.all([
    sb.from('office_stock').select('item_id, good, broken, testing').eq('office_id', officeId).order('item_id').range(0, 4999),
    lastCountOf({ office: officeId }),
  ])
  fail(s.error)
  const stock = new Map(((s.data ?? []) as (StockRow & { item_id: string })[]).map((r) => [r.item_id, r]))
  return { stock, last }
}

/** ตัวเลขของโรงเรียน (qty = ทั้งหมดรวมเสีย) + ตรวจนับล่าสุด + รุ่นหุ่นที่เลือก + นัดไปทดสอบที่ยังไม่กลับ */
export async function loadSchoolStock(schoolId: string): Promise<{
  stock: Map<string, StockRow>
  last: LastCount | null
  variants: Map<string, string>
  tripOut: { out_at: string | null; expected_return_date: string | null } | null
}> {
  const sb = client()
  const [s, last, v, t] = await Promise.all([
    sb.from('school_stock').select('item_id, qty, broken').eq('school_id', schoolId).order('item_id').range(0, 4999),
    lastCountOf({ school: schoolId }),
    sb.from('school_robot_variants').select('edu_name, robot_type_id').eq('school_id', schoolId),
    sb.from('test_trips').select('out_at, expected_return_date').eq('school_id', schoolId).eq('status', 'out').limit(1),
  ])
  fail(s.error)
  fail(v.error)
  // เก็บแบบเดียวกับสำนักงาน: good = ใช้ได้, broken = เสีย (ทั้งหมด = good + broken) · โรงเรียนไม่มี "ไปทดสอบอยู่"
  const stock = new Map(
    ((s.data ?? []) as { item_id: string; qty: number; broken: number }[]).map((r) => [
      r.item_id,
      { good: Math.max(0, r.qty - r.broken), broken: r.broken, testing: 0 },
    ]),
  )
  return {
    stock,
    last,
    variants: new Map(((v.data ?? []) as { edu_name: string; robot_type_id: string }[]).map((r) => [r.edu_name, r.robot_type_id])),
    tripOut: ((t.data ?? [])[0] as { out_at: string | null; expected_return_date: string | null } | undefined) ?? null,
  }
}

/** เน็ตหลุด / ต่อระบบไม่ได้ (ไม่ใช่ระบบตอบว่าไม่รับ) */
export function isNetworkError(e: { message?: string; code?: string } | null | undefined): boolean {
  if (!e) return false
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  return !e.code && /fetch|network|load failed|timed? ?out/i.test(e.message ?? '')
}

export function errorText(e: { message?: string; code?: string } | null | undefined): string {
  const code = e?.code ?? ''
  if (['22023', '42501', 'P0002', '40001'].includes(code) && e?.message) return e.message
  const msg = e?.message ?? ''
  return 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง' + (msg ? ` (${msg})` : '')
}

/** บันทึกผลตรวจนับ (ส่งเลขอ้างอิงเดิมซ้ำได้ ระบบไม่บันทึกซ้ำ) */
export async function submitCount(p: {
  office_id: string
  lines: CountLine[]
  note: string | null
  client_ref: string
}): Promise<SendResult> {
  try {
    const { error } = await client().rpc('submit_stock_count', {
      p_office_id: p.office_id,
      p_lines: p.lines,
      p_note: p.note,
      p_client_ref: p.client_ref,
      // ไม่ส่ง p_counted_at (ตรวจด้วยเวลาทำให้นับครั้งแรกไม่ผ่าน) — ใช้ seen_total / seen_broken ในแต่ละบรรทัดแทน
    })
    if (!error) return 'ok'
    return isNetworkError(error) ? 'network' : { error: errorText(error), code: error.code }
  } catch (e) {
    return isNetworkError(e as Error) || !navigator.onLine ? 'network' : { error: errorText(e as Error) }
  }
}

/** บันทึกผลตรวจนับโรงเรียน (ส่งเลขอ้างอิงเดิมซ้ำได้ ระบบไม่บันทึกซ้ำ) */
export async function submitSchoolCount(p: { school_id: string; lines: CountLine[]; note: string | null; client_ref: string }): Promise<SendResult> {
  try {
    const { error } = await client().rpc('submit_school_count', {
      p_school_id: p.school_id,
      p_lines: p.lines,
      p_note: p.note,
      p_client_ref: p.client_ref,
    })
    if (!error) return 'ok'
    // ยังไม่ได้ติดตั้งฟังก์ชันบนเซิร์ฟเวอร์
    if (error.code === 'PGRST202') return { error: 'ระบบตรวจนับโรงเรียนยังไม่พร้อม (ยังไม่ได้ติดตั้งบนเซิร์ฟเวอร์)', code: error.code }
    return isNetworkError(error) ? 'network' : { error: errorText(error), code: error.code }
  } catch (e) {
    return isNetworkError(e as Error) || !navigator.onLine ? 'network' : { error: errorText(e as Error) }
  }
}

/** "5 ธ.ค. 2569" */
export const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
