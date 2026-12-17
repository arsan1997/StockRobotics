// ข้อมูลกลางของทั้งเว็บ: ชนิดหุ่น/อุปกรณ์/สำนักงาน/โรงเรียน/สต็อก/รอบที่กำลังไป + สำนักงานที่เลือก
// ข้อมูลมีขนาดเล็ก (สำนักงานไม่กี่แห่ง โรงเรียนหลักสิบ–ร้อย) จึงโหลดทั้งชุด: ตอนเปิด, หลังบันทึก,
// ตอนกลับมาที่แอป และทุก 1 นาทีระหว่างเปิดค้าง (ยกเว้นหน้ากรอกตัวเลข)
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { supabase } from '../lib/supabase'
import { errMsg } from '../lib/errors'
import { useAuth } from '../auth/context'
import { isNetworkError } from '../auth/messages'
import type { Group, Item, KitLine, Office, OfficeStock, Person, School, SchoolStock, Trip } from '../lib/types'

interface Raw {
  groups: Group[]
  items: Item[]
  lines: KitLine[]
  offices: Office[]
  schools: School[]
  people: Person[]
  officeStock: OfficeStock[]
  schoolStock: SchoolStock[]
  trips: Trip[]
  lastSync: string | null
  /** เวลาที่เริ่มดึงข้อมูลชุดนี้ (ms) */
  loadedAt: number
}

export interface DataValue extends Raw {
  status: 'loading' | 'ready' | 'error'
  error: string | null
  reload: () => Promise<void>
  /** ข้อมูลใหม่ที่สุดสำหรับทำไฟล์ (คืนค่าตรงๆ ไม่ต้องรอ state) · เน็ตหลุด → ชุดล่าสุดที่มี (fresh = false) · ผิดพลาดอย่างอื่น → โยน Error */
  latest: () => Promise<{ raw: Raw; fresh: boolean }>
  /** 'all' หรือรหัสสำนักงาน */
  office: string
  setOffice: (id: string) => void
  activeOffices: Office[]
  officeName: (id: string | null | undefined) => string
  personName: (id: string | null | undefined) => string
  itemById: Map<string, Item>
  groupByKey: Map<string, Group>
  /** สต็อกที่สำนักงาน (office = 'all' → รวมทุกแห่ง) */
  officeQty: (office: string, itemId: string) => number
  officeOut: (office: string, itemId: string) => number
  schoolQty: (schoolId: string, itemId: string) => number
  schoolById: Map<string, School>
}

const DataContext = createContext<DataValue | null>(null)

export function useData(): DataValue {
  const v = useContext(DataContext)
  if (!v) throw new Error('useData ต้องใช้ภายใน <DataProvider>')
  return v
}

const EMPTY: Raw = {
  groups: [], items: [], lines: [], offices: [], schools: [], people: [],
  officeStock: [], schoolStock: [], trips: [], lastSync: null, loadedAt: 0,
}

/** อ่านทุกแถว (Supabase ส่งได้ทีละ 1000) */
async function all<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await build(from, from + 999)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return out
}

async function loadAll(): Promise<Raw> {
  const db = supabase!
  const loadedAt = Date.now()
  const [groups, items, lines, offices, schools, people, officeStock, schoolStock, trips, sync] = await Promise.all([
    all<Group>((a, b) => db.from('robot_groups').select('*').order('sort').range(a, b)),
    all<Item>((a, b) => db.from('items').select('*').order('sort').range(a, b)),
    all<KitLine>((a, b) => db.from('kit_lines').select('*').order('sort').range(a, b)),
    all<Office>((a, b) => db.from('offices').select('id, name, active').order('name').range(a, b)),
    all<School>((a, b) =>
      db.from('schools')
        .select('id, name, office_id, student_count, robot_types, active, robots_recorded_at, robots_recorded_by')
        .order('name').range(a, b)),
    all<Person>((a, b) => db.rpc('people_names').range(a, b) as unknown as PromiseLike<{ data: Person[] | null; error: unknown }>),
    // ต้องเรียงแถวให้แน่นอน ไม่งั้นเกิน 1000 แถวแล้วแบ่งหน้าอาจได้แถวซ้ำ/ตกหล่น
    all<OfficeStock>((a, b) =>
      db.from('office_stock').select('office_id, item_id, qty, out_qty, updated_at').order('office_id').order('item_id').range(a, b)),
    all<SchoolStock>((a, b) =>
      db.from('school_stock').select('school_id, item_id, qty').gt('qty', 0).order('school_id').order('item_id').range(a, b)),
    all<Trip>((a, b) =>
      db.from('trips').select('*, trip_lines(item_id, side, qty)').eq('status', 'out').order('created_at').range(a, b)),
    db.from('sync_runs').select('finished_at').eq('status', 'success').order('finished_at', { ascending: false }).limit(1),
  ])
  if (sync.error) throw sync.error
  return {
    groups, items, lines, offices, schools, people, officeStock, schoolStock, trips, loadedAt,
    lastSync: (sync.data?.[0] as { finished_at: string } | undefined)?.finished_at ?? null,
  }
}

const OFFICE_KEY = 'sr.office'
const MSG_OFFLINE = 'ไม่มีอินเทอร์เน็ต — ต่อเน็ตแล้วระบบจะโหลดข้อมูลให้เอง'

// เก็บข้อมูลล่าสุดไว้นอก component: หน้าโหลดใหม่/เปลี่ยนหน้าแล้วไม่ต้องดึงซ้ำทันที
// และกันการดึงซ้อนกันหลายรอบ (เช่น ตอนเน็ตหลุดแล้วระบบล็อกอินพยายามต่อใหม่)
const TIMEOUT_MS = 30_000
let lastGood: Raw | null = null
let inflight: Promise<Raw> | null = null
const fetchOnce = () => {
  if (!inflight) {
    let timer: number | undefined
    // คำขอค้าง → เลิกรอ ไม่ให้ปุ่มหมุนค้างและรอบถัดไปติดไปด้วย
    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)
    })
    inflight = Promise.race([loadAll(), timeout]).finally(() => {
      window.clearTimeout(timer)
      inflight = null
    })
  }
  return inflight
}

const AUTO_MS = 60_000
/** กลับมาที่แอป: ไม่ดึงซ้ำถ้าเพิ่งดึงมาไม่เกินนี้ */
const FRESH_MS = 5_000

/** หน้าที่กรอกข้อมูล: ห้ามเปลี่ยนตัวเลขใต้มือผู้ใช้ — ฟอร์มจำเลขไว้ตั้งแต่เปิดหน้า ถ้าเลขเดิมเปลี่ยนตาม
 *  ระบบกันบันทึกทับกัน (before) จะจับไม่ได้ */
export const isFormPath = (path: string) => /^\/(count|move|schooledit|tripedit|back)(\/|$)|^\/test\/./i.test(path)

/** ใช้ข้อมูลชุดนี้กับหน้าจอได้ไหม (startPath = หน้าที่อยู่ตอนเริ่มดึง) */
function canApply(r: Raw, startPath: string, force: boolean) {
  if (!lastGood) return true
  if (r.loadedAt < lastGood.loadedAt) return false // ชุดเก่ากว่ามาถึงทีหลัง
  const now = window.location.pathname
  return !isFormPath(now) || (force && now === startPath) // ในหน้ากรอก รับเฉพาะผลหลังบันทึกของหน้านั้นเอง
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { officeIds, role } = useAuth()
  const [raw, setRaw] = useState<Raw>(() => lastGood ?? EMPTY)
  const [status, setStatus] = useState<DataValue['status']>(() => (lastGood ? 'ready' : 'loading'))
  const [error, setError] = useState<string | null>(null)
  const [office, setOfficeState] = useState<string>(() => {
    try { return localStorage.getItem(OFFICE_KEY) || '' } catch { return '' }
  })

  /** ดึงใหม่ + อัปเดตหน้าจอ แล้วคืนข้อมูลชุดนั้น (ไม่สำเร็จ = โยน error) */
  const refresh = useCallback(async (force = false) => {
    const startPath = window.location.pathname
    // force = หลังบันทึก: ต้องดึงใหม่จริง ห้ามใช้ผลของคำขอที่เริ่มก่อนบันทึก
    const r = await (force ? loadAll() : fetchOnce())
    if (canApply(r, startPath, force)) {
      lastGood = r
      setRaw(r)
      setStatus('ready')
      setError(null)
    }
    return r
  }, [])

  const latest = useCallback(async () => {
    try {
      if (navigator.onLine === false) throw new Error(MSG_OFFLINE)
      return { raw: await refresh(), fresh: true }
    } catch (e) {
      if (isNetworkError(e) && lastGood) return { raw: lastGood, fresh: false }
      throw e
    }
  }, [refresh])

  const load = useCallback(async (force: boolean) => {
    // ไม่มีเน็ต: ไม่ยิงคำขอ (ใช้ข้อมูลเดิมถ้ามี) แล้วรอเน็ตกลับมาค่อยโหลด
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError(MSG_OFFLINE)
      setStatus((s) => (s === 'ready' ? 'ready' : 'error'))
      return
    }
    try {
      await refresh(force)
    } catch (e) {
      setError(errMsg(e, 'โหลดข้อมูลไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'))
      setStatus((s) => (s === 'ready' ? 'ready' : 'error'))
    }
  }, [refresh])

  const reload = useCallback(() => load(true), [load])

  useEffect(() => {
    void load(false)
    const onOnline = () => {
      if (!lastGood || !isFormPath(window.location.pathname)) void load(false)
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [load])

  // อัปเดตเอง: ทุก 1 นาทีที่เปิดหน้าจออยู่ + ตอนกลับมาที่แอป + ตอนออกจากหน้ากรอก
  const onForm = isFormPath(useLocation().pathname)
  useEffect(() => {
    if (onForm) return
    const auto = () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return
      refresh().catch(() => undefined) // ไม่สำเร็จ = ใช้ชุดเดิมไปก่อน รอบหน้าลองใหม่
    }
    const onVisible = () => {
      if (!lastGood || Date.now() - lastGood.loadedAt >= FRESH_MS) auto()
    }
    if (lastGood) auto() // เพิ่งออกจากหน้ากรอก: ดึงเสมอ (เช่น ตัวเลขชนกันแล้วจะกลับเข้าไปกรอกใหม่)
    const timer = window.setInterval(auto, AUTO_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [onForm, refresh])

  const setOffice = useCallback((id: string) => {
    setOfficeState(id)
    try { localStorage.setItem(OFFICE_KEY, id) } catch { /* ไม่เป็นไร */ }
  }, [])

  // ค่าเริ่มต้น: เจ้าหน้าที่ → สำนักงานที่ดูแลแห่งแรก · คนอื่น → ทุกสำนักงาน
  const activeOffices = useMemo(() => raw.offices.filter((o) => o.active), [raw.offices])
  const effectiveOffice = useMemo(() => {
    if (office === 'all' || activeOffices.some((o) => o.id === office)) return office
    if (!activeOffices.length) return 'all'
    if (role === 'staff' && officeIds.length && activeOffices.some((o) => o.id === officeIds[0])) return officeIds[0]
    return 'all'
  }, [office, activeOffices, role, officeIds])

  const value = useMemo<DataValue>(() => {
    const officeMap = new Map(raw.offices.map((o) => [o.id, o.name]))
    const peopleMap = new Map(raw.people.map((p) => [p.id, p.display_name]))
    const stockMap = new Map<string, OfficeStock>()
    const totals = new Map<string, { qty: number; out: number }>()
    for (const s of raw.officeStock) {
      stockMap.set(`${s.office_id}|${s.item_id}`, s)
      const t = totals.get(s.item_id) ?? { qty: 0, out: 0 }
      t.qty += s.qty
      t.out += s.out_qty
      totals.set(s.item_id, t)
    }
    const schoolMap = new Map(raw.schoolStock.map((s) => [`${s.school_id}|${s.item_id}`, s.qty]))
    return {
      ...raw,
      status,
      error,
      reload,
      latest,
      office: effectiveOffice,
      setOffice,
      activeOffices,
      officeName: (id) => (id ? officeMap.get(id) ?? '—' : '—'),
      personName: (id) => (id ? peopleMap.get(id) ?? 'ไม่ทราบชื่อ' : '—'),
      itemById: new Map(raw.items.map((i) => [i.id, i])),
      groupByKey: new Map(raw.groups.map((g) => [g.key, g])),
      officeQty: (o, item) => (o === 'all' ? totals.get(item)?.qty ?? 0 : stockMap.get(`${o}|${item}`)?.qty ?? 0),
      officeOut: (o, item) => (o === 'all' ? totals.get(item)?.out ?? 0 : stockMap.get(`${o}|${item}`)?.out_qty ?? 0),
      schoolQty: (sid, item) => schoolMap.get(`${sid}|${item}`) ?? 0,
      schoolById: new Map(raw.schools.map((s) => [s.id, s])),
    }
  }, [raw, status, error, reload, latest, effectiveOffice, setOffice, activeOffices])

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
