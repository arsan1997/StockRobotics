// ทดสอบการเติมจำนวนจากชุดอุปกรณ์ (src/lib/kitFill.ts) — รัน: node scripts/test-kit-fill.mjs
import assert from 'node:assert/strict'
import { kitCalc } from '../src/lib/kitCalc.ts'
import { fillFromKit, fillTotals } from '../src/lib/kitFill.ts'

let passed = 0
function test(name, fn) {
  try { fn(); passed++; console.log(`ผ่าน  ${name}`) } catch (e) { console.error(`ไม่ผ่าน ${name}\n`, e); process.exitCode = 1 }
}
const items = new Map([
  ['cgb', { id: 'cgb', name: 'หุ่น Code & Go (ใส่ถ่าน)', unit: 'ตัว', active: true }],
  ['cgfv', { id: 'cgfv', name: 'สนามไวนิล Code & Go', unit: 'แผ่น', active: true }],
  ['cgfm', { id: 'cgfm', name: 'สนามแผ่นรองเมาส์ Code & Go', unit: 'แผ่น', active: true }],
  ['bat', { id: 'bat', name: 'ถ่านชาร์จ', unit: 'ก้อน', active: true }],
])
const R = (id, its, basis, base, qty, appliesTo = 'both', label = null) => ({ id, items: [].concat(its), basis, baseItemId: base, qty, per: 1, appliesTo, label })
const CG = [R('c1', 'cgb', 'student', null, 1), R('c2', ['cgfv', 'cgfm'], 'item', 'cgb', 1, 'both', 'สนาม'), R('c3', 'bat', 'fixed', null, 12, 'give')]
const avail = (m) => (id) => m[id] ?? 0

test('ให้ 10 ชุด Code & Go ใส่ถ่าน: หุ่น 10, ถ่าน 12, สนามไวนิล 10 (ไวนิลพอ)', () => {
  const f = fillFromKit(kitCalc(CG, items, 'give', 10).list, avail({ cgb: 50, cgfv: 30, cgfm: 30, bat: 100 }))
  assert.deepEqual(Object.fromEntries(fillTotals(f)), { cgb: 10, bat: 12, cgfv: 10 })
  assert.deepEqual(f.choices[0].parts, [10, 0])
})
test('ไวนิลไม่พอ → ที่เหลือเป็นแผ่นรองเมาส์', () => {
  const f = fillFromKit(kitCalc(CG, items, 'give', 10).list, avail({ cgfv: 6, cgfm: 30 }))
  assert.deepEqual(f.choices[0].parts, [6, 4])
})
test('ไม่มีทั้งสองแบบ → แบบสุดท้ายรับทั้งหมด (ให้หน้าเว็บเตือน)', () => {
  const f = fillFromKit(kitCalc(CG, items, 'give', 10).list, avail({}))
  assert.deepEqual(f.choices[0].parts, [0, 10])
})
test('ส่วนที่แก้เอง รวมเป็นจำนวนต่อรายการ / 0 ไม่ใส่', () => {
  const f = fillFromKit(kitCalc(CG, items, 'give', 4).list, avail({ cgfv: 10 }))
  f.choices[0].parts = [1, 3]
  f.fixed.set('bat', 0)
  assert.deepEqual(Object.fromEntries(fillTotals(f)), { cgb: 4, cgfv: 1, cgfm: 3 })
})
console.log(`\nผ่าน ${passed} ข้อ${process.exitCode ? ' — มีข้อที่ไม่ผ่าน' : ''}`)
