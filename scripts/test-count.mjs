// ทดสอบตัวช่วยหน้าตรวจนับ (src/lib/countCalc.ts) — รัน: node scripts/test-count.mjs
import assert from 'node:assert/strict'
import {
  countStatus, stepCount, countLines, digitsOnly,
  readPending, addPending, removePending, flushPending, PENDING_KEY,
  STALE_CODE, STALE_QUEUED_MSG, pendingKind, pendingPlace,
} from '../src/lib/countCalc.ts'

let passed = 0
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ผ่าน  ${name}`) }
  catch (e) { console.error(`ไม่ผ่าน ${name}\n`, e); process.exitCode = 1 }
}
const memKV = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m } }
const P = (ref, user = 'u1', extra = {}) => ({ client_ref: ref, user_id: user, office_id: 'o1', office_name: 'สำนักงานขอนแก่น', lines: [{ item_id: 'a', total: 5, broken: 1 }], note: null, created_at: '2026-12-08T00:00:00Z', ...extra })

await test('ยังไม่นับ', () => assert.equal(countStatus(48, 4, ['', '']).state, 'none'))
await test('ตรงกับระบบ', () => assert.equal(countStatus(48, 4, ['48', '4']).state, 'ok'))
await test('ต่างจากระบบ', () => {
  const s = countStatus(48, 4, ['47', '5'])
  assert.equal(s.state, 'diff'); assert.equal(s.dTotal, -1); assert.equal(s.dBroken, 1)
})
await test('เสียมากกว่าทั้งหมด = ตรวจอีกครั้ง', () => assert.equal(countStatus(10, 0, ['3', '5']).state, 'bad'))
await test('กรอกช่องเดียว อีกช่องนับเป็น 0', () => assert.deepEqual([countStatus(10, 2, ['10', '']).dBroken], [-2]))
await test('กด + ตอนว่าง เริ่มจากตัวเลขในระบบ และเติมอีกช่อง', () => assert.deepEqual(stepCount(undefined, [48, 4], 0, 1), ['49', '4']))
await test('กด − ไม่ต่ำกว่า 0', () => assert.deepEqual(stepCount(['0', '0'], [5, 1], 1, -1), ['0', '0']))
await test('ตัดอักขระที่ไม่ใช่ตัวเลข', () => assert.equal(digitsOnly('1a2-'), '12')); assert.equal(digitsOnly('2.5'), '2'); assert.equal(digitsOnly('1,000'), '1000')
await test('บรรทัดที่ส่ง = เฉพาะที่นับ ตามลำดับรายการ', () => {
  assert.deepEqual(countLines(['a', 'b', 'c'], { c: ['3', '0'], a: ['5', ''], b: ['', ''] }), [
    { item_id: 'a', total: 5, broken: 0 }, { item_id: 'c', total: 3, broken: 0 },
  ])
})
await test('คิว: เพิ่มด้วยเลขอ้างอิงเดิมไม่ซ้ำ / ลบ', () => {
  const kv = memKV()
  addPending(kv, P('r1')); addPending(kv, P('r1')); addPending(kv, P('r2'))
  assert.equal(readPending(kv).length, 2)
  removePending(kv, 'r1'); removePending(kv, 'r2')
  assert.equal(kv.m.has(PENDING_KEY), false)
})
await test('คิว: ข้อมูลเสียอ่านได้เป็นว่าง', () => { const kv = memKV(); kv.setItem(PENDING_KEY, '{bad'); assert.deepEqual(readPending(kv), []) })
await test('ส่งคิว: สำเร็จออกจากคิว, ของคนอื่นไม่ส่ง, ระบบไม่รับเก็บข้อความ, เน็ตหลุดหยุด', async () => {
  const kv = memKV()
  addPending(kv, P('ok1')); addPending(kv, P('other', 'u2')); addPending(kv, P('bad')); addPending(kv, P('net')); addPending(kv, P('later'))
  const seen = []
  const r = await flushPending(kv, 'u1', async (p) => {
    seen.push(p.client_ref)
    return p.client_ref === 'bad' ? { error: 'ไม่มีสิทธิ์' } : p.client_ref === 'net' ? 'network' : 'ok'
  })
  assert.deepEqual(seen, ['ok1', 'bad', 'net'])
  assert.equal(r.stoppedOffline, true)
  assert.deepEqual(readPending(kv).map((p) => [p.client_ref, p.error ?? null]), [['other', null], ['bad', 'ไม่มีสิทธิ์'], ['net', null], ['later', null]])
  // รอบถัดไป: ที่ระบบไม่รับไม่ส่งซ้ำอัตโนมัติ
  const seen2 = []
  await flushPending(kv, 'u1', async (p) => { seen2.push(p.client_ref); return 'ok' })
  assert.deepEqual(seen2, ['net', 'later'])
})

await test('บรรทัดที่ส่งมีตัวเลขในระบบที่เห็นตอนนับ (seen_total / seen_broken)', () => {
  const sys = { a: [48, 4], c: [0, 0] }
  assert.deepEqual(countLines(['a', 'b', 'c'], { a: ['47', '5'], c: ['3', ''] }, (id) => sys[id]), [
    { item_id: 'a', total: 47, broken: 5, seen_total: 48, seen_broken: 4 },
    { item_id: 'c', total: 3, broken: 0, seen_total: 0, seen_broken: 0 },
  ])
})
await test('คิว: เก็บตัวเลขที่เห็นตอนนับไว้ ส่งตามนั้น (ไม่ใช่ตัวเลขตอนส่ง) / รายการเก่าที่ไม่มีก็ยังส่งได้', async () => {
  const kv = memKV()
  const seenLines = countLines(['a'], { a: ['10', '1'] }, () => [12, 2])
  addPending(kv, P('q1', 'u1', { lines: seenLines }))
  addPending(kv, P('old')) // รายการเก่า: ไม่มี seen_*
  const sent = []
  await flushPending(kv, 'u1', async (p) => { sent.push(p.lines[0]); return 'ok' })
  assert.deepEqual(sent, [
    { item_id: 'a', total: 10, broken: 1, seen_total: 12, seen_broken: 2 },
    { item_id: 'a', total: 5, broken: 1 },
  ])
})
await test('ส่งคิว: ตัวเลขเปลี่ยนระหว่างรอส่ง (40001) → ข้อความ "ต้องนับใหม่" และไม่ส่งซ้ำ', async () => {
  const kv = memKV()
  addPending(kv, P('s1'))
  const r = await flushPending(kv, 'u1', async () => ({ error: 'ตัวเลขในระบบเปลี่ยนหลังจากเวลาที่นับ', code: STALE_CODE }))
  assert.equal(r.failed[0].error, STALE_QUEUED_MSG)
  assert.equal(readPending(kv)[0].error, STALE_QUEUED_MSG)
  let again = 0
  await flushPending(kv, 'u1', async () => { again++; return 'ok' })
  assert.equal(again, 0)
})

await test('คิว: แยกตรวจนับสำนักงาน / โรงเรียน (รายการเก่า = สำนักงาน) และส่งด้วยฟังก์ชันที่ถูก', async () => {
  const kv = memKV()
  addPending(kv, P('old')) // รายการเก่า ไม่มี kind
  addPending(kv, P('sch', 'u1', { kind: 'school', school_id: 's1', school_name: 'โรงเรียนกรุณาศึกษา', lines: countLines(['a'], { a: ['20', '2'] }, () => [18, 1]) }))
  addPending(kv, P('broken-school', 'u1', { kind: 'school' })) // ไม่มี school_id → ถือเป็นสำนักงาน
  const list = readPending(kv)
  assert.deepEqual(list.map(pendingKind), ['office', 'school', 'office'])
  assert.deepEqual(list.map(pendingPlace), ['สำนักงานขอนแก่น', 'โรงเรียนกรุณาศึกษา', 'สำนักงานขอนแก่น'])
  const calls = []
  await flushPending(kv, 'u1', async (p) => {
    calls.push(pendingKind(p) === 'school' ? `school:${p.school_id}:${p.lines[0].seen_total}` : `office:${p.office_id}`)
    return 'ok'
  })
  assert.deepEqual(calls, ['office:o1', 'school:s1:18', 'office:o1'])
  assert.deepEqual(readPending(kv), [])
})

console.log(`\nผ่าน ${passed} ข้อ${process.exitCode ? ' — มีข้อที่ไม่ผ่าน' : ''}`)
