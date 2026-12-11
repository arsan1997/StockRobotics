// ทดสอบตัวช่วยหน้าจัดการผู้ใช้ (src/lib/userForm.ts) — รัน: node scripts/test-user-form.mjs
import assert from 'node:assert/strict'
import { generatePassword, PW_CHARS, validateUser, normalizeUsername, lastSeenText } from '../src/lib/userForm.ts'

let passed = 0
function test(name, fn) {
  try { fn(); passed++; console.log(`ผ่าน  ${name}`) } catch (e) { console.error(`ไม่ผ่าน ${name}\n`, e); process.exitCode = 1 }
}
const base = { username: 'phum.kk', displayName: 'ภูมิ', password: 'abcdefgh', role: 'staff', allOffices: false, officeIds: ['kk'] }

test('รหัสผ่าน 12 ตัว ไม่มีตัวที่หน้าตาคล้ายกัน และไม่ซ้ำกัน', () => {
  const seen = new Set()
  for (let i = 0; i < 200; i++) {
    const p = generatePassword()
    assert.equal(p.length, 12)
    assert.ok([...p].every((c) => PW_CHARS.includes(c)))
    assert.ok(!/[0O1lI]/.test(p))
    seen.add(p)
  }
  assert.equal(seen.size, 200)
})
test('รหัสผ่าน: ข้ามค่าสุ่มที่ทำให้เอนเอียง (≥ 216)', () => {
  // 54 ตัวอักษร → ใช้ได้เฉพาะ 0..215 · 250 ต้องถูกข้าม
  const p = generatePassword(3, (a) => a.fill(0).map((_, i) => [250, 0, 53, 54][i % 4]))
  assert.equal(p, PW_CHARS[0] + PW_CHARS[53] + PW_CHARS[0])
})
test('ไอดีแปลงเป็นตัวเล็ก', () => assert.equal(normalizeUsername('  Phum.KK '), 'phum.kk'))
test('ฟอร์มถูกต้อง', () => assert.deepEqual(validateUser(base, 'create'), {}))
test('ไอดีผิดรูปแบบ / สั้น / ว่าง', () => {
  assert.ok(validateUser({ ...base, username: 'ภูมิ' }, 'create').username)
  assert.ok(validateUser({ ...base, username: 'ab' }, 'create').username)
  assert.equal(validateUser({ ...base, username: ' ' }, 'create').username, 'กรุณากรอกไอดี')
  assert.deepEqual(validateUser({ ...base, username: 'Phum.KK' }, 'create'), {})
})
test('รหัสผ่าน 8–72 ตัว', () => {
  assert.ok(validateUser({ ...base, password: '1234567' }, 'create').password)
  assert.ok(validateUser({ ...base, password: 'x'.repeat(73) }, 'create').password)
  assert.equal(validateUser({ ...base, password: 'x'.repeat(72) }, 'create').password, undefined)
})
test('แก้ไข: ไม่ตรวจไอดี/รหัสผ่าน แต่ตรวจชื่อ', () => {
  assert.deepEqual(validateUser({ ...base, username: '', password: '' }, 'edit'), {})
  assert.ok(validateUser({ ...base, displayName: '   ' }, 'edit').displayName)
})
test('เจ้าหน้าที่ต้องเลือกสำนักงาน (หรือทุกสำนักงาน) / แอดมินกับดูอย่างเดียวไม่ต้อง', () => {
  assert.ok(validateUser({ ...base, officeIds: [] }, 'edit').offices)
  assert.deepEqual(validateUser({ ...base, officeIds: [], allOffices: true }, 'edit'), {})
  assert.deepEqual(validateUser({ ...base, officeIds: [], role: 'viewer' }, 'edit'), {})
})
test('เข้าใช้ล่าสุด', () => {
  const now = new Date('2026-12-09T10:00:00+07:00')
  assert.equal(lastSeenText(null, now), 'ยังไม่เคยเข้าใช้')
  assert.equal(lastSeenText('2026-12-09T09:59:30+07:00', now), 'ตอนนี้')
  assert.equal(lastSeenText('2026-12-09T09:30:00+07:00', now), '30 นาทีที่แล้ว')
  assert.match(lastSeenText('2026-12-09T08:10:00+07:00', now), /^วันนี้ /)
  assert.match(lastSeenText('2026-12-08T18:00:00+07:00', now), /^เมื่อวาน /)
})
console.log(`\nผ่าน ${passed} ข้อ${process.exitCode ? ' — มีข้อที่ไม่ผ่าน' : ''}`)
