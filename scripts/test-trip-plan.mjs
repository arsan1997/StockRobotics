// ทดสอบการคำนวณของที่ต้องพาไปทดสอบ (src/lib/tripPlan.ts) — รัน: node scripts/test-trip-plan.mjs
import assert from 'node:assert/strict'
import { buildTripPlan, studentBasis, returnLines, returnResult } from '../src/lib/tripPlan.ts'

let passed = 0
function test(name, fn) {
  try { fn(); passed++; console.log(`ผ่าน  ${name}`) } catch (e) { console.error(`ไม่ผ่าน ${name}\n`, e); process.exitCode = 1 }
}
const I = (id, name, unit, active = true) => [id, { id, name, unit, active }]
const items = new Map([
  I('cgc', 'หุ่น Code & Go (ชาร์จ)', 'ตัว'), I('cgcc', 'สายชาร์จ Code & Go', 'เส้น'),
  I('cgfv', 'สนามไวนิล Code & Go', 'แผ่น'), I('cgfm', 'สนามแผ่นรองเมาส์ Code & Go', 'แผ่น'),
  I('cgb', 'หุ่น Code & Go (ใส่ถ่าน)', 'ตัว'), I('bat', 'ถ่านชาร์จ', 'ก้อน'),
  I('bz', 'หุ่น Botzees', 'ตัว'), I('mb', 'หุ่น mBot2', 'ตัว'), I('tab', 'แท็บเล็ต', 'เครื่อง'), I('tabc', 'สายชาร์จแท็บเล็ต', 'เส้น'),
])
const R = (id, its, basis, base, qty, appliesTo = 'both', label = null) => ({ id, items: [].concat(its), basis, baseItemId: base, qty, per: 1, appliesTo, label })
const CGC = { key: 'cgc', spare: 2, rules: [R('a1', 'cgc', 'student', null, 1), R('a2', 'cgcc', 'item', 'cgc', 1), R('a3', ['cgfv', 'cgfm'], 'item', 'cgc', 1, 'both', 'สนาม')] }
const CGB = { key: 'cgb', spare: 2, rules: [R('b1', 'cgb', 'student', null, 1), R('b3', 'bat', 'fixed', null, 12, 'give')] }
const BZ = { key: 'bz', spare: 2, rules: [R('z1', 'bz', 'student', null, 1), R('z3', 'tab', 'item', 'bz', 1), R('z4', 'tabc', 'item', 'tab', 1)] }
const MB = { key: 'mb', spare: 2, rules: [R('m1', 'mb', 'student', null, 1), R('m3', 'tab', 'item', 'mb', 1)] }
const ready = (m) => (id) => m[id] ?? 0
const byId = (p) => Object.fromEntries(p.items.map((l) => [l.item_id, [l.needed, l.school_has, l.planned]]))

test('ห้องใหญ่สุด 30 + สำรอง 2, โรงเรียนมีหุ่น 10 สายชาร์จ 10 ไวนิล 10 → ตามแบบ', () => {
  const p = buildTripPlan({ sections: [CGC], items, students: 30, schoolHas: new Map([['cgc', 10], ['cgcc', 10], ['cgfv', 10]]), ready: ready({ cgc: 26, cgcc: 30, cgfv: 20, cgfm: 15 }) })
  const rows = p.sections[0].rows
  assert.deepEqual(rows.map((r) => [r.need, r.has, r.bring]), [[32, 10, 22], [32, 10, 22], [32, 10, 22]])
  assert.deepEqual(rows[2].parts, [20, 2]) // ไวนิลพร้อมใช้ 20 → ที่เหลือแผ่นรองเมาส์
  assert.deepEqual(byId(p), { cgc: [32, 10, 22], cgcc: [32, 10, 22], cgfv: [30, 10, 20], cgfm: [2, 0, 2] })
  assert.deepEqual(p.short, [])
})
test('ไปทดสอบไม่คิดถ่าน "ให้โรงเรียนเท่านั้น"', () => {
  const p = buildTripPlan({ sections: [CGB], items, students: 20, schoolHas: new Map(), ready: ready({ cgb: 50 }) })
  assert.deepEqual(byId(p), { cgb: [22, 0, 22] })
})
test('แท็บเล็ตใช้หลายชุด → รวม และหักของที่โรงเรียนมีครั้งเดียว', () => {
  const p = buildTripPlan({ sections: [BZ, MB], items, students: 10, schoolHas: new Map([['tab', 5]]), ready: ready({ tab: 100, tabc: 100, bz: 100, mb: 100 }) })
  // Botzees: แท็บเล็ต 12 − มี 5 = 7 · สายชาร์จแท็บเล็ต 12 (คิดจากแท็บเล็ตที่ต้องใช้) · mBot2: แท็บเล็ต 12 (หักไปแล้ว)
  assert.deepEqual(byId(p).tab, [24, 5, 19])
  assert.deepEqual(byId(p).tabc, [12, 0, 12])
})
test('แก้ต้องพาไปเอง + ของอื่นเพิ่มเอง + ของไม่พอ', () => {
  const p = buildTripPlan({
    sections: [CGC], items, students: 30, schoolHas: new Map(), ready: ready({ cgc: 26, cgcc: 40, cgfv: 40, cgfm: 0, bat: 5 }),
    overrides: { 'cgc|a2': 30 }, extras: [{ item_id: 'bat', qty: 24 }, { item_id: '', qty: 3 }],
  })
  assert.deepEqual(byId(p).cgcc, [32, 0, 30])
  assert.deepEqual(byId(p).bat, [24, 0, 24])
  assert.deepEqual(p.short, [['cgc', 6], ['bat', 19]])
})
test('แบ่งสนามเองรวมไม่เท่า → แจ้ง', () => {
  const p = buildTripPlan({ sections: [CGC], items, students: 10, schoolHas: new Map(), ready: ready({}), splits: { 'cgc|a3': [5, 5] } })
  assert.deepEqual(p.badSplits, ['cgc|a3'])
})
test('ของที่ซ่อนไม่ถูกคำนวณ', () => {
  const hidden = new Map(items); hidden.set('cgcc', { ...items.get('cgcc'), active: false })
  const p = buildTripPlan({ sections: [CGC], items: hidden, students: 10, schoolHas: new Map(), ready: ready({}) })
  assert.equal(byId(p).cgcc, undefined)
})
test('จำนวนเด็ก: ห้องใหญ่สุด / รวม', () => {
  assert.equal(studentBasis([16, 30, 22], 'largest_room'), 30)
  assert.equal(studentBasis([16, 30, 22], 'all_rooms'), 68)
  assert.equal(studentBasis([], 'largest_room'), 0)
})
test('ของกลับ: ดี = พาไป − เสีย − หาย / ติดลบแจ้ง / สรุปผล', () => {
  const r = returnLines([{ item_id: 'a', taken: 35 }, { item_id: 'b', taken: 2 }], { a: { broken: 2, lost: 1 }, b: { broken: 3, lost: 0 } })
  assert.deepEqual(r.lines[0], { item_id: 'a', good: 32, broken: 2, lost: 1 })
  assert.deepEqual(r.bad, ['b'])
  assert.equal(returnResult([{ broken: 2, lost: 1 }]), 'หาย 1 · เสีย 2')
  assert.equal(returnResult([{ broken: 0, lost: 0 }]), null)
})
console.log(`\nผ่าน ${passed} ข้อ${process.exitCode ? ' — มีข้อที่ไม่ผ่าน' : ''}`)
