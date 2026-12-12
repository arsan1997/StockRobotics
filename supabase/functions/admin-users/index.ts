// Edge Function: จัดการบัญชีผู้ใช้ (เฉพาะแอดมินสูงสุด) — สร้างบัญชี / แก้สิทธิ์ / รีเซ็ตรหัสผ่าน / ปิด-เปิดใช้งาน / ดูเข้าใช้ล่าสุด
// ใช้ service role ฝั่งเซิร์ฟเวอร์เท่านั้น (หน้าเว็บห้ามถือ service role)
// deploy: supabase functions deploy admin-users --no-verify-jwt   (ตรวจสิทธิ์เองในโค้ดนี้)
// Secrets ที่ใช้: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (มีให้อัตโนมัติ), ALLOWED_ORIGINS (ไม่บังคับ)
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'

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

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/
const ROLES = ['super', 'admin', 'staff', 'viewer'] as const
type Role = (typeof ROLES)[number]
const emailFor = (username: string) => `${username}@stockhub.local`

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
  if (!s) throw new HttpError(400, 'กรุณากรอกชื่อที่แสดง')
  if (s.length > 60) throw new HttpError(400, 'ชื่อที่แสดงยาวเกิน 60 ตัวอักษร')
  return s
}
function cleanPassword(v: unknown): string {
  const s = typeof v === 'string' ? v : ''
  if (s.length < 8) throw new HttpError(400, 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร')
  if (s.length > 72) throw new HttpError(400, 'รหัสผ่านยาวเกิน 72 ตัวอักษร')
  return s
}
function cleanRole(v: unknown): Role {
  if (typeof v !== 'string' || !ROLES.includes(v as Role)) throw new HttpError(400, 'เลือกระดับสิทธิ์')
  return v as Role
}

async function cleanOffices(db: SupabaseClient, role: Role, allOffices: unknown, officeIds: unknown) {
  if (role !== 'staff') return { all: false, ids: [] as string[] }
  const all = allOffices === true
  const ids = Array.isArray(officeIds) ? [...new Set(officeIds.filter((x): x is string => typeof x === 'string'))] : []
  if (!all && ids.length === 0) throw new HttpError(400, 'เลือกสำนักงานที่ดูแลอย่างน้อย 1 แห่ง')
  if (ids.length) {
    const { data, error } = await db.from('offices').select('id').in('id', ids)
    if (error) throw new HttpError(500, 'ตรวจสำนักงานไม่สำเร็จ')
    if ((data ?? []).length !== ids.length) throw new HttpError(400, 'ไม่พบสำนักงานที่เลือก')
  }
  return { all, ids: all ? [] : ids }
}

async function setOffices(db: SupabaseClient, userId: string, ids: string[]) {
  const { error: delErr } = await db.from('profile_offices').delete().eq('user_id', userId)
  if (delErr) throw new HttpError(500, 'บันทึกสำนักงานที่ดูแลไม่สำเร็จ')
  if (ids.length) {
    const { error } = await db.from('profile_offices').insert(ids.map((office_id) => ({ user_id: userId, office_id })))
    if (error) throw new HttpError(500, 'บันทึกสำนักงานที่ดูแลไม่สำเร็จ')
  }
}

// กันแอดมินสูงสุดคนสุดท้ายหายไป (ลดสิทธิ์ / ปิดใช้งาน)
async function ensureAnotherAdmin(db: SupabaseClient, exceptId: string) {
  const { count } = await db.from('profiles').select('id', { count: 'exact', head: true })
    .eq('role', 'super').eq('active', true).neq('id', exceptId)
  if (!count) throw new HttpError(400, 'ต้องมีแอดมินสูงสุดที่ใช้งานได้อย่างน้อย 1 คน')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, 405, { error: 'ใช้ POST เท่านั้น' })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  try {
    // ---------- ตรวจว่าเป็นแอดมินที่ใช้งานอยู่ ----------
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ')
    const { data: userData, error: userError } = await db.auth.getUser(token)
    if (userError || !userData.user) throw new HttpError(401, 'กรุณาเข้าสู่ระบบใหม่')
    const me = userData.user.id
    const { data: myProfile } = await db.from('profiles').select('role, active').eq('id', me).maybeSingle()
    if (!myProfile?.active || myProfile.role !== 'super') throw new HttpError(403, 'เฉพาะแอดมินสูงสุดเท่านั้น')

    let body: Record<string, unknown>
    try { body = await req.json() } catch { throw new HttpError(400, 'ข้อมูลที่ส่งมาไม่ถูกต้อง') }
    const action = body.action

    // ---------- เข้าใช้ล่าสุด ----------
    if (action === 'list') {
      const lastSignIn: Record<string, string | null> = {}
      for (let page = 1; page <= 20; page++) {
        const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 })
        if (error) throw new HttpError(500, 'โหลดข้อมูลการเข้าใช้ไม่สำเร็จ')
        for (const u of data.users) lastSignIn[u.id] = u.last_sign_in_at ?? null
        if (data.users.length < 200) break
      }
      return json(req, 200, { ok: true, lastSignIn })
    }

    // ---------- สร้างบัญชี ----------
    if (action === 'create') {
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
      if (!USERNAME_RE.test(username)) {
        throw new HttpError(400, 'ไอดีใช้ได้เฉพาะภาษาอังกฤษตัวเล็ก ตัวเลข จุด ขีด (3–32 ตัว)')
      }
      const displayName = cleanName(body.display_name)
      const password = cleanPassword(body.password)
      const role = cleanRole(body.role)
      const offices = await cleanOffices(db, role, body.all_offices, body.office_ids)

      const { data: taken } = await db.from('profiles').select('id').eq('username', username).maybeSingle()
      if (taken) throw new HttpError(409, `ไอดี "${username}" มีคนใช้แล้ว ลองไอดีอื่น`)

      const { data: created, error } = await db.auth.admin.createUser({
        email: emailFor(username), password, email_confirm: true,
        user_metadata: { username, display_name: displayName },
      })
      if (error || !created.user) {
        const msg = /already|registered|exists/i.test(error?.message ?? '') ? `ไอดี "${username}" มีคนใช้แล้ว ลองไอดีอื่น` : 'สร้างบัญชีไม่สำเร็จ'
        throw new HttpError(error?.status === 422 ? 409 : 500, msg)
      }
      const id = created.user.id
      const { error: pErr } = await db.from('profiles')
        .update({ display_name: displayName, role, all_offices: offices.all, active: true }).eq('id', id)
      if (pErr) {
        await db.auth.admin.deleteUser(id) // ไม่ให้เหลือบัญชีครึ่งๆ กลางๆ
        throw new HttpError(500, 'สร้างบัญชีไม่สำเร็จ')
      }
      await setOffices(db, id, offices.ids)
      return json(req, 200, { ok: true, id })
    }

    const userId = typeof body.user_id === 'string' ? body.user_id : ''
    if (!userId) throw new HttpError(400, 'ไม่ระบุบัญชี')
    const { data: target } = await db.from('profiles').select('id, role, active, username').eq('id', userId).maybeSingle()
    if (!target) throw new HttpError(404, 'ไม่พบบัญชีนี้')

    // ---------- แก้ชื่อ / สิทธิ์ / สำนักงาน ----------
    if (action === 'update') {
      const displayName = cleanName(body.display_name)
      const role = cleanRole(body.role)
      const offices = await cleanOffices(db, role, body.all_offices, body.office_ids)
      if (target.role === 'super' && role !== 'super' && target.active) await ensureAnotherAdmin(db, userId)
      const { error } = await db.from('profiles')
        .update({ display_name: displayName, role, all_offices: offices.all }).eq('id', userId)
      if (error) throw new HttpError(500, 'บันทึกไม่สำเร็จ')
      await setOffices(db, userId, offices.ids)
      await db.auth.admin.updateUserById(userId, { user_metadata: { username: target.username, display_name: displayName } })
      return json(req, 200, { ok: true })
    }

    // ---------- รีเซ็ตรหัสผ่าน ----------
    if (action === 'reset_password') {
      const password = cleanPassword(body.password)
      const { error } = await db.auth.admin.updateUserById(userId, { password })
      if (error) throw new HttpError(500, 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ')
      // ให้เครื่องที่ล็อกอินค้างไว้ด้วยรหัสเดิมหลุดออก (ban สั้นๆ ตัด refresh token แล้วปลดทันที)
      if (target.active) {
        await db.auth.admin.updateUserById(userId, { ban_duration: '1s' })
        await db.auth.admin.updateUserById(userId, { ban_duration: 'none' })
      }
      return json(req, 200, { ok: true })
    }

    // ---------- ปิด / เปิดใช้งาน ----------
    if (action === 'set_active') {
      const active = body.active === true
      if (!active && userId === me) throw new HttpError(400, 'ปิดใช้งานบัญชีของตัวเองไม่ได้')
      if (!active && target.role === 'super' && target.active) await ensureAnotherAdmin(db, userId)
      const { error } = await db.from('profiles').update({ active }).eq('id', userId)
      if (error) throw new HttpError(500, 'บันทึกไม่สำเร็จ')
      // ปิดใช้งาน = ออกจากระบบทุกเครื่องทันที (ban) / เปิดใหม่ = ยกเลิก ban
      await db.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' })
      return json(req, 200, { ok: true })
    }

    throw new HttpError(400, 'ไม่รู้จักคำสั่งนี้')
  } catch (e) {
    if (e instanceof HttpError) return json(req, e.status, { error: e.message })
    console.error(e)
    return json(req, 500, { error: 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง' })
  }
})
