import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/context'
import { Icon } from '../../components/Icon'
import { RobotFilterChips, robotMatcher, useRobotFilter } from '../../components/RobotFilterChips'
import { SchoolPicker } from '../../components/SchoolPicker'
import { useToast } from '../../components/Toast'
import { useModalDialog } from '../../components/useModalDialog'
import {
  addPending,
  countLines,
  STALE_CODE,
  countStatus,
  digitsOnly,
  flushPending,
  isCounted,
  pendingKind,
  pendingPlace,
  readPending,
  removePending,
  stepCount,
  type Counted,
  type CountStatus,
  type PendingCount,
} from '../../lib/countCalc'
import { buildRobotGroups, robotItemIcons, schoolCountRows, schoolKitItems, TAG_ADDED, TAG_HAS } from '../../lib/robotGroups'
import {
  dateText,
  loadBase,
  loadOffice,
  loadSchoolStock,
  submitCount,
  submitSchoolCount,
  type CountBase,
  type CountItem,
  type LastCount,
  type StockRow,
} from './data'
import { InstallBanner } from './InstallBanner'

const OFFICE_KEY = 'stockhub.countOffice'
const SCHOOL_KEY = 'stockhub.countSchool'
/** key = 'o:<สำนักงาน>' หรือ 's:<โรงเรียน>' — สำนักงานใช้ชื่อเดิม (ตัวเลขที่กรอกค้างไว้ก่อนอัปเดตไม่หาย) */
const draftKey = (key: string) => (key.startsWith('s:') ? `stockhub.countDraft.s.${key.slice(2)}` : `stockhub.countDraft.${key.slice(2)}`)
const addedKey = (key: string) => `stockhub.countAdded.${key.slice(2)}`
const ZERO: StockRow = { good: 0, broken: 0, testing: 0 }
const sign = (n: number) => (n > 0 ? '+' + n : String(n))
const num = (n: number) => n.toLocaleString('th-TH')

/* ---------- ที่เก็บในเครื่อง (ปลอดภัยแม้ถูกปิดใช้) ---------- */
const safe = <T,>(fn: () => T, fallback: T): T => {
  try {
    return fn()
  } catch {
    return fallback
  }
}
function readDraft(key: string): Record<string, Counted> {
  if (!key) return {}
  return safe(() => {
    const v = JSON.parse(sessionStorage.getItem(draftKey(key)) ?? '{}') as Record<string, Counted>
    return v && typeof v === 'object' ? v : {}
  }, {})
}
function writeDraft(key: string, counts: Record<string, Counted>) {
  if (!key) return
  safe(() => {
    if (Object.values(counts).some(isCounted)) sessionStorage.setItem(draftKey(key), JSON.stringify(counts))
    else sessionStorage.removeItem(draftKey(key))
  }, undefined)
}
/** รายการที่ "เพิ่มเอง" ตอนนับโรงเรียน (เก็บไว้พร้อมตัวเลขที่กรอก) */
function readAdded(key: string): string[] {
  if (!key) return []
  return safe(() => {
    const v = JSON.parse(sessionStorage.getItem(addedKey(key)) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  }, [])
}
function writeAdded(key: string, ids: string[]) {
  if (!key) return
  safe(() => (ids.length ? sessionStorage.setItem(addedKey(key), JSON.stringify(ids)) : sessionStorage.removeItem(addedKey(key))), undefined)
}
const ownPending = (userId: string | undefined) => safe(() => readPending(localStorage).filter((p) => p.user_id === userId), [])

function newRef(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : // เบราว์เซอร์เก่ามาก (ไม่มี randomUUID) — สร้าง UUID v4 จากตัวเลขสุ่มที่ปลอดภัย
      '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
        (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16),
      )
}

/* ---------- ช่องกรอกตัวเลขแบบปุ่มใหญ่ ---------- */
function BigStepper({
  id,
  value,
  placeholder,
  label,
  disabled,
  onStep,
  onType,
}: {
  id: string
  value: string
  placeholder: number
  label: string
  disabled: boolean
  onStep: (d: number) => void
  onType: (v: string) => void
}) {
  return (
    <div className="big-stepper">
      <button type="button" aria-label={`ลด ${label}`} disabled={disabled} onClick={() => onStep(-1)}>
        −
      </button>
      <input
        id={id}
        name={id}
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        value={value}
        placeholder={String(placeholder)}
        aria-label={label}
        readOnly={disabled}
        onChange={(e) => onType(digitsOnly(e.target.value))}
      />
      <button type="button" aria-label={`เพิ่ม ${label}`} disabled={disabled} onClick={() => onStep(1)}>
        +
      </button>
    </div>
  )
}

/* ---------- หน้าต่างยืนยัน ---------- */
interface DiffRow {
  item: CountItem
  sysTotal: number
  sysBroken: number
  st: CountStatus
}
function SaveDialog({
  officeName,
  counted,
  totalItems,
  diffs,
  offline,
  onConfirm,
  onClosed,
}: {
  officeName: string
  counted: number
  totalItems: number
  diffs: DiffRow[]
  offline: boolean
  onConfirm: (note: string | null) => void
  onClosed: () => void
}) {
  const { ref, close, onBackdropClick } = useModalDialog(onClosed)
  const [note, setNote] = useState('')
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    close()
    onConfirm(note.trim() || null)
  }
  return (
    <dialog ref={ref} className="dlg" aria-labelledby="c-title" onClick={onBackdropClick} {...({ closedby: 'any' } as Record<string, string>)}>
      <div className="dlg-head">
        <h1 id="c-title">ยืนยันผลตรวจนับ</h1>
      </div>
      <form onSubmit={onSubmit}>
        <div className="dlg-body">
          <p style={{ marginBottom: 8 }}>
            {officeName} · นับแล้ว {counted}/{totalItems} รายการ · ระบบจะปรับตัวเลขตามที่นับได้ <strong>{diffs.length}</strong> รายการ:
          </p>
          <ul className="list" style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius)' }}>
            {diffs.length ? (
              diffs.map((d) => (
                <li key={d.item.id}>
                  <span className="grow">{d.item.name}</span>
                  <span className="small">
                    ทั้งหมด {num(d.sysTotal)} → <strong>{num(d.st.total)}</strong> · เสีย {num(d.sysBroken)} → <strong>{num(d.st.broken)}</strong>
                  </span>
                </li>
              ))
            ) : (
              <li>ทุกรายการที่นับตรงกับระบบ</li>
            )}
          </ul>
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="c-note">เหตุผลที่ต่าง (ถ้ารู้)</label>
            <textarea
              className="input"
              id="c-note"
              name="note"
              maxLength={500}
              placeholder="เช่น แบตเตอรี่เสื่อม 3 ก้อน, หาไม่เจอ 1 ตัว"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} data-autofocus>
            กลับไปนับต่อ
          </button>
          <button className="btn btn-primary" type="submit">
            {offline ? 'เก็บไว้ในเครื่องก่อน' : 'ยืนยัน บันทึก'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ---------- เพิ่มรายการที่จะนับ (โหมดโรงเรียน) ---------- */
function AddItemDialog({ options, onAdd, onClosed }: { options: CountItem[]; onAdd: (id: string) => void; onClosed: () => void }) {
  const { ref, close } = useModalDialog(onClosed)
  const [pick, setPick] = useState(options[0]?.id ?? '')
  return (
    <dialog ref={ref} className="dlg" aria-labelledby="add-title" {...({ closedby: 'closerequest' } as Record<string, string>)}>
      <div className="dlg-head">
        <h1 id="add-title">เพิ่มรายการที่จะนับ</h1>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          close()
          if (pick) onAdd(pick)
        }}
      >
        <div className="dlg-body stack">
          <div className="field">
            <label htmlFor="add-item">รายการอุปกรณ์</label>
            <select className="input" id="add-item" value={pick} aria-describedby="add-hint" data-autofocus onChange={(e) => setPick(e.target.value)}>
              {options.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <span className="hint" id="add-hint">
              ใช้เมื่อโรงเรียนมีของที่ไม่อยู่ในชุดของชนิดหุ่น เช่น ถ่านชาร์จ
            </span>
          </div>
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close}>
            ยกเลิก
          </button>
          <button className="btn btn-primary" type="submit" disabled={!pick}>
            เพิ่ม
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ================= หน้าตรวจนับ ================= */
type Mode = 'office' | 'school'
interface Target {
  key: string
  stock: Map<string, StockRow>
  last: LastCount | null
  variants?: Map<string, string>
  tripOut?: { out_at: string | null; expected_return_date: string | null } | null
}
const TAG_CLASS = (t: string) => (t === TAG_ADDED ? 'b-orange' : t === TAG_HAS ? 'b-ok' : 'b-outline')

export default function CountPage() {
  const { profile, role, officeIds, canEditOffice } = useAuth()
  const userId = profile?.id
  const [params, setParams] = useSearchParams()
  const mode: Mode = params.get('mode') === 'school' ? 'school' : 'office'
  const [base, setBase] = useState<CountBase | null>(null)
  const [baseErr, setBaseErr] = useState<string | null>(null)
  const [officeId, setOfficeId] = useState('')
  const [schoolId, setSchoolId] = useState(() => params.get('school') ?? safe(() => localStorage.getItem(SCHOOL_KEY) ?? '', ''))
  const [target, setTarget] = useState<Target | null>(null)
  const [targetErr, setTargetErr] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ key: string; counts: Record<string, Counted> }>({ key: '', counts: {} })
  const [addedState, setAddedState] = useState<{ key: string; ids: string[] }>({ key: '', ids: [] })
  const [online, setOnline] = useState(() => navigator.onLine)
  const [pending, setPending] = useState<PendingCount[]>(() => ownPending(userId))
  const [done, setDone] = useState<{ queued: boolean; text: string } | null>(null)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [group, setGroup] = useRobotFilter('count')
  const [toast, toastNode] = useToast()
  const attemptRef = useRef<string | null>(null) // เลขอ้างอิงของการบันทึกครั้งนี้ (ใช้ซ้ำตอนกดบันทึกใหม่)
  const flushing = useRef(false)
  const targetReq = useRef(0)
  const topRef = useRef<HTMLDivElement>(null)
  const keyRef = useRef('')

  /* ---------- โหลด ---------- */
  const loadBaseData = useCallback(async () => {
    try {
      setBase(await loadBase())
      setBaseErr(null)
    } catch (e) {
      setBaseErr((e as Error).message || 'โหลดข้อมูลไม่สำเร็จ')
    }
  }, [])
  useEffect(() => {
    void loadBaseData()
  }, [loadBaseData])

  // สำนักงานเริ่มต้น: ที่เลือกครั้งก่อน → สำนักงานแรกที่ดูแล (เจ้าหน้าที่) → สำนักงานแรก
  useEffect(() => {
    if (!base || officeId || !base.offices.length) return
    const ids = base.offices.map((o) => o.id)
    const saved = safe(() => localStorage.getItem(OFFICE_KEY), null)
    const mine = role === 'staff' && !profile?.all_offices ? officeIds.find((id) => ids.includes(id)) : undefined
    setOfficeId(saved && ids.includes(saved) ? saved : (mine ?? ids[0]))
  }, [base, officeId, role, profile?.all_offices, officeIds])

  const school = base?.schools.find((s) => s.id === schoolId) ?? null
  const key = mode === 'office' ? (officeId ? `o:${officeId}` : '') : school ? `s:${school.id}` : ''
  useEffect(() => {
    keyRef.current = key
  }, [key])

  const reloadTarget = useCallback(async (k: string) => {
    const req = ++targetReq.current
    try {
      const id = k.slice(2)
      const t: Target = k.startsWith('o:') ? { key: k, ...(await loadOffice(id)) } : { key: k, ...(await loadSchoolStock(id)) }
      if (req !== targetReq.current) return
      setTarget(t)
      setTargetErr(null)
    } catch (e) {
      if (req !== targetReq.current) return
      setTargetErr((e as Error).message || 'โหลดตัวเลขในระบบไม่สำเร็จ')
    }
  }, [])
  useEffect(() => {
    if (key) void reloadTarget(key)
  }, [key, reloadTarget])

  const resetMessages = () => {
    setDone(null)
    setSaveErr(null)
    setTargetErr(null)
    attemptRef.current = null
  }
  const chooseMode = (m: Mode) => {
    if (m === mode) return
    resetMessages()
    setParams(m === 'school' ? { mode: 'school' } : {}, { replace: true })
  }
  const chooseOffice = (id: string) => {
    setOfficeId(id)
    setTarget(null)
    resetMessages()
    safe(() => localStorage.setItem(OFFICE_KEY, id), undefined)
  }
  const chooseSchool = (id: string | null) => {
    setSchoolId(id ?? '')
    setTarget(null)
    resetMessages()
    safe(() => (id ? localStorage.setItem(SCHOOL_KEY, id) : localStorage.removeItem(SCHOOL_KEY)), undefined)
  }

  // ตัวเลขที่กรอกค้างไว้ของที่นี้ (กันโหลดหน้าใหม่แล้วหาย)
  const counts = draft.key === key ? draft.counts : readDraft(key)
  const setCounts = (fn: (c: Record<string, Counted>) => Record<string, Counted>) => {
    // ใช้ค่าล่าสุดใน state เสมอ (กดปุ่ม −/+ เร็วๆ ติดกันแล้วไม่นับพลาด)
    setDraft((prev) => {
      const next = fn(prev.key === key ? prev.counts : readDraft(key))
      writeDraft(key, next)
      return { key, counts: next }
    })
    setSaveErr(null)
  }
  const added = addedState.key === key ? addedState.ids : readAdded(key)
  const setAdded = (ids: string[]) => {
    setAddedState({ key, ids })
    writeAdded(key, ids)
  }

  /* ---------- ส่งผลที่เก็บไว้ในเครื่อง ---------- */
  const flush = useCallback(async () => {
    if (!userId || flushing.current || !navigator.onLine) return
    flushing.current = true
    try {
      const send = (p: PendingCount) =>
        pendingKind(p) === 'school'
          ? submitSchoolCount({ school_id: p.school_id!, lines: p.lines, note: p.note, client_ref: p.client_ref })
          : submitCount(p)
      const r = await flushPending(localStorage, userId, send)
      setPending(ownPending(userId))
      if (r.sent.length) {
        toast(`ส่งผลตรวจนับที่เก็บไว้ขึ้นระบบแล้ว ${r.sent.length} รายการ`)
        // ข้อความ "เก็บไว้ในเครื่อง" ล้าสมัยแล้ว → เปลี่ยนเป็นข้อความส่งสำเร็จ
        setDone((d) => (d?.queued ? { queued: false, text: 'ส่งผลตรวจนับที่เก็บไว้ในเครื่องขึ้นระบบแล้ว — ตัวเลขในระบบถูกปรับตามที่นับได้' } : d))
        // โหลดตัวเลขของที่ที่เปิดอยู่ใหม่ ถ้าเพิ่งถูกปรับ
        const cur = keyRef.current
        const hit = r.sent.some((p) => (pendingKind(p) === 'school' ? `s:${p.school_id}` : `o:${p.office_id}`) === cur)
        if (cur && hit) void reloadTarget(cur)
      }
    } catch {
      /* ใช้ localStorage ไม่ได้ — ข้าม */
    } finally {
      flushing.current = false
    }
  }, [userId, toast, reloadTarget])

  useEffect(() => {
    const on = () => {
      setOnline(true)
      void flush()
    }
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    void flush()
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [flush])

  /* ---------- คำนวณ ---------- */
  const items = base?.items ?? []
  const offices = base?.offices ?? []
  const itemMap = new Map(items.map((i) => [i.id, i]))
  const officeName = offices.find((o) => o.id === officeId)?.name ?? ''
  const placeName = mode === 'office' ? officeName : (school?.name ?? '')
  const editOffice = mode === 'office' ? officeId : (school?.office_id ?? '')
  const canEdit = !!editOffice && canEditOffice(editOffice)
  const ready = !!target && target.key === key
  const sysOf = (id: string) => (ready ? (target.stock.get(id) ?? ZERO) : ZERO)
  const catalog = base?.catalog ?? null
  const groups = catalog ? buildRobotGroups(catalog.types, catalog.rules) : null
  const icons = catalog ? robotItemIcons(catalog.types, catalog.rules, items) : new Map<string, string>()

  // รายการที่ต้องนับ: สำนักงาน = ทุกรายการ / โรงเรียน = ของในชุดของชนิดหุ่น + ของที่โรงเรียนมี + ที่เพิ่มเอง
  const kit =
    mode === 'school' && school && ready && catalog
      ? schoolKitItems(school.robot_types, target.variants ?? new Map(), catalog.types, catalog.rules)
      : { tags: new Map<string, string[]>(), missingVariant: [] as string[] }
  const rowDefs: { id: string; tags: string[] }[] =
    mode === 'office'
      ? items.map((i) => ({ id: i.id, tags: [] }))
      : school && ready
        ? schoolCountRows(
            items.map((i) => i.id),
            kit.tags,
            [...target.stock].filter(([, s]) => s.good + s.broken > 0).map(([id]) => id),
            added,
          )
        : []
  const rows = rowDefs.map(({ id, tags }) => {
    const item = itemMap.get(id)!
    const s = sysOf(id)
    const sysTotal = s.good + s.broken
    return { item, tags, s, sysTotal, st: countStatus(sysTotal, s.broken, counts[id]) }
  })
  const rowIds = rows.map((r) => r.item.id)
  const wanted = mode === 'school' ? (school?.robot_types ?? []) : null
  const match = groups ? robotMatcher(groups, rowIds, group, wanted) : () => true
  const shownRows = rows.filter((r) => match(r.item.id))
  const countedRows = rows.filter((r) => r.st.state !== 'none')
  const diffRows = countedRows.filter((r) => r.st.state !== 'ok')
  const pct = rows.length ? (countedRows.length / rows.length) * 100 : 0

  /* ---------- บันทึก ---------- */
  const openSave = () => {
    if (!countedRows.length) return toast('ยังไม่ได้กรอกตัวเลขที่นับ')
    const bad = countedRows.find((r) => r.st.state === 'bad')
    if (bad) {
      setSaveErr(`${bad.item.name}: ของเสียมากกว่าทั้งหมด — ตรวจตัวเลขอีกครั้ง`)
      if (!match(bad.item.id)) setGroup('all')
      requestAnimationFrame(() => document.getElementById(`c-${bad.item.id}-0`)?.focus())
      return
    }
    setConfirming(true)
  }

  const doSave = async (note: string | null) => {
    if (!userId) return
    const saveKey = key
    const isSchool = mode === 'school'
    if (isSchool && !school) return
    // ส่งตัวเลขในระบบที่เห็นบนการ์ดไปด้วย — ถ้ามีคนบันทึกระหว่างนับ ระบบจะไม่รับ (กันทับกันเงียบๆ)
    const lines = countLines(rowIds, counts, (id) => {
      const s = sysOf(id)
      return [s.good + s.broken, s.broken]
    })
    attemptRef.current ??= newRef()
    const ref = attemptRef.current
    const queue = () => {
      const list = safe(
        () =>
          addPending(localStorage, {
            client_ref: ref,
            user_id: userId,
            kind: isSchool ? 'school' : 'office',
            ...(isSchool ? { school_id: school!.id, school_name: school!.name } : {}),
            office_id: editOffice,
            office_name: isSchool ? school!.name : officeName,
            lines,
            note,
            created_at: new Date().toISOString(),
          }),
        null,
      )
      if (!list) {
        setSaveErr('ไม่มีเน็ต และเก็บไว้ในเครื่องไม่ได้ — ตัวเลขที่นับยังอยู่ครบ ลองบันทึกอีกครั้งเมื่อมีเน็ต')
        return
      }
      setPending(ownPending(userId))
      attemptRef.current = null
      setCounts(() => ({}))
      setDone({ queued: true, text: 'เก็บผลตรวจนับไว้ในเครื่องแล้ว — จะส่งขึ้นระบบอัตโนมัติเมื่อกลับมาออนไลน์' })
      toast('เก็บไว้ในเครื่องแล้ว')
      topRef.current?.scrollIntoView({ behavior: 'smooth' })
    }

    setSaveErr(null)
    setDone(null)
    if (!navigator.onLine) return queue()
    setSaving(true)
    const r = isSchool
      ? await submitSchoolCount({ school_id: school!.id, lines, note, client_ref: ref })
      : await submitCount({ office_id: officeId, lines, note, client_ref: ref })
    setSaving(false)
    if (r === 'network') return queue()
    if (r !== 'ok') {
      setSaveErr(r.error)
      // ตัวเลขในระบบไม่ตรงกับที่เห็นตอนนับ → โหลดตัวเลขใหม่ (ตัวเลขที่กรอกยังอยู่ ให้เทียบแล้วบันทึกอีกครั้ง)
      if (r.code === STALE_CODE) void reloadTarget(saveKey)
      return
    }
    attemptRef.current = null
    safe(() => removePending(localStorage, ref), [])
    setCounts(() => ({}))
    if (isSchool) setAdded([])
    setDone({
      queued: false,
      text: isSchool
        ? `บันทึกผลตรวจนับ${school!.name}แล้ว — ตัวเลขของโรงเรียนถูกปรับตามที่นับได้ และบันทึกในประวัติว่าใครนับ`
        : `บันทึกผลตรวจนับ${officeName}แล้ว — ตัวเลขในระบบถูกปรับตามที่นับได้`,
    })
    toast('บันทึกผลตรวจนับแล้ว')
    topRef.current?.scrollIntoView({ behavior: 'smooth' })
    void reloadTarget(saveKey)
  }

  /* ---------- วาด ---------- */
  const loading = (!base && !baseErr) || (!!base && !!key && !ready && !targetErr)
  const myOffices = officeIds.map((id) => offices.find((o) => o.id === id)?.name ?? id).join(', ')
  const readOnlyNote =
    role === 'viewer'
      ? 'บัญชีนี้ดูได้อย่างเดียว บันทึกผลตรวจนับไม่ได้'
      : !canEdit && key
        ? mode === 'school'
          ? `ดูได้อย่างเดียว — บัญชีนี้ตรวจนับได้เฉพาะโรงเรียนในสำนักงานที่ดูแล${myOffices ? ` (${myOffices})` : ''}`
          : 'บัญชีนี้บันทึกผลตรวจนับได้เฉพาะสำนักงานที่ดูแล — สำนักงานนี้ดูได้อย่างเดียว'
        : null
  const failedPending = pending.filter((p) => p.error)
  const waitingPending = pending.filter((p) => !p.error)
  const pickerOffice = role === 'staff' && !profile?.all_offices ? (officeIds[0] ?? '') : ''
  const addOptions = items.filter((i) => !rowIds.includes(i.id))
  const lastText = (l: LastCount | null, none: string) => (l ? `ตรวจนับล่าสุด: ${dateText(l.created_at)} โดย ${l.by ?? 'ไม่ทราบชื่อ'}` : none)

  return (
    <div className="count-page" ref={topRef}>
      <title>ตรวจนับ — StockRobotics</title>
      <InstallBanner />

      {!online && (
        <div className="offline-bar" role="status">
          <Icon name="alert" />
          <div>
            <strong>ไม่มีเน็ต</strong> — นับต่อได้ตามปกติ จะบันทึกเมื่อกลับมาออนไลน์
          </div>
        </div>
      )}

      <div className="page-head">
        <div>
          <h1>ตรวจนับ</h1>
          <p className="desc">
            {mode === 'office'
              ? 'นับของที่อยู่ในสำนักงานจริง กรอก "ทั้งหมด" กับ "เสีย" ต่อรายการ'
              : 'ไปที่โรงเรียน นับของของโรงเรียน กรอก "ทั้งหมด" กับ "เสีย" ต่อรายการ'}
          </p>
        </div>
      </div>

      <div className="mode-row">
        <span className="seg" role="group" aria-label="ตรวจนับที่ไหน">
          <button type="button" aria-pressed={mode === 'office'} onClick={() => chooseMode('office')}>
            <Icon name="building" />
            สต็อกสำนักงาน
          </button>
          <button type="button" aria-pressed={mode === 'school'} onClick={() => chooseMode('school')}>
            <Icon name="school" />
            สต็อกโรงเรียน
          </button>
        </span>
      </div>

      {waitingPending.length > 0 && (
        <div className="alert alert-warn pending-note" role="status">
          <Icon name="info" />
          <div className="grow">
            มีผลตรวจนับรอส่ง {waitingPending.length} รายการ ({[...new Set(waitingPending.map(pendingPlace))].join(', ')})
            {online ? ' — กำลังส่งขึ้นระบบ' : ' — จะส่งอัตโนมัติเมื่อกลับมาออนไลน์'}
          </div>
          {online && (
            <button className="btn btn-sm" type="button" onClick={() => void flush()}>
              ส่งตอนนี้
            </button>
          )}
        </div>
      )}
      {failedPending.map((p) => (
        <div className="alert alert-danger pending-note" role="alert" key={p.client_ref}>
          <Icon name="alert" />
          <div className="grow">
            <strong>ส่งผลตรวจนับที่เก็บไว้ไม่สำเร็จ</strong> ({pendingPlace(p)} · {dateText(p.created_at)}) — {p.error}
          </div>
          <button
            className="btn btn-sm btn-danger"
            type="button"
            onClick={() => {
              safe(() => removePending(localStorage, p.client_ref), [])
              setPending(ownPending(userId))
              toast('ลบผลตรวจนับที่ส่งไม่ได้ออกจากเครื่องแล้ว')
            }}
          >
            ลบออกจากเครื่อง
          </button>
        </div>
      ))}

      {done && (
        <div className="alert alert-ok" role="status" style={{ marginBottom: 12 }}>
          <Icon name="check" />
          <div className="grow">{done.text}</div>
          {!done.queued && (
            <Link className="btn btn-sm" to="/history">
              ดูในประวัติ
            </Link>
          )}
        </div>
      )}
      {saveErr && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>บันทึกไม่สำเร็จ</strong> — {saveErr} · ตัวเลขที่นับยังอยู่ครบ แก้ตามที่แจ้งแล้วกดบันทึกอีกครั้ง
          </div>
        </div>
      )}
      {(baseErr || targetErr) && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>โหลดข้อมูลไม่สำเร็จ</strong> — {baseErr ?? targetErr}
          </div>
          <button className="btn btn-sm" type="button" onClick={() => (baseErr ? void loadBaseData() : void reloadTarget(key))}>
            ลองใหม่
          </button>
        </div>
      )}

      {/* ===== สต็อกสำนักงาน ===== */}
      {mode === 'office' && (
        <>
          <div className="filters">
            <div className="field">
              <label htmlFor="office">สำนักงานที่ตรวจนับ</label>
              <select className="input" id="office" value={officeId} onChange={(e) => chooseOffice(e.target.value)} disabled={!offices.length}>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
            {ready && (
              <div className="small muted" style={{ paddingBottom: 8 }}>
                {lastText(target.last, 'ยังไม่เคยตรวจนับสำนักงานนี้')}
              </div>
            )}
          </div>
          <div className="alert alert-info" style={{ marginBottom: 12 }}>
            <Icon name="info" />
            <div>
              นับเฉพาะของที่ <strong>อยู่ในสำนักงานตอนนี้</strong> · "ทั้งหมด" รวมของเสียด้วย · ของที่ไปทดสอบอยู่ไม่ต้องนับ
            </div>
          </div>
        </>
      )}

      {/* ===== สต็อกโรงเรียน ===== */}
      {mode === 'school' && base && (
        <>
          <div className="card card-body" style={{ marginBottom: 12 }}>
            <SchoolPicker
              idPrefix="count-school"
              schools={base.schools}
              offices={offices}
              types={catalog?.types ?? []}
              value={school?.id ?? null}
              defaultOffice={pickerOffice}
              onChange={chooseSchool}
            />
          </div>
          {school && ready && (
            <p className="last-line">
              {school.name} · {lastText(target.last, 'ยังไม่เคยตรวจนับโรงเรียนนี้')}
            </p>
          )}
          {school && ready && target.tripOut && (
            <div className="alert alert-warn" role="alert" style={{ marginBottom: 12 }}>
              <Icon name="truck" />
              <div>
                <strong>โรงเรียนนี้มีนัดไปทดสอบที่ยังไม่กลับ — อย่านับของที่สำนักงานพามา</strong>
                {target.tripOut.out_at ? ` · ออกไป ${dateText(target.tripOut.out_at)}` : ''}
                {target.tripOut.expected_return_date ? ` · ควรกลับ ${dateText(target.tripOut.expected_return_date)}` : ''}
              </div>
            </div>
          )}
          {school && (
            <div className="alert alert-info" style={{ marginBottom: 12 }}>
              <Icon name="info" />
              <div>
                นับ<strong>ของของโรงเรียน</strong>ที่อยู่ที่โรงเรียนตอนนี้ · "ทั้งหมด" รวมของเสียด้วย · ไม่ต้องนับของที่สำนักงานพามาทดสอบ ·
                บันทึกแล้วตัวเลขของโรงเรียนจะถูกปรับตามที่นับได้ และเก็บในประวัติว่าใครนับ
              </div>
            </div>
          )}
          {school && ready && kit.missingVariant.length > 0 && (
            <div className="alert alert-warn" style={{ marginBottom: 12 }}>
              <Icon name="alert" />
              <div>
                โรงเรียนนี้ยังไม่เลือกรุ่น {kit.missingVariant.join(', ')} — แสดงของของทุกรุ่น (นับเฉพาะที่มีจริง) · เลือกรุ่นได้ที่หน้า{' '}
                <Link to="/directory">โรงเรียน / สำนักงาน</Link>
              </div>
            </div>
          )}
          {!school && (
            <div className="card">
              <div className="empty">
                <Icon name="school" />
                <h3>เลือกโรงเรียนที่จะตรวจนับ</h3>
                <p>เลือกสำนักงาน แล้วกดช่อง "โรงเรียน" เพื่อดูรายชื่อ หรือพิมพ์ค้นหา</p>
              </div>
            </div>
          )}
        </>
      )}

      {readOnlyNote && (
        <div className="alert alert-info" style={{ marginBottom: 12 }}>
          <Icon name={role === 'viewer' ? 'info' : 'lock'} />
          <div>{readOnlyNote}</div>
        </div>
      )}

      {loading && (
        <div className="count-grid" aria-busy="true">
          <span className="sr-only" role="status">
            กำลังโหลด…
          </span>
          {[0, 1].map((k) => (
            <div className="ccard" key={k}>
              <div className="skel w-50" />
              <div className="skel" />
              <div className="skel h-lg" />
            </div>
          ))}
        </div>
      )}

      {base && offices.length === 0 && mode === 'office' && (
        <div className="card">
          <div className="empty">
            <Icon name="building" />
            <h3>ยังไม่มีสำนักงาน</h3>
            <p>ให้แอดมินหรือเจ้าหน้าที่กด "ดึงข้อมูลล่าสุด" ในหน้าโรงเรียน / สำนักงานก่อน</p>
          </div>
        </div>
      )}

      {base && items.length === 0 && key && (
        <div className="card">
          <div className="empty">
            <Icon name="box" />
            <h3>ยังไม่มีรายการอุปกรณ์</h3>
            <p>ให้แอดมินเพิ่มรายการอุปกรณ์ก่อน แล้วค่อยกลับมาตรวจนับ</p>
          </div>
        </div>
      )}

      {ready && items.length > 0 && (
        <div>
          {groups && (
            <RobotFilterChips
              groups={groups}
              itemIds={rowIds}
              value={group}
              onChange={setGroup}
              wanted={wanted}
              done={(id) => isCounted(counts[id])}
            />
          )}
          {mode === 'school' && rows.length === 0 && (
            <p className="small muted" style={{ marginBottom: 12 }}>
              ยังไม่มีรายการที่ต้องนับของโรงเรียนนี้ (ไม่มีชุดอุปกรณ์ของชนิดหุ่นที่โรงเรียนใช้ และยังไม่มีของในระบบ) — กด "เพิ่มรายการ" เพื่อเลือกเอง
            </p>
          )}
          <div className={`count-grid${canEdit ? '' : ' is-locked'}`}>
            {shownRows.map(({ item, tags, s, sysTotal, st }) => {
              const c = counts[item.id]
              const cls = { none: '', ok: ' is-ok', diff: ' is-diff', bad: ' is-bad' }[st.state]
              const parts = [st.dTotal ? `ทั้งหมด ${sign(st.dTotal)}` : '', st.dBroken ? `เสีย ${sign(st.dBroken)}` : ''].filter(Boolean)
              const step = (k: 0 | 1) => (d: number) =>
                setCounts((all) => ({ ...all, [item.id]: stepCount(all[item.id], [sysTotal, s.broken], k, d) }))
              const type = (k: 0 | 1) => (v: string) =>
                setCounts((all) => {
                  const cur: Counted = all[item.id] ? [all[item.id][0], all[item.id][1]] : ['', '']
                  cur[k] = v
                  return { ...all, [item.id]: cur }
                })
              const icon = icons.get(item.id)
              return (
                <article className={`ccard${cls}`} key={item.id} aria-labelledby={`h-${item.id}`}>
                  <div className="ccard-head">
                    {icon && <img src={`/robots/${icon}.svg`} alt="" width={26} height={26} />}
                    <div>
                      <h2 id={`h-${item.id}`}>
                        {item.name} <span className="muted xs">({item.unit})</span>
                      </h2>
                      {tags.length > 0 && (
                        <div className="tags">
                          {tags.map((t) => (
                            <span className={`badge ${TAG_CLASS(t)}`} key={t}>
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="state">
                      {st.state === 'none' && <span className="badge b-muted">ยังไม่นับ</span>}
                      {st.state === 'bad' && <span className="badge b-danger">ตรวจอีกครั้ง</span>}
                      {st.state === 'ok' && <span className="badge b-ok">ตรงกับระบบ</span>}
                      {st.state === 'diff' && <span className="badge b-warn">ต่างจากระบบ</span>}
                    </span>
                  </div>
                  <div className="sysline">
                    ในระบบ:{' '}
                    {mode === 'school' && !sysTotal ? (
                      'ยังไม่มี (0)'
                    ) : (
                      <>
                        ทั้งหมด <strong>{num(sysTotal)}</strong> · เสีย <strong>{num(s.broken)}</strong>
                      </>
                    )}
                    {s.testing > 0 && ` · ไปทดสอบอยู่ ${num(s.testing)} (ไม่ต้องนับ)`}
                  </div>
                  <div className="crow">
                    <span className="lbl">
                      ทั้งหมด<small>รวมของเสีย</small>
                    </span>
                    <BigStepper
                      id={`c-${item.id}-0`}
                      value={c?.[0] ?? ''}
                      placeholder={sysTotal}
                      label={`นับได้ทั้งหมด ${item.name}`}
                      disabled={!canEdit}
                      onStep={step(0)}
                      onType={type(0)}
                    />
                  </div>
                  <div className="crow">
                    <span className="lbl">เสีย</span>
                    <BigStepper
                      id={`c-${item.id}-1`}
                      value={c?.[1] ?? ''}
                      placeholder={s.broken}
                      label={`นับได้เสีย ${item.name}`}
                      disabled={!canEdit}
                      onStep={step(1)}
                      onType={type(1)}
                    />
                  </div>
                  <div className="ccard-foot" aria-live="polite">
                    {st.state === 'bad' && <span className="diff n-danger">เสียมากกว่าทั้งหมด?</span>}
                    {st.state === 'ok' && <span className="diff n-ok">ไม่ต่าง</span>}
                    {st.state === 'diff' && <span className={`diff ${st.dTotal < 0 ? 'n-danger' : 'n-warn'}`}>ต่าง: {parts.join(' · ')}</span>}
                    {st.state === 'none' && canEdit && (
                      <button
                        className="btn btn-sm"
                        type="button"
                        onClick={() => setCounts((all) => ({ ...all, [item.id]: [String(sysTotal), String(s.broken)] }))}
                      >
                        <Icon name="check" />
                        ตรงกับระบบ
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
            {mode === 'school' && canEdit && addOptions.length > 0 && (
              <div className="add-card">
                <button className="btn" type="button" id="add-btn" onClick={() => setAdding(true)}>
                  <Icon name="plus" />
                  เพิ่มรายการ
                </button>
              </div>
            )}
          </div>

          {canEdit && rows.length > 0 && (
            <div className="save-bar">
              <div className="progress">
                <div className="small">
                  นับแล้ว <strong>{countedRows.length}/{rows.length}</strong> · ต่างจากระบบ <strong>{diffRows.length}</strong>
                </div>
                <div className="bar" role="progressbar" aria-label="นับแล้ว" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={countedRows.length}>
                  <i style={{ width: `${pct}%` }} />
                </div>
              </div>
              <button className="btn btn-primary btn-lg" type="button" onClick={openSave} disabled={saving}>
                {saving ? (
                  <>
                    <span className="spinner" aria-hidden="true" /> กำลังบันทึก…
                  </>
                ) : online ? (
                  'บันทึก'
                ) : (
                  'บันทึก (ส่งทีหลัง)'
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {confirming && (
        <SaveDialog
          officeName={placeName}
          counted={countedRows.length}
          totalItems={rows.length}
          diffs={diffRows.map((r) => ({ item: r.item, sysTotal: r.sysTotal, sysBroken: r.s.broken, st: r.st }))}
          offline={!online}
          onConfirm={(note) => void doSave(note)}
          onClosed={() => setConfirming(false)}
        />
      )}
      {adding && (
        <AddItemDialog
          options={addOptions}
          onClosed={() => setAdding(false)}
          onAdd={(id) => {
            setAdded([...added, id])
            if (!match(id)) setGroup('all')
            toast('เพิ่มรายการแล้ว')
            requestAnimationFrame(() => document.getElementById(`c-${id}-0`)?.focus())
          }}
        />
      )}
      {toastNode}
    </div>
  )
}
