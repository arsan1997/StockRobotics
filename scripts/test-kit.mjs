// ทดสอบการคำนวณชุดอุปกรณ์ (src/lib/kit.ts) — รัน: node scripts/test-kit.mjs
import assert from 'node:assert/strict'
import { addSpare, fillAccessories, groupItems, robotsNeeded, roundsNeeded, splitRobots } from '../src/lib/kit.ts'

let passed = 0
function test(name, fn) {
  try { fn(); passed++; console.log(`ผ่าน  ${name}`) } catch (e) { console.error(`ไม่ผ่าน ${name}\n`, e); process.exitCode = 1 }
}

const it = (id, code, line, extra = {}) => ({ id, code, group_key: 'cg', kit_line_id: line, name: id, unit: 'ชิ้น', icon: 'box', is_robot: false, variant: 0, sort: 0, active: true, ...extra })
const ln = (id, mode, per, for_code = null, sort = 0, active = true) => ({ id, group_key: 'cg', name: id, unit: 'ชิ้น', icon: 'box', mode, per, for_code, note: null, sort, active })
const items = [
  it('bat', 'cg_bat', null, { is_robot: true, sort: 1 }),
  it('chg', 'cg_chg', null, { is_robot: true, sort: 2 }),
  it('fv', 'cg_field_v', 'field', { variant: 1 }),
  it('fm', 'cg_field_m', 'field', { variant: 2 }),
  it('usb', 'cg_cable', 'usb'),
  it('batt', 'cg_batt', 'batt'),
  it('chr', 'cg_charger', 'chr'),
]
const lines = [ln('field', 'robot', 1, null, 1), ln('usb', 'robot', 1, 'cg_chg', 2), ln('batt', 'trip', 12, 'cg_bat', 3), ln('chr', 'trip', 1, 'cg_bat', 4)]

test('ใส่ถ่าน 10 ตัว: สนาม 10, ถ่าน 12, ที่ชาร์จ 1, ไม่มีสาย USB', () => {
  const r = fillAccessories({ group: 'cg', items, lines, robots: { bat: 10 } })
  assert.deepEqual(r, { fv: 10, fm: 0, usb: 0, batt: 12, chr: 1 })
})

test('ใส่ถ่าน 30 ตัว ก็ยังได้ถ่าน 12 ก้อน (ต่อครั้ง)', () => {
  const r = fillAccessories({ group: 'cg', items, lines, robots: { bat: 30 } })
  assert.equal(r.batt, 12)
  assert.equal(r.chr, 1)
})

test('ชาร์จ 8 + สำรอง 2: สาย USB 10, สนาม 10', () => {
  const r = fillAccessories({ group: 'cg', items, lines, robots: { chg: 8 }, spare: 2 })
  assert.equal(r.usb, 10)
  assert.equal(r.fv, 10)
  assert.equal(r.batt, 0)
})

test('ไวนิลไม่พอ → เติมแผ่นรองเมาส์ (จำกัดตามที่มี)', () => {
  const stock = { fv: 6, fm: 20, usb: 99, batt: 99, chr: 9 }
  const r = fillAccessories({ group: 'cg', items, lines, robots: { bat: 10 }, avail: (id) => stock[id] ?? 0 })
  assert.equal(r.fv, 6)
  assert.equal(r.fm, 4)
})

test('ของไม่พอทั้งสองแบบ → ใส่เท่าที่มี', () => {
  const stock = { fv: 3, fm: 2 }
  const r = fillAccessories({ group: 'cg', items, lines, robots: { bat: 10 }, avail: (id) => stock[id] ?? 0 })
  assert.equal(r.fv, 3)
  assert.equal(r.fm, 2)
  assert.equal(r.batt, 0)
})

test('ไม่จำกัด: สนามทั้งหมดไปไวนิล', () => {
  const r = fillAccessories({ group: 'cg', items, lines, robots: { bat: 4, chg: 4 } })
  assert.equal(r.fv, 8)
  assert.equal(r.fm, 0)
  assert.equal(r.usb, 4)
})

test('บรรทัดที่แก้เองไม่ถูกเติมทับ', () => {
  const r = fillAccessories({ group: 'cg', items, lines, robots: { bat: 10 }, skip: new Set(['batt']) })
  assert.equal('batt' in r, false)
  assert.equal(r.chr, 1)
})

test('บรรทัดที่ลบแล้ว (active=false) ไม่คิด', () => {
  const r = fillAccessories({ group: 'cg', items, lines: lines.map((l) => (l.id === 'chr' ? { ...l, active: false } : l)), robots: { bat: 5 } })
  assert.equal('chr' in r, false)
})

test('ไม่มีหุ่น → อุปกรณ์เป็น 0 ทั้งหมด', () => {
  const r = fillAccessories({ group: 'cg', items, lines, robots: {}, spare: 2 })
  assert.deepEqual(r, { fv: 0, fm: 0, usb: 0, batt: 0, chr: 0 })
})

test('จำนวนต่อหุ่นมากกว่า 1', () => {
  const r = fillAccessories({ group: 'cg', items, lines: [ln('usb', 'robot', 2, null, 1)], robots: { bat: 3 } })
  assert.equal(r.usb, 6)
})

test('เรียงของ: หุ่นก่อน แล้วตามบรรทัดชุด', () => {
  const g = groupItems(items, lines, 'cg')
  assert.deepEqual(g.robots.map((x) => x.id), ['bat', 'chg'])
  assert.deepEqual(g.acc.map((x) => x.id), ['fv', 'fm', 'usb', 'batt', 'chr'])
})

test('ต้องพาไป = เด็ก − ของโรงเรียน', () => {
  assert.equal(robotsNeeded(46, 20), 26)
  assert.equal(robotsNeeded(10, 30), 0)
})

test('แบ่งหุ่นตามที่มี เว้นให้ชุดสำรอง', () => {
  const stock = { bat: 20, chg: 24 }
  assert.deepEqual(splitRobots(26, ['bat', 'chg'], (id) => stock[id], 2), { bat: 20, chg: 6 })
  assert.deepEqual(splitRobots(100, ['bat', 'chg'], (id) => stock[id], 2), { bat: 20, chg: 22 })
})

test('จำนวนรอบ', () => {
  assert.equal(roundsNeeded(46, 46), 1)
  assert.equal(roundsNeeded(148, 90), 2)
  assert.equal(roundsNeeded(10, 0), 0)
})

test('เพิ่มหุ่นสำรองลงแบบที่ยังเหลือ', () => {
  const stock = { bat: 20, chg: 24 }
  assert.deepEqual(addSpare({ bat: 20, chg: 6 }, ['bat', 'chg'], (id) => stock[id], 2), { bat: 20, chg: 8 })
})

console.log(`\nผ่าน ${passed} ข้อ`)
