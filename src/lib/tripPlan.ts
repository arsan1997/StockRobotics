/* =========================================================
   ไปทดสอบ: คำนวณของที่ต้องพาไป ต่อชนิดหุ่น ต่อบรรทัดในชุด แล้วรวมเป็นรายการต่ออุปกรณ์
   - ต้องใช้ (need) = kitCalc แบบ 'test' (เด็ก + ชุดสำรอง, บรรทัด both/test, บรรทัดคงที่ครั้งเดียว)
   - โรงเรียนมีแล้ว (has) = ของที่โรงเรียนมี หักได้ครั้งเดียวต่อรายการ (ถ้าหลายบรรทัดใช้ของเดียวกัน)
   - ต้องพาไป (auto) = max(0, need − has) · แก้เองได้ (overrides)
   - บรรทัดเลือกได้หลายแบบ: แบ่งให้แบบแรกก่อนเท่าที่พร้อมใช้ (แก้เองได้ splits)
   โค้ดล้วน — `node scripts/test-trip-plan.mjs` import ตรงได้
   ========================================================= */
import { isChoiceRule, kitCalc } from './kitCalc.ts'
import type { KitItem, KitRule } from './kitCalc.ts'
import { defaultSplit } from './kitFill.ts'

export interface PlanSectionInput {
  /** ใช้เป็นส่วนหน้าของรหัสบรรทัด (เช่น robot_type_id) */
  key: string
  rules: KitRule[]
  spare: number
}

export interface PlanRow {
  /** `${section.key}|${rule.id}` */
  id: string
  rule: KitRule
  isChoice: boolean
  /** รายการที่ยังใช้งานอยู่ของบรรทัดนี้ */
  itemIds: string[]
  need: number
  has: number
  auto: number
  bring: number
  /** ส่วนแบ่งของแต่ละแบบ (เฉพาะบรรทัดเลือกได้หลายแบบ) */
  parts: number[] | null
  /** ส่วนที่หักจากของที่โรงเรียนมี แยกตามรายการ */
  hasBy: Map<string, number>
}

export interface PlanSection {
  key: string
  spare: number
  /** null = ชุดคิดวนกัน คำนวณไม่ได้ */
  rows: PlanRow[] | null
}

export interface TripItemLine {
  item_id: string
  needed: number
  school_has: number
  planned: number
}

export interface TripPlanInput {
  sections: PlanSectionInput[]
  items: ReadonlyMap<string, KitItem>
  students: number
  schoolHas: ReadonlyMap<string, number>
  ready: (itemId: string) => number
  overrides?: Readonly<Record<string, number>>
  splits?: Readonly<Record<string, number[]>>
  extras?: { item_id: string; qty: number }[]
}

export interface TripPlan {
  sections: PlanSection[]
  items: TripItemLine[]
  /** ต้องพาไปรวมต่อรายการ (ใช้เทียบกับของพร้อมใช้) */
  used: Map<string, number>
  /** รายการที่ของพร้อมใช้ไม่พอ: [item_id, ขาดเท่าไร] */
  short: [string, number][]
  /** บรรทัดเลือกได้หลายแบบที่แบ่งแล้วรวมไม่เท่ากับต้องพาไป */
  badSplits: string[]
}

const add = (m: Map<string, number>, id: string, n: number) => m.set(id, (m.get(id) ?? 0) + n)

export function buildTripPlan(input: TripPlanInput): TripPlan {
  const { items, students, schoolHas, ready } = input
  const overrides = input.overrides ?? {}
  const splits = input.splits ?? {}
  const hasLeft = new Map(schoolHas)
  const used = new Map<string, number>()
  const needed = new Map<string, number>()
  const hasUsed = new Map<string, number>()
  const order: string[] = []
  const touch = (id: string) => {
    if (!order.includes(id)) order.push(id)
  }
  const badSplits: string[] = []

  const sections: PlanSection[] = input.sections.map((s) => {
    const calc = kitCalc(s.rules, items, 'test', students, s.spare)
    if (!calc) return { key: s.key, spare: s.spare, rows: null }
    const rows: PlanRow[] = []
    for (const rule of s.rules) {
      const need = calc.perRule.get(rule.id)
      if (need === undefined) continue // ไม่ใช้ตอนไปทดสอบ / ของถูกซ่อน
      const itemIds = rule.items.filter((id) => items.get(id)?.active)
      const id = `${s.key}|${rule.id}`
      // หักของที่โรงเรียนมี (ครั้งเดียวต่อรายการ)
      const hasBy = new Map<string, number>()
      let left = need
      for (const it of itemIds) {
        const h = Math.min(left, hasLeft.get(it) ?? 0)
        if (h > 0) {
          hasBy.set(it, h)
          hasLeft.set(it, (hasLeft.get(it) ?? 0) - h)
          left -= h
        }
      }
      const has = need - left
      const auto = Math.max(0, need - has)
      const bring = Math.max(0, overrides[id] ?? auto)
      const choice = isChoiceRule(rule)
      let parts: number[] | null = null
      if (choice) {
        const custom = splits[id]
        parts = custom && custom.length === itemIds.length ? custom.map((v) => Math.max(0, v)) : defaultSplit(bring, itemIds, ready, new Map(used))
        if (parts.reduce((a, b) => a + b, 0) !== bring) badSplits.push(id)
        itemIds.forEach((it, k) => add(used, it, parts![k]))
      } else if (itemIds[0]) {
        add(used, itemIds[0], bring)
      }
      // ต้องใช้/โรงเรียนมี ต่อรายการ (บรรทัดเลือกได้: ต้องใช้ = ส่วนที่พา + ส่วนที่โรงเรียนมีของแบบนั้น)
      itemIds.forEach((it, k) => {
        touch(it)
        const h = hasBy.get(it) ?? 0
        add(hasUsed, it, h)
        add(needed, it, choice ? (parts![k] ?? 0) + h : need)
      })
      rows.push({ id, rule, isChoice: choice, itemIds, need, has, auto, bring, parts, hasBy })
    }
    return { key: s.key, spare: s.spare, rows }
  })

  for (const x of input.extras ?? []) {
    if (!x.item_id || !(x.qty > 0)) continue
    touch(x.item_id)
    add(used, x.item_id, x.qty)
    add(needed, x.item_id, x.qty)
  }

  const tripItems: TripItemLine[] = order
    .map((id) => ({ item_id: id, needed: needed.get(id) ?? 0, school_has: hasUsed.get(id) ?? 0, planned: used.get(id) ?? 0 }))
    .filter((l) => l.needed > 0 || l.planned > 0)
  const short: [string, number][] = [...used].filter(([id, n]) => n > ready(id)).map(([id, n]) => [id, n - ready(id)])
  return { sections, items: tripItems, used, short, badSplits }
}

/** จำนวนเด็กที่ใช้คิด: ห้องที่เด็กมากที่สุด หรือรวมทุกห้องที่เลือก */
export function studentBasis(counts: number[], mode: 'largest_room' | 'all_rooms'): number {
  if (!counts.length) return 0
  return mode === 'all_rooms' ? counts.reduce((a, b) => a + b, 0) : Math.max(0, ...counts)
}

/** สรุปผลตอนกลับ: ครบ หรือ "หาย X · เสีย Y" */
export function returnResult(lines: { broken: number; lost: number }[]): string | null {
  const lost = lines.reduce((a, l) => a + (l.lost || 0), 0)
  const broken = lines.reduce((a, l) => a + (l.broken || 0), 0)
  return lost || broken ? `หาย ${lost} · เสีย ${broken}` : null
}

/** ตรวจตอนกลับไม่ครบ: ดี = พาไป − เสีย − หาย ต้องไม่ติดลบ */
export function returnLines(
  taken: { item_id: string; taken: number }[],
  input: Readonly<Record<string, { broken: number; lost: number }>>,
): { lines: { item_id: string; good: number; broken: number; lost: number }[]; bad: string[] } {
  const bad: string[] = []
  const lines = taken.map((t) => {
    const b = Math.max(0, input[t.item_id]?.broken ?? 0)
    const l = Math.max(0, input[t.item_id]?.lost ?? 0)
    const good = t.taken - b - l
    if (good < 0) bad.push(t.item_id)
    return { item_id: t.item_id, good, broken: b, lost: l }
  })
  return { lines, bad }
}
