import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../../lib/supabase'
import type { KitAppliesTo, KitBasis, KitItem, KitMode, KitRule } from '../../../lib/kitCalc'

export type ItemKind = 'loan' | 'give'

export interface Item extends KitItem {
  kind: ItemKind
  sort_order: number
  /** ของทั้งหมดทุกสำนักงาน (พร้อมใช้ + เสีย + ไปทดสอบอยู่) */
  total: number
}

export interface RobotType {
  id: string
  edu_name: string
  variant: string | null
  name: string
  active: boolean
  sort_order: number
  spare_sets: number
  icon: string | null
}

export interface Rule extends KitRule {
  robotTypeId: string
  sortOrder: number
}

export interface ItemsData {
  items: Item[]
  itemMap: Map<string, Item>
  types: RobotType[]
  rules: Rule[]
  /** จำนวนโรงเรียน (active) ต่อชื่อชนิดหุ่นใน edu */
  schoolCount: Record<string, number>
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
  sort_order: number
  kit_rule_choices: { item_id: string; sort_order: number }[] | null
}

const PAGE = 1000

function client() {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  return supabase
}

function fail(e: PostgrestError | null): void {
  if (e) throw e
}

/** โหลดทุกแถวของ office_stock (แบ่งหน้า เผื่อเกิน 1,000 แถว) */
async function loadStockTotals(): Promise<Map<string, number>> {
  const sb = client()
  const totals = new Map<string, number>()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from('office_stock')
      .select('item_id, good, broken, testing')
      .order('office_id')
      .order('item_id')
      .range(from, from + PAGE - 1)
    fail(error)
    const rows = (data ?? []) as { item_id: string; good: number; broken: number; testing: number }[]
    for (const r of rows) totals.set(r.item_id, (totals.get(r.item_id) ?? 0) + r.good + r.broken + r.testing)
    if (rows.length < PAGE) break
  }
  return totals
}

export async function loadItemsData(): Promise<ItemsData> {
  const sb = client()
  const [itemsRes, typesRes, rulesRes, totals] = await Promise.all([
    sb
      .from('items')
      .select('id, name, unit, kind, active, sort_order')
      .eq('project', 'robotics')
      .order('sort_order')
      .order('name'),
    sb
      .from('robot_types')
      .select('id, edu_name, variant, name, active, sort_order, spare_sets, icon')
      .order('sort_order')
      .order('name'),
    sb
      .from('kit_rules')
      .select('id, robot_type_id, item_id, label, basis, base_item_id, qty, per, applies_to, sort_order, kit_rule_choices(item_id, sort_order)')
      .order('sort_order'),
    loadStockTotals(),
  ])
  fail(itemsRes.error)
  fail(typesRes.error)
  fail(rulesRes.error)

  const items: Item[] = ((itemsRes.data ?? []) as Omit<Item, 'total'>[]).map((i) => ({ ...i, total: totals.get(i.id) ?? 0 }))
  const itemMap = new Map(items.map((i) => [i.id, i]))
  const types = (typesRes.data ?? []) as RobotType[]
  const rules: Rule[] = ((rulesRes.data ?? []) as RuleRow[]).map((r) => ({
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
    sortOrder: r.sort_order,
  }))

  // นับโรงเรียนที่ใช้ชนิดหุ่นนี้ (ตามชื่อใน edu) — นับที่ฐานข้อมูล ไม่ต้องโหลดทุกโรงเรียน
  const eduNames = [...new Set(types.map((t) => t.edu_name))]
  const counts = await Promise.all(
    eduNames.map((name) =>
      sb
        .from('schools')
        .select('id', { count: 'exact', head: true })
        .eq('active', true)
        // ใส่เครื่องหมายคำพูดเอง (ชื่ออย่าง "Code & Go" มีช่องว่าง/อักขระพิเศษ)
        .contains('robot_types', `{"${name.replace(/["\\]/g, '\\$&')}"}`),
    ),
  )
  const schoolCount: Record<string, number> = {}
  counts.forEach((res, i) => {
    fail(res.error)
    schoolCount[eduNames[i]] = res.count ?? 0
  })

  return { items, itemMap, types, rules, schoolCount }
}

/* ---------- บันทึก ---------- */

export async function saveItem(
  id: string | null,
  v: { name: string; unit: string; kind: ItemKind },
  nextSort: number,
): Promise<PostgrestError | null> {
  const sb = client()
  const { error } = id
    ? await sb.from('items').update(v).eq('id', id)
    : await sb.from('items').insert({ ...v, project: 'robotics', sort_order: nextSort })
  return error
}

export async function setItemActive(id: string, active: boolean): Promise<PostgrestError | null> {
  const { error } = await client().from('items').update({ active }).eq('id', id)
  return error
}

/** รูปหุ่นที่มีใน public/robots (ตรงกับ check ของคอลัมน์ robot_types.icon) */
const ICON_BY_EDU: Record<string, string> = {
  'Code & Go': 'code-and-go',
  Botley: 'botley',
  Botzees: 'botzees',
  mBot2: 'mbot2',
}

export async function saveType(
  id: string | null,
  v: { edu_name: string; variant: string | null },
  nextSort: number,
): Promise<PostgrestError | null> {
  const sb = client()
  // ห้ามเขียนคอลัมน์ name (ฐานข้อมูลสร้างให้เองจาก edu_name + variant)
  const { error } = id
    ? await sb.from('robot_types').update(v).eq('id', id)
    : await sb.from('robot_types').insert({ ...v, sort_order: nextSort, icon: ICON_BY_EDU[v.edu_name] ?? null })
  return error
}

export async function setTypeActive(id: string, active: boolean): Promise<PostgrestError | null> {
  const { error } = await client().from('robot_types').update({ active }).eq('id', id)
  return error
}

export async function setTypeSpare(id: string, spare_sets: number): Promise<PostgrestError | null> {
  const { error } = await client().from('robot_types').update({ spare_sets }).eq('id', id)
  return error
}

export async function saveKitRule(
  robotTypeId: string,
  r: Omit<KitRule, 'id'> & { id: string | null },
): Promise<PostgrestError | null> {
  const { error } = await client().rpc('admin_save_kit_rule', {
    p_id: r.id,
    p_robot_type_id: robotTypeId,
    p_items: r.items,
    p_label: r.items.length > 1 ? r.label : null,
    p_basis: r.basis,
    p_base_item_id: r.basis === 'item' ? r.baseItemId : null,
    p_qty: r.qty,
    p_per: r.basis === 'fixed' ? 1 : r.per,
    p_applies_to: r.appliesTo,
  })
  return error
}

export async function deleteKitRule(id: string): Promise<PostgrestError | null> {
  const { error } = await client().rpc('admin_delete_kit_rule', { p_id: id })
  return error
}

/* ---------- ข้อความ ---------- */

export const isDuplicate = (e: PostgrestError | null) => e?.code === '23505'

/** ข้อความภาษาไทยสำหรับข้อผิดพลาดทั่วไป (ข้อความจากฟังก์ชันของเราเป็นภาษาไทยอยู่แล้ว) */
export function errorText(e: unknown): string {
  const err = e as Partial<PostgrestError> | null
  const code = err?.code ?? ''
  if (['22023', '42501', 'P0002'].includes(code) && err?.message) return err.message
  if (code === '42501') return 'ไม่มีสิทธิ์ทำรายการนี้'
  const msg = String(err?.message ?? '')
  if (/fetch|network/i.test(msg)) return 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'
  return 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง' + (msg ? ` (${msg})` : '')
}

export const typeLabel = (edu: string, variant: string | null | undefined) =>
  variant ? `${edu} (${variant})` : edu

export const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString('th-TH') : String(+n.toFixed(2)))

export type { KitMode }

/** เรียงอุปกรณ์ตามลำดับที่ตั้งไว้ แล้วตามชื่อ */
export const byItemOrder = (a: Item, b: Item) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'th')

/** ตัดช่องว่างหัวท้าย + รวมช่องว่างซ้อนเป็นช่องเดียว */
export const tidy = (s: string) => s.trim().replace(/\s+/g, ' ')
/** ใช้เทียบชื่อซ้ำ: ไม่สนตัวพิมพ์เล็ก-ใหญ่ และช่องว่าง ("botley" = "Botley") */
export const nameKey = (s: string | null | undefined) => tidy(s ?? '').toLocaleLowerCase()
