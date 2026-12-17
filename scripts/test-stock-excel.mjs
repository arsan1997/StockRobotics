// ทดสอบไฟล์ Excel สต็อกรวม (src/lib/stockExcel.ts) ด้วยข้อมูลจำลอง — รัน: node scripts/test-stock-excel.mjs
// ใส่ชื่อไฟล์ต่อท้ายเพื่อบันทึกไฟล์ตัวอย่างไว้เปิดดู: node scripts/test-stock-excel.mjs ตัวอย่าง.xlsx
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { buildStockWorkbook, sheetName, stockFileName } from '../src/lib/stockExcel.ts'
import { stockExcelBlob } from '../src/lib/stockExcelFile.ts'

let passed = 0
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ผ่าน  ${name}`) } catch (e) { console.error(`ไม่ผ่าน ${name}\n`, e); process.exitCode = 1 }
}

const item = (id, group_key, extra = {}) => ({ id, code: id, group_key, kit_line_id: null, name: id, unit: 'ชิ้น', icon: 'box', is_robot: false, variant: 0, sort: 0, active: true, ...extra })
const school = (id, name, office_id, at, active = true) => ({ id, name, office_id, student_count: 0, robot_types: [], active, robots_recorded_at: at, robots_recorded_by: null })
const base = {
  groups: [{ key: 'cg', name: 'Code & Go', img: '', spare: 2, sort: 1 }, { key: 'bot', name: 'Botley', img: '', spare: 2, sort: 2 }],
  items: [
    item('usb', 'cg', { name: 'สาย USB', kit_line_id: 'l1' }),
    item('bat', 'cg', { name: 'หุ่นแบบใส่ถ่าน', unit: 'ตัว', is_robot: true, sort: 1 }),
    item('chg', 'cg', { name: 'หุ่นแบบชาร์จ', unit: 'ตัว', is_robot: true, sort: 2 }),
    item('old', 'cg', { name: 'หุ่นรุ่นเก่า', unit: 'ตัว', is_robot: true, active: false }),
    item('gone', 'cg', { name: 'ของซ่อนไม่มียอด', active: false }),
    item('botley', 'bot', { name: 'Botley', unit: 'ตัว', is_robot: true }),
    item('evil', 'bot', { name: '=HYPERLINK("http://x")' }),
  ],
  lines: [{ id: 'l1', group_key: 'cg', name: 'สาย USB', unit: 'เส้น', icon: 'box', mode: 'robot', per: 1, for_code: null, note: null, sort: 1, active: true }],
  offices: [
    { id: 'o1', name: 'สำนักงาน ก/ข', active: true },
    { id: 'o2', name: 'โรงเรียน', active: true },
    { id: 'o3', name: 'สำนักงานเก่า', active: false },
    { id: 'o4', name: 'ปิดและไม่มีของ', active: false },
  ],
  officeStock: [
    { office_id: 'o1', item_id: 'bat', qty: 10, out_qty: 5 }, { office_id: 'o1', item_id: 'chg', qty: 3, out_qty: 0 },
    { office_id: 'o1', item_id: 'usb', qty: 100, out_qty: 7 }, { office_id: 'o2', item_id: 'bat', qty: 4, out_qty: 0 },
    { office_id: 'o2', item_id: 'old', qty: 9, out_qty: 0 }, { office_id: 'o3', item_id: 'botley', qty: 0, out_qty: 2 },
    { office_id: 'o4', item_id: 'botley', qty: 0, out_qty: 0 },
  ],
  schools: [
    school('s1', 'ฮ โรงเรียน', 'o1', '2026-12-08T03:00:00Z'), school('s2', 'ก โรงเรียน', 'o1', null),
    school('s3', 'ข โรงเรียน', 'o2', '2026-12-08T18:30:00Z'), school('s4', 'ปิดมีของ', 'o2', '2026-12-08T03:00:00Z', false),
    school('s5', 'ปิดไม่มีของ', 'o2', '2026-12-08T03:00:00Z', false), school('s6', 'ไม่มีสังกัด', null, null),
  ],
  schoolStock: [{ school_id: 's1', item_id: 'bat', qty: 20 }, { school_id: 's2', item_id: 'bat', qty: 6 }, { school_id: 's4', item_id: 'old', qty: 1 }],
  downloadedAt: new Date('2026-12-16T18:05:00Z'), // 17 ธ.ค. 01:05 เวลาไทย
  loadedAt: new Date('2026-12-16T18:05:00Z'),
  fresh: true,
}
const wb = buildStockWorkbook(base)
const vals = (s) => s.data.map((r) => r.map((c) => c?.value ?? null))
const [sum, o1, o2, o3, sch] = wb
const find = (s, name, group) => vals(s).find((r) => r[1] === name && (!group || r[0] === group))

await test('ลำดับชีต: สรุปรวม → สำนักงาน → โรงเรียน · สำนักงานปิดแสดงเฉพาะที่ยังมีของ', () => {
  assert.deepEqual(wb.map((s) => s.sheet), ['สรุปรวม', 'สำนักงาน ก ข', 'โรงเรียน (2)', 'สำนักงานเก่า (ปิดแล้ว)', 'โรงเรียน'])
})
await test('หัวตารางสรุปรวม', () => {
  assert.deepEqual(vals(sum)[3], ['ชนิดหุ่น', 'รายการ', 'หน่วย', 'อยู่ที่สำนักงาน', 'ไปทดสอบอยู่', 'รวมทั้งหมด', 'สำนักงาน ก/ข', 'โรงเรียน', 'สำนักงานเก่า (ปิดแล้ว)'])
})
await test('ทุกแถว: อยู่ + ไปทดสอบ = รวม = ผลบวกช่องสำนักงาน', () => {
  for (const r of vals(sum).slice(4)) {
    assert.equal(r[3] + r[4], r[5])
    assert.equal(r.slice(6).reduce((a, b) => a + b, 0), r[5])
  }
})
await test('ยอดชีตสำนักงานรวมกัน = สรุปรวม ทุกรายการ', () => {
  for (const r of vals(sum).slice(4)) {
    const rows = [o1, o2, o3].map((s) => find(s, r[1], r[0]) ?? [0, 0, 0, 0, 0, 0])
    for (const c of [3, 4, 5]) assert.equal(rows.reduce((a, x) => a + x[c], 0), r[c], `${r[1]} คอลัมน์ ${c}`)
  }
})
await test('รวมหุ่นนับเฉพาะหุ่นที่ใช้อยู่ ไม่รวมสาย/ถ่าน/ของซ่อน', () => {
  assert.deepEqual(find(sum, 'รวมหุ่น', 'Code & Go').slice(3), [17, 5, 22, 18, 4, 0])
  assert.deepEqual(find(sum, 'รวมหุ่นทั้งหมด').slice(3), [17, 7, 24, 18, 4, 2])
})
await test('เรียง หุ่น → รวมหุ่น → อุปกรณ์ → ของซ่อน · ของซ่อนที่ไม่มียอดไม่แสดง', () => {
  assert.deepEqual(vals(sum).slice(4).filter((r) => r[0] === 'Code & Go').map((r) => r[1]),
    ['หุ่นแบบใส่ถ่าน', 'หุ่นแบบชาร์จ', 'รวมหุ่น', 'สาย USB', 'หุ่นรุ่นเก่า (ซ่อนแล้ว)'])
  assert.equal(find(o1, 'หุ่นรุ่นเก่า (ซ่อนแล้ว)'), undefined)
  assert.equal(find(o2, 'หุ่นรุ่นเก่า (ซ่อนแล้ว)')[5], 9)
})
await test('รายการที่เป็น 0 ยังแสดง', () => assert.deepEqual(find(o1, 'Botley').slice(3), [0, 0, 0]))
await test('โรงเรียน: เรียงสำนักงานแล้วชื่อ · ปิดแล้วแสดงเฉพาะที่มีของ', () => {
  assert.deepEqual(vals(sch).slice(5).map((r) => r[1]), ['ก โรงเรียน', 'ฮ โรงเรียน', 'ข โรงเรียน', 'ปิดมีของ (ไม่ใช้งานแล้ว)', 'ไม่มีสังกัด'])
})
await test('โรงเรียนยังไม่ได้บันทึก = ช่องว่าง ไม่ใช่ 0 · บันทึกแล้วไม่มีของ = 0', () => {
  const unk = find(sch, 'ก โรงเรียน')
  assert.equal(unk[2], 'ยังไม่ได้บันทึก')
  assert.ok(unk.slice(3).length === 6 && unk.slice(3).every((v) => v === null))
  const zero = find(sch, 'ข โรงเรียน')
  assert.equal(zero[2], 'บันทึกแล้ว 9 ธ.ค. 2569') // ข้ามวันตามเวลาไทย
  assert.ok(zero.slice(3).every((v) => v === 0))
  assert.equal(find(sch, 'ฮ โรงเรียน')[3], 20)
})
await test('ชื่อชีต: อักขระต้องห้าม, 31 ตัว, เครื่องหมาย \', ชื่อซ้ำไม่สนตัวพิมพ์', () => {
  const used = new Set()
  assert.equal(sheetName("'a[b]:c*?/\\d'", used), 'a b c d')
  assert.equal(sheetName('ABC', used), 'ABC')
  assert.equal(sheetName('abc', used), 'abc (2)')
  assert.equal(sheetName('***', used), 'สำนักงาน')
  const long = 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษาที่หนึ่ง'
  const names = [sheetName(long, used), sheetName(long, used), sheetName(long, used, ' (ปิดแล้ว)')]
  assert.equal(new Set(names).size, 3)
  for (const n of names) assert.ok(n.length <= 31, n)
  assert.ok(names[2].endsWith(' (ปิดแล้ว)'))
  assert.ok(!sheetName("a".repeat(30) + "'b", used).endsWith("'"))
})
await test('วันที่เวลาไทย + ข้อมูลเก่าบอกเวลาของข้อมูลจริง', () => {
  assert.match(vals(sum)[1][0], /ดาวน์โหลดเมื่อ 17 ธันวาคม 2569 01:05 น\. · ข้อมูล ณ 17 ธันวาคม 2569 01:05 น\.$/)
  const old = buildStockWorkbook({ ...base, loadedAt: new Date('2026-12-15T03:00:00Z'), fresh: false })
  for (const s of old) assert.match(vals(s)[1][0], /ข้อมูล ณ 15 ธันวาคม 2569 10:00 น\. \(ตอนดาวน์โหลดดึงข้อมูลล่าสุดไม่ได้/)
  assert.equal(stockFileName(base.loadedAt), 'สต็อกหุ่นยนต์-2026-12-17.xlsx')
})
await test('ไฟล์ .xlsx จริง: ครบทุกชีต ตัวเลขเป็นตัวเลข ไม่มีสูตร มีการตรึงแถว', async () => {
  const bytes = new Uint8Array(await (await stockExcelBlob(base)).arrayBuffer())
  if (process.argv[2]) writeFileSync(process.argv[2], bytes)
  const files = unzipSync(bytes)
  const book = strFromU8(files['xl/workbook.xml'])
  for (const s of wb) assert.ok(book.includes(`name="${s.sheet}"`), s.sheet)
  const sheets = Object.keys(files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).map((f) => strFromU8(files[f]))
  assert.equal(sheets.length, 5)
  for (const x of sheets) {
    assert.ok(!/<f[ >]/.test(x), 'ต้องไม่มีสูตร')
    assert.match(x, /state="frozen"/)
    assert.match(x, /<c [^>]*><v>\d+<\/v>/)
  }
  assert.ok(Object.values(files).some((f) => strFromU8(f).includes('=HYPERLINK(')), 'ข้อความที่ขึ้นต้นด้วย = ยังอยู่เป็นข้อความ')
})

console.log(`\nผ่าน ${passed} ข้อ`)
