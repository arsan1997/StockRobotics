// Edge Function: ดึงรายชื่อสำนักงาน/โรงเรียน/ห้อง จาก EDU มาเก็บในฐานข้อมูลเว็บคลัง
// เรียกได้ 2 ทาง:
//   1) ปุ่ม "ดึงข้อมูลล่าสุด" ในเว็บ — ต้องล็อกอินเป็นแอดมินหรือเจ้าหน้าที่ (ส่ง Authorization: Bearer <token ผู้ใช้>)
//   2) ตั้งเวลาวันละครั้ง (pg_cron) — ส่ง header x-cron-secret ให้ตรงกับ Secret SYNC_CRON_SECRET
// deploy: supabase functions deploy sync-directory --no-verify-jwt   (ตรวจสิทธิ์เองในโค้ดนี้)
// Secrets ที่ต้องมี: EDU_API_URL, EDU_API_CLIENT, EDU_API_KEY, SYNC_CRON_SECRET (ไม่บังคับ: ALLOWED_ORIGINS)
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { fetchAllFromEdu } from '../_shared/eduDirectory.ts'

const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? 'http://localhost:5173,http://localhost:5174')
  .split(',').map((s) => s.trim()).filter(Boolean)

function cors(req: Request) {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : allowedOrigins[0] ?? '',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}
const json = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } })

// เทียบ secret แบบใช้เวลาเท่ากันเสมอ (กันเดาทีละตัวอักษรจากเวลาตอบ)
const enc = new TextEncoder()
async function sameSecret(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))))
  const u = new Uint8Array(x), v = new Uint8Array(y)
  let d = 0
  for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i]
  return d === 0
}

const chunks =<T>(list: T[], size = 500) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size))

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, 405, { error: 'ใช้ POST เท่านั้น' })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  // ---------- ตรวจสิทธิ์ ----------
  let triggeredBy: string | null = null
  const cronSecret = Deno.env.get('SYNC_CRON_SECRET')
  const sentSecret = req.headers.get('x-cron-secret')
  if (sentSecret) {
    if (!cronSecret || !(await sameSecret(sentSecret, cronSecret))) return json(req, 401, { error: 'ไม่ได้รับอนุญาต' })
  } else {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) return json(req, 401, { error: 'กรุณาเข้าสู่ระบบ' })
    const { data: userData, error: userError } = await db.auth.getUser(token)
    if (userError || !userData.user) return json(req, 401, { error: 'กรุณาเข้าสู่ระบบใหม่' })
    const { data: profile } = await db.from('profiles').select('role, active').eq('id', userData.user.id).maybeSingle()
    if (!profile?.active || !['super', 'admin', 'staff'].includes(profile.role)) {
      return json(req, 403, { error: 'บัญชีนี้ไม่มีสิทธิ์ดึงข้อมูล' })
    }
    triggeredBy = userData.user.id
  }

  // ---------- กันกดซ้ำระหว่างกำลังดึง (ภายใน 10 นาที) ----------
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const { data: running } = await db.from('sync_runs').select('id').eq('status', 'running').gte('started_at', tenMinAgo).limit(1)
  if (running?.length) return json(req, 409, { error: 'กำลังดึงข้อมูลอยู่ กรุณารอสักครู่' })

  const { data: run, error: runError } = await db.from('sync_runs').insert({ triggered_by: triggeredBy }).select('id').single()
  if (runError || !run) return json(req, 500, { error: 'เริ่มดึงข้อมูลไม่ได้' })
  const finish = async (status: 'success' | 'error', message: string, counts: Record<string, number> = {}) => {
    await db.from('sync_runs').update({ status, message, finished_at: new Date().toISOString(), ...counts }).eq('id', run.id)
  }

  try {
    // ---------- ดึงจาก EDU ----------
    // ชื่อชนิดหุ่นตามที่ edu ส่งมา (Code & Go มีหลายรุ่นในเว็บคลัง แต่ edu ส่งชื่อเดียว)
    const { data: robotTypes } = await db.from('robot_types').select('edu_name')
    const eduRobotNames = [...new Set((robotTypes ?? []).map((r) => r.edu_name as string))]
    const result = await fetchAllFromEdu(
      { url: Deno.env.get('EDU_API_URL'), client: Deno.env.get('EDU_API_CLIENT'), key: Deno.env.get('EDU_API_KEY') },
      eduRobotNames,
    )
    if (!result.ok) {
      await finish('error', result.message)
      return json(req, 502, { error: result.message })
    }
    const { offices, schools, unknownRobotTypes } = result.data
    if (!schools.length) {
      await finish('error', 'EDU ส่งรายชื่อโรงเรียนมาว่างเปล่า — ไม่ได้แก้ข้อมูลเดิม')
      return json(req, 502, { error: 'EDU ส่งรายชื่อโรงเรียนมาว่างเปล่า — ไม่ได้แก้ข้อมูลเดิม' })
    }
    const now = new Date().toISOString()

    // ---------- บันทึกสำนักงาน ----------
    for (const part of chunks(offices)) {
      const { error } = await db.from('offices').upsert(part.map((o) => ({ id: o.id, name: o.name, active: true, synced_at: now })))
      if (error) throw new Error('บันทึกสำนักงานไม่สำเร็จ')
    }

    // ---------- บันทึกโรงเรียน ----------
    const schoolIdByEdu = new Map<string, string>()
    for (const part of chunks(schools)) {
      const { data, error } = await db.from('schools').upsert(
        part.map((s) => ({
          edu_school_id: s.edu_school_id, name: s.name, office_id: s.office_id,
          academic_year: s.academic_year, term: s.term, student_count: s.student_count ?? 0,
          robot_types: s.robot_types, active: true, synced_at: now,
        })),
        { onConflict: 'edu_school_id' },
      ).select('id, edu_school_id')
      if (error) throw new Error('บันทึกโรงเรียนไม่สำเร็จ')
      data?.forEach((row) => schoolIdByEdu.set(row.edu_school_id, row.id))
    }

    // ---------- บันทึกห้องเรียน ----------
    const classrooms = schools.flatMap((s) =>
      s.classrooms.map((c) => ({
        edu_classroom_id: c.edu_classroom_id, school_id: schoolIdByEdu.get(s.edu_school_id)!,
        name: c.name || c.edu_classroom_id, student_count: c.student_count ?? 0, active: true,
      })),
    ).filter((c) => c.school_id)
    for (const part of chunks(classrooms)) {
      const { error } = await db.from('classrooms').upsert(part, { onConflict: 'edu_classroom_id' })
      if (error) throw new Error('บันทึกห้องเรียนไม่สำเร็จ')
    }

    // ---------- ที่ไม่มีใน EDU แล้ว → ซ่อน (ไม่ลบ เพราะอาจมีประวัติผูกอยู่) ----------
    const seenSchools = [...schoolIdByEdu.values()]
    const seenRooms = new Set(classrooms.map((c) => c.edu_classroom_id))
    // Supabase ส่งกลับครั้งละไม่เกิน 1000 แถว → อ่านทีละช่วงจนครบ
    const selectAll = async (table: string, columns: string) => {
      const rows: Record<string, string>[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from(table).select(columns).eq('active', true).order('id').range(from, from + 999)
        if (error) throw new Error(`อ่าน ${table} ไม่สำเร็จ`)
        rows.push(...((data ?? []) as unknown as Record<string, string>[]))
        if (!data || data.length < 1000) return rows
      }
    }
    const seenSchoolSet = new Set(seenSchools)
    const oldSchools = await selectAll('schools', 'id, edu_school_id')
    const hideSchools = oldSchools.filter((s) => s.edu_school_id && !seenSchoolSet.has(s.id)).map((s) => s.id)
    for (const part of chunks(hideSchools, 200)) await db.from('schools').update({ active: false }).in('id', part)
    const oldRooms = await selectAll('classrooms', 'id, edu_classroom_id')
    const hideRooms = oldRooms.filter((r) => r.edu_classroom_id && !seenRooms.has(r.edu_classroom_id)).map((r) => r.id)
    for (const part of chunks(hideRooms, 200)) await db.from('classrooms').update({ active: false }).in('id', part)
    const seenOffices = new Set(offices.map((o) => o.id))
    const oldOffices = await selectAll('offices', 'id')
    const hideOffices = oldOffices.map((o) => o.id).filter((id) => !seenOffices.has(id))
    if (hideOffices.length) await db.from('offices').update({ active: false }).in('id', hideOffices)

    const missingCounts = schools.filter((s) => s.student_count === null).length
    const notes = [
      unknownRobotTypes.length ? `ชนิดหุ่นที่ยังไม่มีในเว็บคลัง: ${unknownRobotTypes.join(', ')}` : '',
      missingCounts ? `${missingCounts} โรงเรียนยังไม่มีจำนวนเด็กจาก EDU` : '',
    ].filter(Boolean).join(' · ')
    const counts = { office_count: offices.length, school_count: schools.length, classroom_count: classrooms.length }
    await finish('success', notes || 'สำเร็จ', counts)
    return json(req, 200, { ok: true, ...counts, unknownRobotTypes, missingStudentCounts: missingCounts })
  } catch (e) {
    // ไม่ส่งข้อความผิดพลาดดิบของระบบออกไป (ทุกคนอ่าน sync_runs ได้) — ดูรายละเอียดใน log ของ Edge Function
    console.error(e)
    const message = 'ดึงข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง'
    await finish('error', message)
    return json(req, 500, { error: message })
  }
})
