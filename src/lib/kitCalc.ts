/* =========================================================
   คำนวณชุดอุปกรณ์ตามชนิดหุ่น (ใช้ร่วมกันหลายหน้า: จัดการอุปกรณ์, ไปทดสอบ, ให้โรงเรียน)
   - ไฟล์นี้ต้องเป็นโค้ดล้วน ไม่พึ่ง React/Supabase และไม่ใช้ syntax เฉพาะ TS (enum ฯลฯ)
     เพื่อให้ `node scripts/test-kit-calc.mjs` import ตรงได้
   ========================================================= */

export type KitBasis = 'student' | 'item' | 'fixed'
export type KitAppliesTo = 'both' | 'test' | 'give'
/** test = ไปทดสอบ (เด็ก + ชุดสำรอง) / give = ให้โรงเรียน (จำนวนชุด) */
export type KitMode = 'test' | 'give'

export interface KitItem {
  id: string
  name: string
  unit: string
  /** false = ซ่อน → ไม่ถูกคำนวณ */
  active: boolean
}

export interface KitRule {
  id: string
  /** 1 รายการ = บรรทัดปกติ / 2+ รายการ = เลือกได้หลายแบบ (ต้องมี label) */
  items: string[]
  label: string | null
  basis: KitBasis
  baseItemId: string | null
  qty: number
  per: number
  appliesTo: KitAppliesTo
}

export interface KitLine {
  /** รหัสอุปกรณ์ (บรรทัดปกติ) หรือ "g:<รหัสที่เลือกได้เรียงกัน>" (เลือกได้หลายแบบ) */
  key: string
  isChoice: boolean
  /** รหัสอุปกรณ์ที่ยังใช้งานอยู่ของบรรทัดนี้ */
  itemIds: string[]
  name: string
  unit: string
  /** จำนวนรวม (ปัดขึ้นทีละบรรทัดแล้วรวม) */
  n: number
  /** จำนวนของแต่ละบรรทัดที่รวมกัน */
  parts: number[]
  ruleIds: string[]
}

export interface KitCalcResult {
  list: KitLine[]
  /** จำนวน "เด็ก" ที่ใช้คิด (ไปทดสอบ = เด็ก + ชุดสำรอง / ให้โรงเรียน = จำนวนชุด) */
  students: number
  /** จำนวนของแต่ละบรรทัด (ตาม rule id) */
  perRule: Map<string, number>
  /** ฐานที่บรรทัดนี้ใช้คิด (เด็ก / จำนวนของรายการฐาน / 1 ถ้าคงที่) */
  baseOf: (rule: KitRule) => number
}

const EPS = 1e-9
/** ปัดขึ้น (กันเศษทศนิยมลอย เช่น 0.1 * 3) */
export const roundUp = (x: number): number => Math.ceil(x - EPS)

export const isChoiceRule = (r: KitRule): boolean => r.items.length > 1

/** ชื่อสั้นของแต่ละแบบ: ตัดคำหน้า (ชื่อเรียกรวม) และคำท้ายที่ซ้ำกันออก — "สนามไวนิล Botley" → "ไวนิล" */
export function choiceShortNames(label: string | null, names: string[]): string[] {
  const words = names.map((n) => n.split(' '))
  let k = 0
  if (words.length > 1) {
    while (words.every((w) => w.length - k > 1 && w[w.length - 1 - k] === words[0][words[0].length - 1 - k])) k++
  }
  return words.map((w, i) => {
    const s = w.slice(0, w.length - k).join(' ')
    const t = label && s.startsWith(label) ? s.slice(label.length).trim() : s
    return t || names[i]
  })
}

/** เช่น "สนาม (ไวนิลหรือแผ่นรองเมาส์)" */
export function choiceName(label: string | null, names: string[]): string {
  return `${label ?? ''} (${choiceShortNames(label, names).join('หรือ')})`
}

/**
 * คำนวณทั้งชุด
 * - mode 'test': เด็ก n คน + ชุดสำรอง (คิดเหมือนเด็กเพิ่ม)
 * - mode 'give': ให้โรงเรียน n ชุด (1 ชุด = คิดเหมือนเด็ก 1 คน) ไม่มีชุดสำรอง
 * - บรรทัด 'fixed' ได้ qty ครั้งเดียวต่อการไป/การให้
 * - ใช้เฉพาะบรรทัดที่ applies_to ตรงกับ mode (หรือ both)
 * - อุปกรณ์ที่ซ่อน = 0 (บรรทัดที่คิดจากของที่ซ่อนก็ได้ 0)
 * - ปัดขึ้นทีละบรรทัด แล้วรวมบรรทัดของอุปกรณ์เดียวกัน
 * คืน null ถ้ามีบรรทัดที่คิดวนกัน
 */
export function kitCalc(
  rules: readonly KitRule[],
  items: ReadonlyMap<string, KitItem>,
  mode: KitMode,
  n: number,
  spare: number = 0,
): KitCalcResult | null {
  const isActive = (id: string | null): boolean => id != null && items.get(id)?.active === true
  const act: { rule: KitRule; vis: string[] }[] = []
  for (const rule of rules) {
    const vis = rule.items.filter(isActive)
    if (vis.length > 0 && (rule.appliesTo === 'both' || rule.appliesTo === mode)) act.push({ rule, vis })
  }
  const students = mode === 'test' ? n + spare : n
  const memo = new Map<string, number>()
  const perRule = new Map<string, number>()
  let loop = false

  // จำนวนรวมของอุปกรณ์ id (จากบรรทัดปกติของอุปกรณ์นั้น)
  const total = (id: string, stack: string[]): number => {
    const m = memo.get(id)
    if (m !== undefined) return m
    if (stack.includes(id)) {
      loop = true
      return 0
    }
    let s = 0
    for (const a of act) {
      if (!isChoiceRule(a.rule) && a.rule.items[0] === id) s += ruleQty(a.rule, [...stack, id])
    }
    memo.set(id, s)
    return s
  }
  const baseOf = (r: KitRule, stack: string[] = []): number => {
    if (r.basis === 'student') return students
    if (r.basis === 'fixed') return 1
    return isActive(r.baseItemId) ? total(r.baseItemId as string, stack) : 0
  }
  const ruleQty = (r: KitRule, stack: string[]): number => {
    const done = perRule.get(r.id)
    if (done !== undefined) return done
    const v = r.basis === 'fixed' ? roundUp(r.qty) : roundUp((baseOf(r, stack) * r.qty) / r.per)
    perRule.set(r.id, v)
    return v
  }

  const list: KitLine[] = []
  for (const { rule, vis } of act) {
    const choice = isChoiceRule(rule)
    const v = ruleQty(rule, choice ? [] : [rule.items[0]])
    const key = choice ? 'g:' + [...vis].sort().join(',') : rule.items[0]
    let line = list.find((x) => x.key === key)
    if (!line) {
      const names = vis.map((id) => items.get(id)?.name ?? '')
      line = {
        key,
        isChoice: choice,
        itemIds: vis,
        name: choice ? choiceName(rule.label, names) : names[0],
        unit: items.get(vis[0])?.unit ?? '',
        n: 0,
        parts: [],
        ruleIds: [],
      }
      list.push(line)
    }
    line.n += v
    line.parts.push(v)
    line.ruleIds.push(rule.id)
  }
  return loop ? null : { list, students, perRule, baseOf: (r: KitRule) => baseOf(r) }
}

/**
 * บรรทัดที่จะถูกลบไปด้วยเมื่อลบบรรทัด ruleId (ทำแบบเดียวกับ admin_delete_kit_rule บนเซิร์ฟเวอร์):
 * ทุกบรรทัดในชุดที่คิดจากอุปกรณ์ของบรรทัดที่ถูกลบ ต่อเนื่องเป็นทอดๆ — ไม่รวมตัว ruleId เอง
 * (บรรทัดเลือกได้หลายแบบไม่มีบรรทัดที่คิดต่อจากมัน)
 */
export function dependentRules(rules: readonly KitRule[], ruleId: string): KitRule[] {
  const start = rules.find((r) => r.id === ruleId)
  if (!start) return []
  const doomed = new Set<string>([start.id])
  const queue: KitRule[] = [start]
  const out: KitRule[] = []
  while (queue.length > 0) {
    const d = queue.shift() as KitRule
    if (isChoiceRule(d)) continue
    for (const r of rules) {
      if (!doomed.has(r.id) && r.basis === 'item' && r.baseItemId === d.items[0]) {
        doomed.add(r.id)
        out.push(r)
        queue.push(r)
      }
    }
  }
  return out
}
