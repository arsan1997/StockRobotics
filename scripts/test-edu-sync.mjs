// ทดสอบตัวดึงข้อมูลจาก EDU ด้วยข้อมูลจำลอง (ไม่เรียก EDU จริง)
// รัน: node scripts/test-edu-sync.mjs
import { fetchAllFromEdu, mapRobotTypes } from '../supabase/functions/_shared/eduDirectory.ts'

let fails = 0
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) fails++ }
const env = { url: 'https://edu.example/functions/v1/school-directory', client: 'c', key: 'SECRET-KEY' }
const known = ['Code & Go', 'Botley', 'Botzees', 'mBot2']

const school = (n, extra = {}) => ({
  school_id: `s${n}`, school_name: `โรงเรียน ${n}`, academic_year: '2569', term: '2',
  office: { office_id: n % 2 ? 'o1' : 'o2', office_name: n % 2 ? 'สำนักงาน 1' : 'สำนักงาน 2' },
  classroom_count: 2, student_count: 50, robot_types: ['Code & Go'],
  classrooms: [
    { classroom_id: `s${n}-r1`, classroom_name: 'ป.4/1', student_count: 30 },
    { classroom_id: `s${n}-r2`, classroom_name: 'ป.4/2', student_count: 20 },
  ],
  student_name_should_not_pass: 'x',
  ...extra,
})
const pages = (allSchools, seen = []) => async (url, init) => {
  const u = new URL(url)
  seen.push({ page: u.searchParams.get('page'), size: u.searchParams.get('page_size'), key: init.headers['x-api-key'] })
  const page = Number(u.searchParams.get('page')), size = Number(u.searchParams.get('page_size'))
  const data = allSchools.slice((page - 1) * size, page * size)
  return new Response(JSON.stringify({ data, pagination: { page, page_size: size, total: allSchools.length, has_more: page * size < allSchools.length } }), { status: 200 })
}

// 1) หลายหน้า
{
  const list = Array.from({ length: 45 }, (_, i) => school(i + 1))
  const seen = []
  const r = await fetchAllFromEdu(env, known, pages(list, seen))
  ok('ดึงครบ 45 โรงจาก 3 หน้า', r.ok && r.data.schools.length === 45 && seen.length === 3)
  ok('ขอทีละ 20 (กันบั๊ก robot_types หาย)', seen.every((s) => s.size === '20'))
  ok('ส่ง key ใน header', seen.every((s) => s.key === 'SECRET-KEY'))
  ok('ได้ 2 สำนักงาน ไม่ซ้ำ', r.ok && r.data.offices.length === 2)
  const s1 = r.ok && r.data.schools[0]
  ok('ห้องเรียนมีจำนวนเด็ก', s1 && s1.classrooms[0].student_count === 30)
  ok('ไม่เก็บช่องที่ไม่ได้ขอ', s1 && !('student_name_should_not_pass' in s1))
}
// 2) จำนวนเด็ก: EDU ยังไม่ส่ง → รวมจากห้อง / ไม่มีเลย → null
{
  const list = [
    school(1, { student_count: undefined }),
    school(2, { student_count: undefined, classrooms: [{ classroom_id: 'x', classroom_name: 'ป.1' }] }),
  ]
  const r = await fetchAllFromEdu(env, known, pages(list))
  ok('ไม่มีจำนวนรวม → รวมจากห้อง (50)', r.ok && r.data.schools[0].student_count === 50)
  ok('ไม่มีจำนวนเลย → null (ไม่เดา)', r.ok && r.data.schools[1].student_count === null && r.data.schools[1].classrooms[0].student_count === null)
}
// 3) ชื่อหุ่นสะกดต่างกัน
{
  const m = mapRobotTypes(['BOTZEES', 'mBot 2', 'Botley 2.0', 'Code&Go', 'Spike Prime'], known)
  ok('จับคู่ชื่อหุ่นที่สะกดต่าง', JSON.stringify(m.mapped.slice(0, 4)) === JSON.stringify(['Botzees', 'mBot2', 'Botley', 'Code & Go']))
  ok('หุ่นที่ไม่รู้จัก รายงานกลับ', m.unknown.length === 1 && m.unknown[0] === 'Spike Prime')
}
// 4) ข้อผิดพลาด ไม่หลุด key
{
  const r401 = await fetchAllFromEdu(env, known, async () => new Response('no', { status: 401 }))
  ok('401 → ข้อความบอกตรวจ key', !r401.ok && r401.message.includes('EDU_API_KEY') && !r401.message.includes('SECRET-KEY'))
  const r500 = await fetchAllFromEdu(env, known, async () => new Response('x', { status: 500 }))
  ok('500 → ล้มเหลว', !r500.ok)
  const rNet = await fetchAllFromEdu(env, known, async () => { throw new Error('SECRET-KEY network') })
  ok('เน็ตหลุด → ล้มเหลว ไม่หลุด key', !rNet.ok && !rNet.message.includes('SECRET-KEY'))
  const rNoEnv = await fetchAllFromEdu({}, known, async () => { throw new Error('should not call') })
  ok('ยังไม่ตั้ง Secrets → บอกชัด', !rNoEnv.ok && rNoEnv.message.includes('EDU_API_URL'))
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
