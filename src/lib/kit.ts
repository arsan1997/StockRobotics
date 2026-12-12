// คำนวณชุดอุปกรณ์ (ไม่มีการเรียกฐานข้อมูล — ทดสอบได้ด้วย node scripts/test-kit.mjs)
import type { Item, KitLine } from './types'

const bySort = (a: { sort: number }, b: { sort: number }) => a.sort - b.sort

/** ของในกลุ่มหุ่น: หุ่นก่อน แล้วอุปกรณ์ตามลำดับบรรทัดในชุด (สนาม: ไวนิล → แผ่นรองเมาส์) */
export function groupItems(items: Item[], lines: KitLine[], group: string) {
  const act = items.filter((i) => i.group_key === group && i.active)
  const robots = act.filter((i) => i.is_robot).sort(bySort)
  const lineOrder = new Map(
    lines.filter((l) => l.group_key === group).sort(bySort).map((l, idx) => [l.id, idx] as const),
  )
  const acc = act
    .filter((i) => !i.is_robot)
    .sort(
      (a, b) =>
        (lineOrder.get(a.kit_line_id ?? '') ?? 999) - (lineOrder.get(b.kit_line_id ?? '') ?? 999) ||
        a.variant - b.variant ||
        a.sort - b.sort,
    )
  return { robots, acc }
}

export interface FillInput {
  group: string
  items: Item[]
  lines: KitLine[]
  /** จำนวนหุ่นแต่ละแบบ (item id → จำนวน) */
  robots: Record<string, number>
  /** หุ่นสำรอง: บวกเพิ่มให้บรรทัด "ต่อหุ่น" (เฉพาะเมื่อมีหุ่นแบบนั้น) */
  spare?: number
  /** ไม่เกินของที่มี (ไม่ใส่ = ไม่จำกัด) */
  avail?: (itemId: string) => number
  /** ของที่ผู้ใช้แก้เองแล้ว ไม่เติมทับ */
  skip?: Set<string>
}

/** เติมอุปกรณ์ตามจำนวนหุ่นและกติกาในชุด → item id → จำนวน (เฉพาะของที่ไม่ได้ skip) */
export function fillAccessories(inp: FillInput): Record<string, number> {
  const { group, items, lines, robots, spare = 0, avail, skip } = inp
  const out: Record<string, number> = {}
  const robotItems = items.filter((i) => i.group_key === group && i.is_robot && i.active)
  const total = robotItems.reduce((a, r) => a + (robots[r.id] ?? 0), 0)
  const byCode = (code: string) => {
    const r = robotItems.find((x) => x.code === code)
    return r ? robots[r.id] ?? 0 : 0
  }
  for (const line of lines.filter((l) => l.group_key === group && l.active).sort(bySort)) {
    const its = items.filter((i) => i.kit_line_id === line.id && i.active).sort((a, b) => a.variant - b.variant || a.sort - b.sort)
    if (!its.length) continue
    const base = line.for_code ? byCode(line.for_code) : total
    let need = 0
    if (base > 0) need = line.mode === 'trip' ? line.per : (base + spare) * line.per
    let left = need
    its.forEach((it, idx) => {
      const last = idx === its.length - 1
      const cap = avail ? Math.max(0, avail(it.id)) : Infinity
      // แบบแรกๆ ใส่ได้ไม่เกินที่มี ที่เหลือไปแบบถัดไป · แบบสุดท้ายรับที่เหลือ (ถ้าไม่จำกัด)
      const v = last && !avail ? left : Math.min(left, cap)
      if (!skip?.has(it.id)) out[it.id] = v
      left -= v
    })
  }
  return out
}

/** หุ่นที่ต้องพาไป = เด็ก − หุ่นที่โรงเรียนมี (ไม่ติดลบ) */
export const robotsNeeded = (kids: number, schoolHas: number) => Math.max(0, kids - schoolHas)

/** แบ่งจำนวนหุ่นที่ต้องพาไปลงแต่ละแบบ ตามที่สำนักงานมี โดยเว้นไว้ให้ชุดสำรอง */
export function splitRobots(need: number, robotIds: string[], avail: (id: string) => number, reserve: number) {
  const room = robotIds.reduce((a, id) => a + Math.max(0, avail(id)), 0)
  let left = Math.max(0, Math.min(need, room - reserve))
  const out: Record<string, number> = {}
  for (const id of robotIds) {
    const v = Math.min(left, Math.max(0, avail(id)))
    out[id] = v
    left -= v
  }
  return out
}

/** ต้องแบ่งกี่รอบ: เด็ก ÷ หุ่นทั้งหมดที่หน้างาน (ปัดขึ้น) */
export const roundsNeeded = (kids: number, robotsAtSite: number) => (robotsAtSite > 0 ? Math.ceil(kids / robotsAtSite) : 0)

/** เพิ่มหุ่นสำรองลงในหุ่นแบบแรกๆ ที่ยังมีของเหลือ (ตอนออกเดินทาง) */
export function addSpare(robots: Record<string, number>, robotIds: string[], avail: (id: string) => number, spare: number) {
  const out = { ...robots }
  let left = spare
  for (const id of robotIds) {
    if (left <= 0) break
    const room = Math.max(0, avail(id) - (out[id] ?? 0))
    const add = Math.min(left, room)
    out[id] = (out[id] ?? 0) + add
    left -= add
  }
  return out
}

/** บรรทัดในชุดอุปกรณ์ (ที่ยังใช้อยู่) พร้อมของที่นับสต็อกของแต่ละบรรทัด */
export function kitRows(items: Item[], lines: KitLine[], group: string) {
  return lines
    .filter((l) => l.group_key === group && l.active)
    .sort(bySort)
    .map((line) => ({
      line,
      items: items.filter((i) => i.kit_line_id === line.id && i.active).sort((a, b) => a.variant - b.variant || a.sort - b.sort),
    }))
    .filter((r) => r.items.length > 0)
}

/** ชื่อแบบย่อของของในบรรทัดที่มีหลายแบบ (สนามไวนิล → ไวนิล) */
export const variantLabel = (item: Item, line: KitLine) => item.name.replace(line.name, '').trim() || item.name
