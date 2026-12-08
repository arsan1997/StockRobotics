// ดึงรายชื่อสำนักงาน/โรงเรียน/ห้องเรียน จาก EDU School Directory API
// - เรียกจากฝั่งเซิร์ฟเวอร์เท่านั้น (key อยู่ใน Secrets) ห้ามส่ง key กลับเบราว์เซอร์หรือใส่ใน log
// - ไฟล์นี้ไม่ใช้ Deno โดยตรง (รับ env/fetch เป็นพารามิเตอร์) เพื่อทดสอบด้วย node ได้: scripts/test-edu-sync.mjs
// - เก็บเฉพาะข้อมูลโรงเรียน/สำนักงาน/ห้อง/จำนวนเด็ก/ชนิดหุ่น — ไม่มีชื่อนักเรียน

// EDU ให้สูงสุด 50 ต่อหน้า แต่ขอเกิน ~30 แล้วบางโรงได้ robot_types ว่าง (บั๊กฝั่ง EDU พบ 14 ต.ค. 2026) จึงใช้ 20
export const EDU_PAGE_SIZE = 20
export const EDU_TIMEOUT_MS = 15000
export const EDU_MAX_PAGES = 200

export type EduEnv = { url?: string; client?: string; key?: string }

export type SyncClassroom = { edu_classroom_id: string; name: string; student_count: number | null }
export type SyncSchool = {
  edu_school_id: string
  name: string
  office_id: string | null
  academic_year: string | null
  term: string | null
  student_count: number | null
  robot_types: string[]
  classrooms: SyncClassroom[]
}
export type SyncOffice = { id: string; name: string }
export type SyncData = { offices: SyncOffice[]; schools: SyncSchool[]; unknownRobotTypes: string[] }
export type SyncResult = { ok: true; data: SyncData } | { ok: false; message: string }

const text = (value: unknown, max = 200) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim().slice(0, max) || null : null
const count = (value: unknown) => {
  const n = Number(value)
  return value !== null && value !== undefined && value !== '' && Number.isInteger(n) && n >= 0 ? n : null
}

// ---------- ชื่อชนิดหุ่น: EDU อาจส่ง "BOTZEES", "mBot 2", "Botley 2.0" → ชื่อในเว็บคลัง ----------
export const robotKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '')
// ชื่อเรียกอื่น → key ของชื่อในเว็บ ("Code & Go" → codego)
const ROBOT_ALIASES: Record<string, string> = { codeandgo: 'codego', botley20: 'botley' }

/** แปลงชื่อหุ่นจาก EDU เป็นชื่อในตาราง robot_types (ชื่อที่ไม่รู้จักเก็บไว้ตามเดิม และรายงานกลับ) */
export function mapRobotTypes(eduTypes: string[], knownNames: string[]) {
  const byKey = new Map(knownNames.map((name) => [robotKey(name), name]))
  const mapped: string[] = []
  const unknown: string[] = []
  for (const raw of eduTypes) {
    const key = robotKey(raw)
    const name = byKey.get(key) ?? byKey.get(ROBOT_ALIASES[key] ?? '')
    if (name) {
      if (!mapped.includes(name)) mapped.push(name)
    } else {
      if (!mapped.includes(raw)) mapped.push(raw)
      unknown.push(raw)
    }
  }
  return { mapped, unknown }
}

// ---------- แปลงข้อมูลจาก EDU (รับเฉพาะช่องที่ต้องใช้) ----------
export function sanitizeSchool(raw: unknown, knownRobotNames: string[]) {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Record<string, unknown>
  const id = text(s.school_id, 80)
  const name = text(s.school_name)
  if (!id || !name) return null
  const officeRaw = s.office && typeof s.office === 'object' ? (s.office as Record<string, unknown>) : null
  const officeId = officeRaw ? text(officeRaw.office_id, 80) : null
  const office = officeId ? { id: officeId, name: text(officeRaw!.office_name) ?? officeId } : null
  const classrooms: SyncClassroom[] = (Array.isArray(s.classrooms) ? s.classrooms : [])
    .map((c) => (c && typeof c === 'object' ? (c as Record<string, unknown>) : {}))
    .map((c) => ({
      edu_classroom_id: text(c.classroom_id, 80) ?? '',
      name: text(c.classroom_name) ?? '',
      student_count: count(c.student_count),
    }))
    .filter((c) => c.edu_classroom_id)
  const robotRaw = (Array.isArray(s.robot_types) ? s.robot_types : [])
    .map((v) => text(v, 60))
    .filter((v): v is string => Boolean(v))
  const robots = mapRobotTypes(robotRaw, knownRobotNames)
  // จำนวนเด็กทั้งโรงเรียน: ใช้ค่าจาก EDU ถ้ามี ไม่งั้นรวมจากห้อง (ถ้ามีครบ)
  const roomCounts = classrooms.map((c) => c.student_count)
  const summed = roomCounts.length && roomCounts.every((n) => n !== null)
    ? roomCounts.reduce((a, b) => a + (b as number), 0)
    : null
  const school: SyncSchool = {
    edu_school_id: id,
    name,
    office_id: office?.id ?? null,
    academic_year: text(s.academic_year, 10),
    term: text(s.term, 4),
    student_count: count(s.student_count) ?? summed,
    robot_types: robots.mapped,
    classrooms,
  }
  return { school, office, unknownRobotTypes: robots.unknown }
}

// ---------- เรียก EDU ทีละหน้าจนครบ ----------
export async function fetchAllFromEdu(
  env: EduEnv,
  knownRobotNames: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<SyncResult> {
  if (!env.url || !env.client || !env.key) {
    return { ok: false, message: 'ยังไม่ได้ตั้งค่าการเชื่อมต่อ EDU (EDU_API_URL / EDU_API_CLIENT / EDU_API_KEY)' }
  }
  const offices = new Map<string, SyncOffice>()
  const schools = new Map<string, SyncSchool>()
  const unknown = new Set<string>()

  for (let page = 1; page <= EDU_MAX_PAGES; page++) {
    const url = new URL(env.url.replace(/\/+$/, ''))
    url.searchParams.set('page', String(page))
    url.searchParams.set('page_size', String(EDU_PAGE_SIZE))
    let response: Response
    try {
      response = await fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json', 'x-api-client': env.client, 'x-api-key': env.key },
        signal: AbortSignal.timeout(EDU_TIMEOUT_MS),
      })
    } catch {
      return { ok: false, message: `EDU ไม่ตอบ (หน้า ${page}) กรุณาลองใหม่` }
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, message: 'EDU ไม่อนุญาต — ตรวจ EDU_API_CLIENT / EDU_API_KEY' }
    }
    if (!response.ok) return { ok: false, message: `EDU ตอบกลับผิดปกติ (รหัส ${response.status}, หน้า ${page})` }

    let body: Record<string, unknown>
    try {
      body = (await response.json()) as Record<string, unknown>
    } catch {
      return { ok: false, message: `อ่านข้อมูลจาก EDU ไม่ได้ (หน้า ${page})` }
    }
    const rows = Array.isArray(body.data) ? body.data : []
    for (const raw of rows) {
      const parsed = sanitizeSchool(raw, knownRobotNames)
      if (!parsed) continue
      schools.set(parsed.school.edu_school_id, parsed.school)
      if (parsed.office) offices.set(parsed.office.id, parsed.office)
      parsed.unknownRobotTypes.forEach((t) => unknown.add(t))
    }
    const pagination = (body.pagination ?? {}) as Record<string, unknown>
    if (!rows.length || pagination.has_more !== true) {
      return { ok: true, data: { offices: [...offices.values()], schools: [...schools.values()], unknownRobotTypes: [...unknown] } }
    }
  }
  return { ok: false, message: `ข้อมูลจาก EDU เกิน ${EDU_MAX_PAGES} หน้า — หยุดไว้ก่อน` }
}
