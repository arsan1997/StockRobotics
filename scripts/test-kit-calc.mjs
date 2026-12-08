// ทดสอบตัวคำนวณชุดอุปกรณ์ (src/lib/kitCalc.ts) — รัน: node scripts/test-kit-calc.mjs
// Node 24 อ่านไฟล์ .ts ได้เลย (ตัด type ออกให้เอง)
import assert from 'node:assert/strict'
import { kitCalc, dependentRules, choiceName } from '../src/lib/kitCalc.ts'

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed++
    console.log(`ผ่าน  ${name}`)
  } catch (e) {
    console.error(`ไม่ผ่าน ${name}\n`, e)
    process.exitCode = 1
  }
}

const mkItems = (list, hidden = []) =>
  new Map(list.map(([id, name, unit]) => [id, { id, name, unit, active: !hidden.includes(id) }]))
const R = (id, items, basis, base, qty, per = 1, appliesTo = 'both', label = null) => ({
  id, items: [].concat(items), basis, baseItemId: base, qty, per, appliesTo, label,
})
const get = (res, key) => res.list.find((l) => l.key === key)?.n

const ITEMS = [
  ['cgb', 'หุ่น Code & Go (ใส่ถ่าน)', 'ตัว'],
  ['cgfv', 'สนามไวนิล Code & Go', 'แผ่น'],
  ['cgfm', 'สนามแผ่นรองเมาส์ Code & Go', 'แผ่น'],
  ['bt', 'หุ่น Botley', 'ตัว'],
  ['btr', 'รีโมท Botley', 'อัน'],
  ['btfv', 'สนามไวนิล Botley', 'แผ่น'],
  ['btfm', 'สนามแผ่นรองเมาส์ Botley', 'แผ่น'],
  ['bz', 'หุ่น Botzees', 'ตัว'],
  ['bzc', 'สายชาร์จหุ่น Botzees', 'เส้น'],
  ['tab', 'แท็บเล็ต', 'เครื่อง'],
  ['tabc', 'สายชาร์จแท็บเล็ต', 'เส้น'],
  ['bat', 'ถ่านชาร์จ', 'ก้อน'],
]
const items = mkItems(ITEMS)

const BOTLEY = [
  R('b1', 'bt', 'student', null, 1),
  R('b2', 'btr', 'item', 'bt', 1),
  R('b3', ['btfv', 'btfm'], 'item', 'bt', 1, 1, 'both', 'สนาม'),
]
const CG_BATT = [
  R('c1', 'cgb', 'student', null, 1),
  R('c2', ['cgfv', 'cgfm'], 'item', 'cgb', 1, 1, 'both', 'สนาม'),
  R('c3', 'bat', 'fixed', null, 12, 1, 'give'),
]
const BOTZEES = [
  R('z1', 'bz', 'student', null, 1),
  R('z2', 'bzc', 'item', 'bz', 1),
  R('z3', 'tab', 'item', 'bz', 1),
  R('z4', 'tabc', 'item', 'tab', 1),
]

test('ไปทดสอบ Botley เด็ก 30 + สำรอง 2 → หุ่น 32 / รีโมท 32 / สนาม 32', () => {
  const r = kitCalc(BOTLEY, items, 'test', 30, 2)
  assert.ok(r)
  assert.equal(r.students, 32)
  assert.equal(get(r, 'bt'), 32)
  assert.equal(get(r, 'btr'), 32)
  assert.equal(get(r, 'g:btfm,btfv'), 32)
  assert.equal(r.list.find((l) => l.isChoice).name, 'สนาม (ไวนิลหรือแผ่นรองเมาส์)')
})

test('ให้โรงเรียน 10 ชุด Code & Go ใส่ถ่าน → หุ่น 10 / สนาม 10 / ถ่าน 12', () => {
  const r = kitCalc(CG_BATT, items, 'give', 10, 2) // ชุดสำรองไม่ใช้ตอนให้โรงเรียน
  assert.ok(r)
  assert.equal(get(r, 'cgb'), 10)
  assert.equal(get(r, 'g:cgfm,cgfv'), 10)
  assert.equal(get(r, 'bat'), 12)
})

test('ไปทดสอบ Code & Go ใส่ถ่าน → ไม่มีถ่าน (ใช้ตอนให้โรงเรียนเท่านั้น)', () => {
  const r = kitCalc(CG_BATT, items, 'test', 30, 2)
  assert.ok(r)
  assert.equal(get(r, 'bat'), undefined)
  assert.equal(get(r, 'cgb'), 32)
})

test('สายชาร์จแท็บเล็ต คิดต่อแท็บเล็ต (Botzees เด็ก 30 + สำรอง 2)', () => {
  const r = kitCalc(BOTZEES, items, 'test', 30, 2)
  assert.ok(r)
  assert.equal(get(r, 'tab'), 32)
  assert.equal(get(r, 'tabc'), 32)
})

test('ปัดขึ้นทีละบรรทัด: สนาม 1 ต่อหุ่น 4 → หุ่น 30 ใช้ 8', () => {
  const r = kitCalc([R('a', 'bt', 'student', null, 1), R('b', 'btfv', 'item', 'bt', 1, 4)], items, 'give', 30)
  assert.equal(get(r, 'btfv'), 8)
})

test('อุปกรณ์เดียวกันหลายบรรทัด → ปัดแต่ละบรรทัดแล้วรวม', () => {
  const rules = [
    R('a', 'bz', 'student', null, 1),
    R('b', 'tab', 'item', 'bz', 1, 4), // 30/4 = 7.5 → 8
    R('c', 'tab', 'fixed', null, 1.5), // 1.5 → 2
  ]
  const r = kitCalc(rules, items, 'give', 30)
  const line = r.list.find((l) => l.key === 'tab')
  assert.equal(line.n, 10)
  assert.deepEqual(line.parts, [8, 2])
})

test('ซ่อนแท็บเล็ต → แท็บเล็ตไม่ถูกคิด และสายชาร์จแท็บเล็ตได้ 0', () => {
  const r = kitCalc(BOTZEES, mkItems(ITEMS, ['tab']), 'test', 30, 2)
  assert.ok(r)
  assert.equal(get(r, 'tab'), undefined)
  assert.equal(get(r, 'tabc'), 0)
  assert.equal(get(r, 'bzc'), 32)
})

test('ซ่อนหุ่น Botley → รีโมท/สนาม ได้ 0', () => {
  const r = kitCalc(BOTLEY, mkItems(ITEMS, ['bt']), 'test', 30, 2)
  assert.equal(get(r, 'bt'), undefined)
  assert.equal(get(r, 'btr'), 0)
  assert.equal(get(r, 'g:btfm,btfv'), 0)
})

test('ซ่อนแบบหนึ่งของ "เลือกได้หลายแบบ" → แบบที่เหลือยังคิด', () => {
  const r = kitCalc(BOTLEY, mkItems(ITEMS, ['btfm']), 'test', 30, 2)
  assert.equal(get(r, 'g:btfv'), 32)
})

test('คิดวนกัน → null', () => {
  const rules = [R('a', 'bt', 'student', null, 1), R('b', 'btr', 'item', 'tab', 1), R('c', 'tab', 'item', 'btr', 1)]
  assert.equal(kitCalc(rules, items, 'test', 30, 2), null)
})

test('ลบหุ่น Botzees → ลบสายชาร์จ, แท็บเล็ต และสายชาร์จแท็บเล็ตไปด้วย', () => {
  assert.deepEqual(dependentRules(BOTZEES, 'z1').map((r) => r.id).sort(), ['z2', 'z3', 'z4'])
  assert.deepEqual(dependentRules(BOTZEES, 'z3').map((r) => r.id), ['z4'])
  assert.deepEqual(dependentRules(BOTLEY, 'b3'), [])
})

test('ชื่อเลือกได้หลายแบบ', () => {
  assert.equal(choiceName('สนาม', ['สนามไวนิล mBot2', 'สนามแผ่นรองเมาส์ mBot2']), 'สนาม (ไวนิลหรือแผ่นรองเมาส์)')
})

console.log(`\nผ่าน ${passed} ข้อ${process.exitCode ? ' — มีข้อที่ไม่ผ่าน' : ''}`)
