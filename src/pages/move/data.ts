import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { KitAppliesTo, KitBasis, KitItem, KitRule } from '../../lib/kitCalc'

export interface Office {
  id: string
  name: string
}
export interface MoveItem extends KitItem {
  kind: 'loan' | 'give'
}
export interface School {
  id: string
  name: string
  office_id: string | null
  robot_types: string[]
}
export interface RobotType {
  id: string
  edu_name: string
  variant: string | null
  name: string
}
export interface TypeRule extends KitRule {
  robotTypeId: string
}

export interface MoveData {
  offices: Office[]
  items: MoveItem[]
  itemMap: Map<string, MoveItem>
  /** พร้อมใช้ (good) ต่อสำนักงาน ต่อรายการ */
  good: Map<string, Map<string, number>>
  schools: School[]
  types: RobotType[]
  rules: TypeRule[]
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

/** ตัวเลขพร้อมใช้ทุกสำนักงาน (โหลดใหม่หลังบันทึก) */
export async function loadGood(): Promise<Map<string, Map<string, number>>> {
  const sb = client()
  const rows = await fetchAll<{ office_id: string; item_id: string; good: number }>((f, t) =>
    sb.from('office_stock').select('office_id, item_id, good').order('office_id').order('item_id').range(f, t),
  )
  const good = new Map<string, Map<string, number>>()
  for (const r of rows) {
    let m = good.get(r.office_id)
    if (!m) good.set(r.office_id, (m = new Map()))
    m.set(r.item_id, r.good)
  }
  return good
}

export async function loadMoveData(): Promise<MoveData> {
  const sb = client()
  const [offices, items, good, schools, types, rules] = await Promise.all([
    fetchAll<Office>((f, t) => sb.from('offices').select('id, name').eq('active', true).order('name').order('id').range(f, t)),
    fetchAll<{ id: string; name: string; unit: string; kind: 'loan' | 'give' }>((f, t) =>
      sb.from('items').select('id, name, unit, kind').eq('active', true).eq('project', 'robotics').order('sort_order').order('name').range(f, t),
    ),
    loadGood(),
    fetchAll<School>((f, t) =>
      sb.from('schools').select('id, name, office_id, robot_types').eq('active', true).order('name').order('id').range(f, t),
    ),
    fetchAll<RobotType>((f, t) =>
      sb.from('robot_types').select('id, edu_name, variant, name').eq('active', true).order('sort_order').order('name').range(f, t),
    ),
    fetchAll<RuleRow>((f, t) =>
      sb
        .from('kit_rules')
        .select('id, robot_type_id, item_id, label, basis, base_item_id, qty, per, applies_to, kit_rule_choices(item_id, sort_order)')
        .order('sort_order')
        .order('id')
        .range(f, t),
    ),
  ])
  const moveItems: MoveItem[] = items.map((i) => ({ ...i, active: true }))
  return {
    offices,
    items: moveItems,
    itemMap: new Map(moveItems.map((i) => [i.id, i])),
    good,
    schools,
    types,
    rules: rules.map((r) => ({
      id: r.id,
      robotTypeId: r.robot_type_id,
      items: r.item_id
        ? [r.item_id]
        : [...(r.kit_rule_choices ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((c) => c.item_id),
      label: r.label,
      basis: r.basis,
      baseItemId: r.base_item_id,
      qty: Number(r.qty),
      per: Number(r.per),
      appliesTo: r.applies_to,
    })),
  }
}

/** ของที่โรงเรียนมีแล้ว + รุ่นหุ่นที่เลือกไว้ (โหลดเมื่อเลือกโรงเรียน) */
export async function loadSchoolInfo(schoolId: string): Promise<{ stock: Map<string, number>; variants: Map<string, string> }> {
  const sb = client()
  const [s, v] = await Promise.all([
    sb.from('school_stock').select('item_id, qty').eq('school_id', schoolId).gt('qty', 0).range(0, 4999),
    sb.from('school_robot_variants').select('edu_name, robot_type_id').eq('school_id', schoolId),
  ])
  fail(s.error)
  fail(v.error)
  return {
    stock: new Map(((s.data ?? []) as { item_id: string; qty: number }[]).map((r) => [r.item_id, r.qty])),
    variants: new Map(((v.data ?? []) as { edu_name: string; robot_type_id: string }[]).map((r) => [r.edu_name, r.robot_type_id])),
  }
}

/* ---------- บันทึก ---------- */

export type SaveResult = { ok: true } | { ok: false; message: string }

function errorText(e: { message?: string; code?: string } | null | undefined): string {
  const code = e?.code ?? ''
  if (['22023', '42501', 'P0002'].includes(code) && e?.message) return e.message
  const msg = e?.message ?? ''
  if (/fetch|network|load failed/i.test(msg)) return 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'
  if (msg) console.warn('[move]', msg)
  return 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง'
}

async function call(fn: string, args: Record<string, unknown>): Promise<SaveResult> {
  try {
    const { error } = await client().rpc(fn, args)
    return error ? { ok: false, message: errorText(error) } : { ok: true }
  } catch (e) {
    return { ok: false, message: errorText(e as Error) }
  }
}

export type Line = { item_id: string; qty: number }

export const moveTransfer = (p: { from: string; to: string; lines: Line[]; note: string | null; ref: string }) =>
  call('move_transfer', { p_from_office_id: p.from, p_to_office_id: p.to, p_lines: p.lines, p_note: p.note, p_client_ref: p.ref })

export const moveGiveSchool = (p: { from: string; school: string; lines: Line[]; note: string | null; ref: string }) =>
  call('move_give_school', { p_from_office_id: p.from, p_school_id: p.school, p_lines: p.lines, p_note: p.note, p_client_ref: p.ref })

export const moveReplaceBroken = (p: {
  from: string
  school: string
  item: string
  qty: number
  action: 'repair' | 'discard'
  note: string | null
  ref: string
}) =>
  call('move_replace_broken', {
    p_from_office_id: p.from,
    p_school_id: p.school,
    p_item_id: p.item,
    p_qty: p.qty,
    p_broken_action: p.action,
    p_note: p.note,
    p_client_ref: p.ref,
  })

/** สร้างเลขอ้างอิงใหม่เมื่อข้อมูลที่จะส่งเปลี่ยน (ส่งซ้ำข้อมูลเดิม = เลขเดิม ระบบไม่บันทึกซ้ำ) */
export function refFor(prev: { sig: string; ref: string } | null, sig: string): { sig: string; ref: string } {
  return prev && prev.sig === sig ? prev : { sig, ref: crypto.randomUUID() }
}
