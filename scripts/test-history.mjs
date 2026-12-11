// ทดสอบตัวช่วยหน้าประวัติ/ภาพรวม (src/lib/history.ts) — รัน: node scripts/test-history.mjs
import assert from 'node:assert/strict'
import {
  describeMovement, routeText, fromTo, typeKeyOf, TYPE_INFO, TYPE_OPTIONS, signed, shortOffice,
  csvCell, toCsv, csvRows, csvFileName, cleanSearch, overdueDays, addDays, isoDay, dayRange, localDateTime,
} from '../src/lib/history.ts'

let passed = 0
function test(name, fn) {
  try { fn(); passed++; console.log(`ผ่าน  ${name}`) }
  catch (e) { console.error(`ไม่ผ่าน ${name}\n`, e); process.exitCode = 1 }
}

const names = {
  items: new Map([
    ['bot', { name: 'หุ่น Botley', unit: 'ตัว' }],
    ['mat', { name: 'สนามไวนิล Botley', unit: 'แผ่น' }],
  ]),
  offices: new Map([['kk', 'สำนักงานขอนแก่น'], ['pt', 'สำนักงานปัตตานี']]),
  people: new Map([['u1', 'น้ำฝน']]),
}
const L = (item_id, qty, broken_qty = 0, lost_qty = 0) => ({ item_id, qty, broken_qty, lost_qty })
const M = (kind, lines, extra = {}) => ({
  id: 1, kind, from_office_id: null, to_office_id: null, school_id: null, trip_id: null, note: null,
  created_by: 'u1', created_at: '2026-12-08T02:12:00Z', school_name: null, lines, ...extra,
})

test('โอนของ', () => {
  const m = M('transfer', [L('bot', 1)], { from_office_id: 'kk', to_office_id: 'pt' })
  assert.equal(describeMovement(m, names), 'โอน หุ่น Botley 1 ตัว ขอนแก่น → ปัตตานี')
  assert.equal(routeText(m, names), 'ขอนแก่น → ปัตตานี')
  assert.equal(TYPE_INFO[typeKeyOf(m)].label, 'โอนของ')
})
test('ให้โรงเรียน หลายรายการ', () => {
  const m = M('give_school', [L('bot', 2), L('mat', 3)], { from_office_id: 'kk', school_id: 's', school_name: 'โรงเรียนวัดศรีสุข' })
  assert.equal(describeMovement(m, names), 'ให้ หุ่น Botley 2 ตัว, สนามไวนิล Botley 3 แผ่น → โรงเรียนวัดศรีสุข')
  assert.equal(routeText(m, names), 'ขอนแก่น → โรงเรียนวัดศรีสุข')
})
test('เปลี่ยนหุ่นเสีย (เอากลับมาซ่อม / ตัดออก)', () => {
  const a = M('replace_broken', [L('bot', 2, 2)], { from_office_id: 'kk', school_name: 'ร.ร.' })
  assert.equal(describeMovement(a, names), 'เปลี่ยน หุ่น Botley 2 ตัว · เอาตัวเสียกลับมาซ่อม')
  const b = M('replace_broken', [L('bot', 1, 0, 1)])
  assert.match(describeMovement(b, names), /ตัดออกจากระบบ/)
})
test('หุ่นกลับครบ / กลับไม่ครบ', () => {
  const ok = M('test_return', [L('bot', 30), L('mat', 30)], { to_office_id: 'kk', school_name: 'ร.ร.ก' })
  assert.equal(typeKeyOf(ok), 'test_return_ok')
  assert.equal(describeMovement(ok, names), 'กลับ: ดี 60')
  assert.equal(routeText(ok, names), 'ร.ร.ก → ขอนแก่น')
  // qty ในบรรทัดกลับ = ดี + เสีย (ไม่รวมหาย)
  const bad = M('test_return', [L('bot', 31, 1, 1)], { to_office_id: 'kk' })
  assert.equal(typeKeyOf(bad), 'test_return_bad')
  assert.equal(TYPE_INFO[typeKeyOf(bad)].label, 'กลับไม่ครบ')
  assert.equal(describeMovement(bad, names), 'กลับ: ดี 30 เสีย 1 หาย 1 (หุ่น Botley เสีย 1 หาย 1)')
})
test('ตรวจนับ = ส่วนต่าง', () => {
  const m = M('count', [L('bot', 1), L('mat', -2, 3)], { to_office_id: 'kk' })
  assert.equal(describeMovement(m, names), 'ตรวจนับ: หุ่น Botley ทั้งหมด +1, สนามไวนิล Botley ทั้งหมด −2 เสีย +3')
  assert.equal(describeMovement(M('count', []), names), 'ตรวจนับ: ตรงกับระบบทุกรายการ')
  assert.equal(routeText(m, names), 'ขอนแก่น')
})
test('ออกไปทดสอบ + รายการที่ถูกลบ', () => {
  const m = M('test_out', [L('zzz', 4)], { from_office_id: 'kk', school_name: 'ร.ร.ข' })
  assert.equal(describeMovement(m, names), 'พาไป รายการที่ถูกลบ 4')
  assert.deepEqual(fromTo(m, names), ['สำนักงานขอนแก่น', 'ร.ร.ข'])
})
test('ตัวเลือกประเภทไม่มี "แก้รายการอุปกรณ์"', () => {
  assert.equal(TYPE_OPTIONS.length, 8) // รวม "ตรวจนับโรงเรียน"
  assert.ok(!TYPE_OPTIONS.map((k) => TYPE_INFO[k].label).includes('แก้รายการอุปกรณ์'))
})
test('ไม่ใช้คำต้องห้าม เบิก/คืน', () => {
  const all = Object.values(TYPE_INFO).map((t) => t.label).join(' ')
  assert.ok(!/เบิก|คืน/.test(all))
})
test('signed / shortOffice', () => {
  assert.equal(signed(3), '+3'); assert.equal(signed(-2), '−2'); assert.equal(signed(0), '0')
  assert.equal(shortOffice('สำนักงานขอนแก่น'), 'ขอนแก่น'); assert.equal(shortOffice('ศูนย์ A'), 'ศูนย์ A')
})
test('CSV กันสูตร Excel', () => {
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)")
  assert.equal(csvCell('+66'), "'+66")
  assert.equal(csvCell('-1'), "'-1")
  assert.equal(csvCell('@x'), "'@x")
  assert.equal(csvCell('\tx'), "'\tx")
  assert.equal(csvCell(-1), '-1') // ตัวเลขจริงไม่ใส่ '
  assert.equal(csvCell('a,b'), '"a,b"')
  assert.equal(csvCell('พูดว่า "ดี"'), '"พูดว่า ""ดี"""')
  assert.equal(csvCell('=a,"b"'), `"'=a,""b"""`)
  assert.equal(csvCell(null), '')
})
test('CSV ทั้งไฟล์มี BOM และ \\r\\n', () => {
  const s = toCsv([['ก', 1], ['ข', null]])
  assert.equal(s, '﻿ก,1\r\nข,\r\n')
})
test('CSV 1 แถวต่อบรรทัดรายการ', () => {
  const rows = csvRows([
    M('test_return', [L('bot', 31, 1, 1), L('mat', 30)], { to_office_id: 'kk', school_name: 'ร.ร.ก', note: '=bad' }),
    M('count', [], { to_office_id: 'kk' }),
  ], names)
  assert.equal(rows.length, 4) // หัว + 2 + 1
  assert.deepEqual(rows[1].slice(1), ['กลับไม่ครบ', 'ร.ร.ก', 'สำนักงานขอนแก่น', 'หุ่น Botley', 31, 1, 1, '=bad', 'น้ำฝน'])
  assert.equal(rows[3][4], '')
  assert.match(toCsv(rows), /'=bad/)
})
test('ชื่อไฟล์', () => assert.equal(csvFileName(new Date(2026, 11, 9)), 'stockrobotics-history-20261209.csv'))
test('ค้นหา: ตัดอักขระพิเศษ', () => {
  assert.equal(cleanSearch('  a,b(c)*%"\\: d  '), 'a b c d')
  assert.equal(cleanSearch('x'.repeat(100)).length, 60)
})
test('วันที่', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-12-09', -30), '2026-11-09')
  assert.equal(isoDay(new Date(2026, 0, 5)), '2026-01-05')
  const r = dayRange('2026-12-01', '2026-12-08')
  assert.equal(Date.parse(r.end) - Date.parse(r.start), 8 * 86400000)
  assert.match(localDateTime('2026-12-08T02:12:00Z'), /^2026-12-0\d \d\d:12$/)
})
test('เกินกำหนดกี่วัน', () => {
  assert.equal(overdueDays('2026-12-06', '2026-12-08'), 2)
  assert.equal(overdueDays('2026-12-08', '2026-12-08'), 0)
  assert.equal(overdueDays('2026-12-10', '2026-12-08'), 0)
  assert.equal(overdueDays(null, '2026-12-08'), 0)
})

test('ตรวจนับโรงเรียน: ประเภท ข้อความ และช่องต้นทาง/ปลายทาง', () => {
  const m = { id: 9, kind: 'count', from_office_id: null, to_office_id: null, school_id: 's1', school_name: 'โรงเรียนกรุณาศึกษา', trip_id: null, note: null, created_by: 'u', created_at: '2026-12-11T01:00:00Z', lines: [{ item_id: 'i1', qty: -1, broken_qty: 2, lost_qty: 0 }] }
  assert.equal(typeKeyOf(m), 'count_school')
  assert.equal(TYPE_INFO.count_school.label, 'ตรวจนับโรงเรียน')
  assert.ok(TYPE_OPTIONS.includes('count_school'))
  const names = { items: new Map([['i1', { name: 'หุ่น Botley', unit: 'ตัว' }]]), offices: new Map(), people: new Map() }
  assert.equal(describeMovement(m, names), 'ตรวจนับโรงเรียน โรงเรียนกรุณาศึกษา: หุ่น Botley ทั้งหมด −1 เสีย +2')
  assert.deepEqual(fromTo(m, names), ['', 'โรงเรียนกรุณาศึกษา'])
  // ตรวจนับสำนักงานยังเป็น "ตรวจนับ"
  assert.equal(typeKeyOf({ ...m, school_id: null, to_office_id: 'o1' }), 'count')
})

console.log(`\nผ่าน ${passed} ข้อ`)
