/* =========================================================
   จัดกลุ่มอุปกรณ์ตามชนิดหุ่น (ใช้กับชิปกรองในหน้า ภาพรวม / ตรวจนับ / โอนของ)
   - กลุ่ม = ชื่อชนิดหุ่นใน edu (Code & Go รวมทั้ง 2 รุ่น) · ของในกลุ่มมาจากชุดอุปกรณ์ (kit_rules)
   - "อื่นๆ" = ของที่ไม่ได้อยู่ในชุดของชนิดเดียว (ไม่อยู่ในชุดไหนเลย หรืออยู่หลายชนิด เช่น แท็บเล็ต)
     ของที่ใช้ร่วมจึงขึ้นทั้งในกลุ่มของแต่ละชนิด และใน "อื่นๆ" (ผู้ใช้ยืนยันแล้ว)
   - บรรทัด "ให้โรงเรียนเท่านั้น" (ถ่านชาร์จสำรอง) ไม่นับเป็นของในกลุ่ม → อยู่ "อื่นๆ" ตามแบบ
   โค้ดล้วน — `node scripts/test-robot-groups.mjs` import ตรงได้
   ========================================================= */

export interface GroupType {
  id: string
  edu_name: string
  variant: string | null
  name: string
  icon: string | null
}
export interface GroupRule {
  robotTypeId: string
  items: string[]
  basis?: string
  /** 'give' = ใช้ตอนให้โรงเรียนเท่านั้น (เช่น ถ่านชาร์จสำรอง) — ไม่นับเป็นของในกลุ่มชนิดหุ่น */
  appliesTo?: string
}

export interface RobotGroups {
  /** ชื่อชนิดหุ่น (edu) ตามลำดับของชนิดหุ่น */
  order: string[]
  items: Map<string, Set<string>>
  icon: Map<string, string | null>
}

export const ALL = 'all'
export const OTHER = 'other'

export function buildRobotGroups(types: readonly GroupType[], rules: readonly GroupRule[]): RobotGroups {
  const order: string[] = []
  const items = new Map<string, Set<string>>()
  const icon = new Map<string, string | null>()
  const eduOf = new Map(types.map((t) => [t.id, t.edu_name]))
  for (const t of types) {
    if (!items.has(t.edu_name)) {
      order.push(t.edu_name)
      items.set(t.edu_name, new Set())
    }
    if (!icon.get(t.edu_name) && t.icon) icon.set(t.edu_name, t.icon)
    else if (!icon.has(t.edu_name)) icon.set(t.edu_name, null)
  }
  for (const r of rules) {
    const edu = eduOf.get(r.robotTypeId)
    // ของแถมตอนให้โรงเรียน (ถ่านสำรอง) ไม่ใช่ของประจำชุด → ไปอยู่ "อื่นๆ"
    if (!edu || r.appliesTo === 'give') continue
    for (const id of r.items) items.get(edu)!.add(id)
  }
  return { order, items, icon }
}

/** รายการนี้อยู่ในกลุ่ม key ไหม ('all' = ทุกรายการ, 'other' = ไม่ได้อยู่ในชุดเดียว) */
export function inGroup(g: RobotGroups, key: string, itemId: string): boolean {
  if (key === ALL) return true
  if (key === OTHER) return g.order.filter((e) => g.items.get(e)!.has(itemId)).length !== 1
  return g.items.get(key)?.has(itemId) ?? false
}

export interface Chip {
  key: string
  label: string
  icon: string | null
  ids: string[]
}

/**
 * ชิปที่จะแสดง: ทั้งหมด → ชนิดหุ่น (เฉพาะที่มีของในหน้า, เลือกเฉพาะ wanted ได้) → อื่นๆ
 * ชิปที่ไม่มีของเลยไม่แสดง
 */
export function chipList(g: RobotGroups, itemIds: readonly string[], wanted?: readonly string[] | null): Chip[] {
  const groups = (wanted ? g.order.filter((e) => wanted.includes(e)) : g.order).map((e) => ({ key: e, label: e, icon: g.icon.get(e) ?? null }))
  return [{ key: ALL, label: 'ทั้งหมด', icon: null }, ...groups, { key: OTHER, label: 'อื่นๆ', icon: null }]
    .map((c) => ({ ...c, ids: itemIds.filter((id) => inGroup(g, c.key, id)) }))
    .filter((c) => c.ids.length > 0)
}

/** กลุ่มที่ใช้จริง: ถ้ากลุ่มที่จำไว้ไม่มีในหน้านี้ ใช้ "ทั้งหมด" */
export function effectiveGroup(chips: readonly Chip[], value: string): string {
  return chips.some((c) => c.key === value) ? value : ALL
}

/* ---------- ของที่ต้องนับที่โรงเรียน ---------- */

/**
 * ของในชุดของชนิดหุ่นที่โรงเรียนใช้ → ป้าย "ชุด <ชื่อชนิด>"
 * - ชนิดที่มีหลายรุ่น (Code & Go): ใช้รุ่นที่โรงเรียนเลือก ถ้ายังไม่เลือกใช้ทุกรุ่น
 * - ชนิดที่ยังไม่มีในเว็บคลัง: ข้าม
 */
export function schoolKitItems(
  eduNames: readonly string[],
  variants: ReadonlyMap<string, string>,
  types: readonly GroupType[],
  rules: readonly GroupRule[],
): { tags: Map<string, string[]>; missingVariant: string[] } {
  const tags = new Map<string, string[]>()
  const missingVariant: string[] = []
  for (const edu of eduNames) {
    const cands = types.filter((t) => t.edu_name === edu)
    if (!cands.length) continue
    const withVariant = cands.filter((t) => t.variant)
    let use = cands
    if (withVariant.length) {
      const chosen = withVariant.find((t) => t.id === variants.get(edu))
      if (chosen) use = [chosen]
      else {
        use = withVariant
        missingVariant.push(edu)
      }
    }
    for (const t of use) {
      const tag = `ชุด ${t.name}`
      for (const r of rules) {
        if (r.robotTypeId !== t.id) continue
        for (const id of r.items) {
          const l = tags.get(id) ?? []
          if (!l.includes(tag)) l.push(tag)
          tags.set(id, l)
        }
      }
    }
  }
  return { tags, missingVariant }
}

export const TAG_HAS = 'มีที่โรงเรียน'
export const TAG_ADDED = 'เพิ่มเอง'

/**
 * รายการที่ต้องนับที่โรงเรียน = ของในชุด + ของที่โรงเรียนมีในระบบ + ที่เพิ่มเอง (ไม่ซ้ำ เรียงตามลำดับรายการ)
 * itemOrder = รายการที่ใช้งานอยู่ตามลำดับ (รายการที่ไม่อยู่ในนี้ = ถูกซ่อน ไม่แสดง)
 */
export function schoolCountRows(
  itemOrder: readonly string[],
  kitTags: ReadonlyMap<string, string[]>,
  hasIds: Iterable<string>,
  added: readonly string[],
): { id: string; tags: string[] }[] {
  const tags = new Map<string, string[]>()
  const put = (id: string, t: string) => {
    const l = tags.get(id) ?? []
    if (!l.includes(t)) l.push(t)
    tags.set(id, l)
  }
  for (const [id, ts] of kitTags) ts.forEach((t) => put(id, t))
  for (const id of hasIds) put(id, TAG_HAS)
  for (const id of added) if (!tags.has(id)) put(id, TAG_ADDED)
  return itemOrder.filter((id) => tags.has(id)).map((id) => ({ id, tags: tags.get(id)! }))
}

/** รูปหุ่นของแต่ละรายการ: ของที่ "คิดต่อจำนวนเด็ก" ในชุด = ตัวหุ่น → รูปของชนิดนั้น · รีโมท Botley มีรูปของตัวเอง */
export function robotItemIcons(types: readonly GroupType[], rules: readonly GroupRule[], items: readonly { id: string; name: string }[]): Map<string, string> {
  const iconOf = new Map(types.map((t) => [t.id, t.icon]))
  const out = new Map<string, string>()
  for (const r of rules) {
    const ic = iconOf.get(r.robotTypeId)
    if (r.basis === 'student' && r.items.length === 1 && ic) out.set(r.items[0], ic)
  }
  for (const it of items) if (it.name.startsWith('รีโมท Botley')) out.set(it.id, 'botley-remote')
  return out
}
