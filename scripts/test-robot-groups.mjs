// ทดสอบการจัดกลุ่มอุปกรณ์ตามชนิดหุ่น (src/lib/robotGroups.ts) — รัน: node scripts/test-robot-groups.mjs
import assert from 'node:assert/strict'
import { buildRobotGroups, inGroup, chipList, effectiveGroup, schoolKitItems, schoolCountRows, robotItemIcons, ALL, OTHER } from '../src/lib/robotGroups.ts'

let passed = 0
function test(name, fn) {
  try { fn(); passed++; console.log(`ผ่าน  ${name}`) } catch (e) { console.error(`ไม่ผ่าน ${name}\n`, e); process.exitCode = 1 }
}
const T = (id, edu, variant, icon) => ({ id, edu_name: edu, variant, name: variant ? `${edu} (${variant})` : edu, icon })
const types = [T('cb', 'Code & Go', 'ใส่ถ่าน', 'code-and-go'), T('cc', 'Code & Go', 'ชาร์จ', 'code-and-go'), T('bt', 'Botley', null, 'botley'), T('bz', 'Botzees', null, 'botzees'), T('mb', 'mBot2', null, 'mbot2')]
const R = (t, items, basis = 'item', appliesTo = 'both') => ({ robotTypeId: t, items: [].concat(items), basis, appliesTo })
const rules = [
  R('cb', 'cgb', 'student'), R('cb', ['cgfv', 'cgfm']), R('cb', 'bat', 'fixed', 'give'),
  R('cc', 'cgc', 'student'), R('cc', 'cgcc'), R('cc', ['cgfv', 'cgfm']),
  R('bt', 'bt', 'student'), R('bt', 'btr'),
  R('bz', 'bz', 'student'), R('bz', 'tab'), R('bz', 'tabc'),
  R('mb', 'mb', 'student'), R('mb', 'tab'), R('mb', 'tabc'),
]
const g = buildRobotGroups(types, rules)

test('กลุ่มตามชื่อใน edu (Code & Go รวม 2 รุ่น) เรียงตามชนิดหุ่น', () => {
  assert.deepEqual(g.order, ['Code & Go', 'Botley', 'Botzees', 'mBot2'])
  assert.deepEqual([...g.items.get('Code & Go')].sort(), ['cgb', 'cgc', 'cgcc', 'cgfm', 'cgfv'])
  assert.ok(inGroup(g, OTHER, 'bat')) // ถ่านสำรอง (ให้โรงเรียนเท่านั้น) อยู่ "อื่นๆ"
  assert.equal(g.icon.get('Botley'), 'botley')
})
test('แท็บเล็ต (ใช้ร่วม) อยู่ทั้ง Botzees, mBot2 และ อื่นๆ', () => {
  assert.ok(inGroup(g, 'Botzees', 'tab') && inGroup(g, 'mBot2', 'tab') && inGroup(g, OTHER, 'tab'))
  assert.ok(!inGroup(g, OTHER, 'bt'))
  assert.ok(inGroup(g, OTHER, 'manual')) // ไม่อยู่ในชุดไหน
  assert.ok(inGroup(g, ALL, 'anything'))
})
test('ชิป: ไม่แสดงกลุ่มที่ไม่มีของในหน้า / เลือกเฉพาะชนิดของโรงเรียนได้', () => {
  const chips = chipList(g, ['bt', 'btr', 'tab'])
  assert.deepEqual(chips.map((c) => [c.key, c.ids.length]), [[ALL, 3], ['Botley', 2], ['Botzees', 1], ['mBot2', 1], [OTHER, 1]])
  assert.deepEqual(chipList(g, ['bt', 'tab'], ['Botley']).map((c) => c.key), [ALL, 'Botley', OTHER])
})
test('กลุ่มที่จำไว้แต่ไม่มีในหน้านี้ → ทั้งหมด', () => {
  const chips = chipList(g, ['bt'])
  assert.equal(effectiveGroup(chips, 'mBot2'), ALL)
  assert.equal(effectiveGroup(chips, 'Botley'), 'Botley')
})
test('ของที่ต้องนับที่โรงเรียน: ใช้รุ่นที่เลือก / ยังไม่เลือก = ทั้ง 2 รุ่น + แจ้ง', () => {
  const chosen = schoolKitItems(['Code & Go', 'Botley'], new Map([['Code & Go', 'cc']]), types, rules)
  assert.deepEqual([...chosen.tags.keys()].sort(), ['bt', 'btr', 'cgc', 'cgcc', 'cgfm', 'cgfv'])
  assert.deepEqual(chosen.tags.get('cgc'), ['ชุด Code & Go (ชาร์จ)'])
  assert.deepEqual(chosen.missingVariant, [])
  const none = schoolKitItems(['Code & Go', 'Matatalab'], new Map(), types, rules)
  assert.deepEqual(none.missingVariant, ['Code & Go'])
  assert.deepEqual(none.tags.get('cgfv'), ['ชุด Code & Go (ใส่ถ่าน)', 'ชุด Code & Go (ชาร์จ)'])
  assert.ok(none.tags.has('cgb') && none.tags.has('cgcc'))
  assert.ok(none.tags.has('bat')) // ของที่ต้องนับรวมถ่านของชุดใส่ถ่านด้วย
})
test('แถวที่ต้องนับ: ชุด + มีที่โรงเรียน + เพิ่มเอง ไม่ซ้ำ ตามลำดับรายการ / รายการที่ซ่อนไม่แสดง', () => {
  const kit = new Map([['bt', ['ชุด Botley']], ['btr', ['ชุด Botley']]])
  const rows = schoolCountRows(['bt', 'btr', 'tab', 'bat'], kit, ['bt', 'tab', 'gone'], ['bat', 'bt'])
  assert.deepEqual(rows, [
    { id: 'bt', tags: ['ชุด Botley', 'มีที่โรงเรียน'] },
    { id: 'btr', tags: ['ชุด Botley'] },
    { id: 'tab', tags: ['มีที่โรงเรียน'] },
    { id: 'bat', tags: ['เพิ่มเอง'] },
  ])
})
test('รูปหุ่นของรายการ: ตัวหุ่น + รีโมท Botley', () => {
  const ic = robotItemIcons(types, rules, [{ id: 'btr', name: 'รีโมท Botley' }, { id: 'bt', name: 'หุ่น Botley' }])
  assert.equal(ic.get('bt'), 'botley')
  assert.equal(ic.get('cgc'), 'code-and-go')
  assert.equal(ic.get('btr'), 'botley-remote')
  assert.equal(ic.get('tab'), undefined)
})
console.log(`\nผ่าน ${passed} ข้อ${process.exitCode ? ' — มีข้อที่ไม่ผ่าน' : ''}`)
