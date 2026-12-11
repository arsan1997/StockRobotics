/* =========================================================
   แปลงผลคำนวณชุด (kitCalc) เป็นจำนวนต่อรายการอุปกรณ์ ใช้ตอน "ให้เป็นชุด" / ไปทดสอบ
   - บรรทัดปกติ: ได้จำนวนตามที่คำนวณ
   - บรรทัดเลือกได้หลายแบบ (เช่น สนาม ไวนิล/แผ่นรองเมาส์): แบ่งให้แบบแรกก่อนเท่าที่พร้อมใช้ ที่เหลือเป็นแบบถัดไป
     (แบบสุดท้ายรับส่วนที่เหลือทั้งหมด แม้จะเกินที่มี — ให้หน้าเว็บเตือนเอง)
   โค้ดล้วน ไม่ใช้ syntax เฉพาะ TS — `node scripts/test-kit-fill.mjs` import ตรงได้
   ========================================================= */
import type { KitLine } from './kitCalc.ts'

export interface ChoiceSplit {
  key: string
  name: string
  unit: string
  itemIds: string[]
  total: number
  /** จำนวนของแต่ละแบบ (ตามลำดับ itemIds) */
  parts: number[]
}

export interface KitFill {
  /** จำนวนจากบรรทัดปกติ ต่อรายการ */
  fixed: Map<string, number>
  choices: ChoiceSplit[]
}

/** ค่าเริ่มต้นของการแบ่ง: แบบแรกก่อนเท่าที่พร้อมใช้ (หักที่บรรทัดอื่นใช้ไปแล้ว) */
export function defaultSplit(total: number, itemIds: string[], available: (id: string) => number, used: Map<string, number>): number[] {
  let left = total
  return itemIds.map((id, k) => {
    const v = k === itemIds.length - 1 ? left : Math.min(left, Math.max(0, available(id) - (used.get(id) ?? 0)))
    left -= v
    used.set(id, (used.get(id) ?? 0) + v)
    return v
  })
}

export function fillFromKit(list: readonly KitLine[], available: (id: string) => number): KitFill {
  const fixed = new Map<string, number>()
  for (const l of list) if (!l.isChoice && l.n > 0) fixed.set(l.key, (fixed.get(l.key) ?? 0) + l.n)
  const used = new Map(fixed)
  const choices: ChoiceSplit[] = list
    .filter((l) => l.isChoice && l.n > 0)
    .map((l) => ({
      key: l.key,
      name: l.name,
      unit: l.unit,
      itemIds: l.itemIds,
      total: l.n,
      parts: defaultSplit(l.n, l.itemIds, available, used),
    }))
  return { fixed, choices }
}

/** รวมเป็นจำนวนต่อรายการ (บรรทัดปกติ + ส่วนที่แบ่งของแต่ละแบบ) */
export function fillTotals(fill: KitFill): Map<string, number> {
  const out = new Map(fill.fixed)
  for (const c of fill.choices) c.itemIds.forEach((id, k) => out.set(id, (out.get(id) ?? 0) + (c.parts[k] ?? 0)))
  for (const [id, n] of out) if (n <= 0) out.delete(id)
  return out
}
