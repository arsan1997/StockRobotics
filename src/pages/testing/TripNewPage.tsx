import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../../auth/context'
import { Icon } from '../../components/Icon'
import { RobotChips } from '../../components/RobotChips'
import { SchoolPicker } from '../../components/SchoolPicker'
import { useToast } from '../../components/Toast'
import { buildTripPlan, studentBasis, type PlanRow } from '../../lib/tripPlan'
import {
  dayText,
  loadNewTripBase,
  loadSchoolExtra,
  loadTrip,
  setSchoolVariant,
  todayIso,
  tripSave,
  type Classroom,
  type NewTripBase,
  type RobotType,
  type School,
  type SchoolTripOut,
  type TripMode,
  type TripPlanJson,
} from './data'

const num = (n: number) => n.toLocaleString('th-TH')
const VARIANT_DESC: Record<string, string> = { ใส่ถ่าน: 'ใช้ถ่านในตัวหุ่น', ชาร์จ: 'ชาร์จในตัว — มีสายชาร์จ' }

type Section =
  | { edu: string; kind: 'unknown' }
  | { edu: string; kind: 'variant'; options: RobotType[] }
  | { edu: string; kind: 'kit'; type: RobotType }

function Stepper({ id, value, label, onChange, min = 0 }: { id?: string; value: number; label: string; onChange: (v: number) => void; min?: number }) {
  return (
    <div className="stepper">
      <button type="button" aria-label={`ลด${label}`} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <input
        id={id}
        name={id}
        inputMode="numeric"
        aria-label={label}
        value={String(value)}
        onChange={(e) => onChange(Math.max(min, parseInt(e.target.value.replace(/\D/g, '').slice(0, 4), 10) || 0))}
      />
      <button type="button" aria-label={`เพิ่ม${label}`} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  )
}

export default function TripNewPage() {
  const { id: editId } = useParams()
  const { canEditOffice, profile } = useAuth()
  const [base, setBase] = useState<NewTripBase | null>(null)
  const [baseErr, setBaseErr] = useState<string | null>(null)
  const [editErr, setEditErr] = useState<string | null>(null)
  const [editReady, setEditReady] = useState(!editId)
  const [step, setStep] = useState(editId ? 2 : 1)
  const [schoolId, setSchoolId] = useState('')
  const [extra, setExtra] = useState<{
    schoolId: string
    has: Map<string, number>
    variants: Map<string, string>
    tripOut: SchoolTripOut | null
  } | null>(null)
  const [extraErr, setExtraErr] = useState<string | null>(null)
  const [offRooms, setOffRooms] = useState<string[]>([])
  const [manual, setManual] = useState<Record<string, number>>({})
  const [mode, setMode] = useState<TripMode>('largest_room')
  const [spare, setSpare] = useState<Record<string, number>>({})
  const [overrides, setOverrides] = useState<Record<string, number>>({})
  const [splits, setSplits] = useState<Record<string, number[]>>({})
  const [extras, setExtras] = useState<{ item_id: string; qty: number }[]>([])
  const [s2Tried, setS2Tried] = useState(false)
  const [s2Server, setS2Server] = useState<string | null>(null)
  const [date, setDate] = useState(todayIso())
  const [time, setTime] = useState('09:00')
  const [ret, setRet] = useState(todayIso())
  const [resp, setResp] = useState('')
  const [note, setNote] = useState('')
  const [dateTried, setDateTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [doneText, setDoneText] = useState('')
  const [varBusy, setVarBusy] = useState(false)
  const attempt = useRef<{ sig: string; ref: string } | null>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const s2ErrRef = useRef<HTMLDivElement>(null)
  const [toast, toastNode] = useToast()
  // ใช้ ref กันโหลดนัดเดิมซ้ำ (และทับค่าที่กำลังแก้) เมื่อข้อมูลบัญชีถูกรีเฟรช
  const canEditRef = useRef(canEditOffice)
  useEffect(() => {
    canEditRef.current = canEditOffice
  })

  const loadBase = useCallback(async () => {
    try {
      setBase(await loadNewTripBase())
      setBaseErr(null)
    } catch (e) {
      setBaseErr((e as Error).message || 'โหลดข้อมูลไม่สำเร็จ')
    }
  }, [])
  useEffect(() => {
    void loadBase()
  }, [loadBase])

  /* ---------- แก้นัด: โหลดนัดเดิมแล้วเติมค่า ---------- */
  useEffect(() => {
    if (!editId || !base) return
    let alive = true
    loadTrip(editId)
      .then((t) => {
        if (!alive) return
        if (!t) return setEditErr('ไม่พบนัดนี้')
        if (t.status !== 'scheduled') return setEditErr('แก้ได้เฉพาะนัดที่ยังไม่ออกเดินทาง')
        if (!canEditRef.current(t.office_id)) return setEditErr('บัญชีนี้แก้นัดของสำนักงานนี้ไม่ได้')
        const p: TripPlanJson = t.plan ?? {}
        const rooms = base.rooms.get(t.school_id) ?? []
        const picked = p.pickedRooms ?? t.classroom_ids
        setSchoolId(t.school_id)
        setOffRooms(picked.length ? rooms.filter((r) => !picked.includes(r.id)).map((r) => r.id) : [])
        setManual(p.manualKids ?? {})
        setMode(t.mode)
        setSpare(Object.fromEntries((p.robotTypes ?? []).map((r) => [r.robot_type_id, r.spare_sets])))
        setOverrides(p.overrides ?? {})
        // แปลงการแบ่งสนามที่เก็บไว้ ({รหัสรายการ: จำนวน}) กลับเป็นลำดับตามบรรทัด
        const sp: Record<string, number[]> = {}
        for (const [rowId, byItem] of Object.entries(p.fieldSplit ?? {})) {
          const rule = base.rules.find((r) => rowId.endsWith('|' + r.id))
          if (rule) sp[rowId] = rule.items.filter((i) => base.itemMap.get(i)?.active).map((i) => byItem[i] ?? 0)
        }
        setSplits(sp)
        setExtras(p.extras ?? [])
        setDate(t.scheduled_date)
        setRet(t.expected_return_date ?? t.scheduled_date)
        setTime(p.time ?? '')
        setResp(p.responsible?.id ?? '')
        setNote(t.note ?? '')
        setStep(2)
        setEditReady(true)
      })
      .catch((e) => alive && setEditErr((e as Error).message || 'โหลดนัดไม่สำเร็จ'))
    return () => {
      alive = false
    }
  }, [editId, base])

  /* ---------- ของที่โรงเรียนมี / รุ่นหุ่น ---------- */
  const loadExtra = useCallback(async (id: string) => {
    try {
      const x = await loadSchoolExtra(id)
      setExtra({ schoolId: id, ...x })
      setExtraErr(null)
    } catch (e) {
      setExtraErr((e as Error).message || 'โหลดข้อมูลโรงเรียนไม่สำเร็จ')
    }
  }, [])
  useEffect(() => {
    if (schoolId) void loadExtra(schoolId)
  }, [schoolId, loadExtra])

  /* ---------- ข้อมูลที่คำนวณ ---------- */
  const officeName = new Map((base?.offices ?? []).map((o) => [o.id, o.name]))
  // เลือกได้เฉพาะโรงเรียนในสำนักงานที่บันทึกได้ (ของออกจากสำนักงานของโรงเรียน)
  const schools = (base?.schools ?? []).filter((s) => s.office_id && canEditOffice(s.office_id))
  const editableOffices = (base?.offices ?? []).filter((o) => canEditOffice(o.id))
  const school: School | null = (base?.schools ?? []).find((s) => s.id === schoolId) ?? null
  const office = school?.office_id ?? ''
  const rooms: Classroom[] = school ? (base?.rooms.get(school.id) ?? []) : []
  const kidsOf = (r: Classroom) => manual[r.id] ?? r.student_count
  const chosen = rooms.filter((r) => !offRooms.includes(r.id))
  const students = studentBasis(chosen.map(kidsOf), mode)
  const maxRoom = chosen.find((r) => kidsOf(r) === students && students > 0) ?? null
  const ex = extra && extra.schoolId === schoolId ? extra : null
  const ready = (id: string) => base?.good.get(office)?.get(id) ?? 0

  const sections: Section[] = (school?.robot_types ?? []).map((edu) => {
    const cands = (base?.types ?? []).filter((t) => t.edu_name === edu)
    if (!cands.length) return { edu, kind: 'unknown' }
    const variants = cands.filter((t) => t.variant)
    if (variants.length) {
      const picked = variants.find((t) => t.id === ex?.variants.get(edu))
      return picked ? { edu, kind: 'kit', type: picked } : { edu, kind: 'variant', options: variants }
    }
    return { edu, kind: 'kit', type: cands[0] }
  })
  const kitSections = sections.filter((s): s is Extract<Section, { kind: 'kit' }> => s.kind === 'kit').filter((s, i, all) => all.findIndex((x) => x.type.id === s.type.id) === i)
  const spareOf = (t: RobotType) => spare[t.id] ?? t.spare_sets
  const plan = base
    ? buildTripPlan({
        sections: kitSections.map((s) => ({ key: s.type.id, rules: base.rules.filter((r) => r.robotTypeId === s.type.id), spare: spareOf(s.type) })),
        items: base.itemMap,
        students,
        schoolHas: ex?.has ?? new Map(),
        ready,
        overrides,
        splits,
        extras,
      })
    : null
  const planSection = (typeId: string) => plan?.sections.find((p) => p.key === typeId)
  const nm = (id: string) => base?.itemMap.get(id)?.name ?? 'รายการที่ไม่พบ'
  const un = (id: string) => base?.itemMap.get(id)?.unit ?? ''

  const resetCalc = () => {
    setOverrides({})
    setSplits({})
  }
  const chooseSchool = (id: string) => {
    if (id === schoolId) return
    setSchoolId(id)
    setOffRooms([])
    setManual({})
    setSpare({})
    setExtras([])
    resetCalc()
  }

  const formula = (r: PlanRow) => {
    const rule = r.rule
    const u = un(r.itemIds[0] ?? rule.items[0])
    const right =
      rule.basis === 'student'
        ? `เด็ก ${num(rule.per)} คน`
        : rule.basis === 'fixed'
          ? 'ครั้ง'
          : `${nm(rule.baseItemId ?? '')} ${num(rule.per)} ${un(rule.baseItemId ?? '')}`
    return `${num(rule.qty)} ${u} ต่อ ${right}`
  }
  const rowLabel = (r: PlanRow) => (r.isChoice ? (r.rule.label ?? '') : nm(r.itemIds[0]))

  /* ---------- ขั้นตอน ---------- */
  const step2Errors = (): string[] => {
    const errs: string[] = []
    for (const s of sections) if (s.kind === 'variant') errs.push(`เลือกรุ่น ${s.edu} ก่อน`)
    for (const s of plan?.sections ?? []) if (!s.rows) errs.push(`ชุดอุปกรณ์ของ ${kitSections.find((k) => k.type.id === s.key)?.type.name} คิดวนกัน — ให้แอดมินแก้`)
    for (const id of plan?.badSplits ?? []) {
      const row = plan?.sections.flatMap((s) => s.rows ?? []).find((r) => r.id === id)
      const sec = kitSections.find((k) => id.startsWith(k.type.id + '|'))
      if (row) errs.push(`${sec?.type.name}: แบ่ง${row.rule.label ?? ''}ให้รวมเท่ากับ ${row.bring}`)
    }
    if (!ex) errs.push('กำลังโหลดของที่โรงเรียนมี — รอสักครู่')
    return errs
  }
  // แสดงหลังกด "ถัดไป" แล้วเท่านั้น และหายเองเมื่อแก้ครบ
  const s2Err = [...(s2Server ? [s2Server] : []), ...(s2Tried ? step2Errors() : [])]

  const go = (n: number) => {
    if (n === 2 && !school) return
    if (n === 3) {
      const errs = step2Errors()
      setS2Tried(true)
      if (errs.length) {
        requestAnimationFrame(() => {
          s2ErrRef.current?.scrollIntoView({ block: 'center' })
          s2ErrRef.current?.focus()
        })
        return
      }
    }
    if (n === 2) {
      setS2Tried(false)
      setS2Server(null)
    }
    setStep(n)
    window.scrollTo({ top: 0 })
  }

  const pickVariant = async (edu: string, typeId: string) => {
    if (!school || varBusy) return
    setVarBusy(true)
    const r = await setSchoolVariant(school.id, edu, typeId)
    setVarBusy(false)
    if (!r.ok) return setS2Server(r.message)
    setS2Server(null)
    toast(`บันทึกรุ่น ${edu} ของ${school.name}แล้ว`)
    // ไม่ล้างค่าที่แก้เอง (ต้องพาไป / แบ่งสนาม / อุปกรณ์อื่น) — แค่เพิ่มชุดของรุ่นที่เลือก
    void loadExtra(school.id)
  }

  /* ---------- ขั้น 3: บันทึก ---------- */
  const people = (base?.people ?? []).filter((p) => p.role === 'admin' || p.role === 'staff')
  const respId = resp || profile?.id || ''
  const respName = people.find((p) => p.id === respId)?.display_name ?? profile?.display_name ?? ''

  // ตรวจวันที่ทุกครั้งที่แก้ (ข้อความหายเองเมื่อแก้ถูก)
  const dateErrNow = !date ? 'เลือกวันไปทดสอบ' : ret && ret < date ? 'วันที่ควรกลับต้องไม่ก่อนวันไปทดสอบ' : null
  const dateErr = dateTried ? dateErrNow : null

  const save = async () => {
    if (!school || !plan || saving) return
    setDateTried(true)
    if (!date || dateErrNow) {
      document.getElementById(!date ? 'd1' : 'd2')?.focus()
      return
    }
    const planJson: TripPlanJson = {
      robotTypes: kitSections.map((s) => ({
        robot_type_id: s.type.id,
        edu_name: s.type.edu_name,
        variant: s.type.variant,
        name: s.type.name,
        icon: s.type.icon,
        spare_sets: spareOf(s.type),
      })),
      unknownTypes: sections.filter((s) => s.kind === 'unknown').map((s) => s.edu),
      overrides,
      fieldSplit: Object.fromEntries(
        plan.sections
          .flatMap((s) => s.rows ?? [])
          .filter((r) => r.isChoice && r.parts)
          .map((r) => [r.id, Object.fromEntries(r.itemIds.map((id, k) => [id, r.parts![k]]))]),
      ),
      extras: extras.filter((x) => x.item_id && x.qty > 0),
      classroom: mode === 'largest_room' && maxRoom ? { id: maxRoom.id, name: maxRoom.name, count: kidsOf(maxRoom) } : null,
      pickedRooms: chosen.map((r) => r.id),
      manualKids: manual,
      time: time || null,
      responsible: respId ? { id: respId, name: respName } : null,
    }
    const payload = {
      id: editId ?? null,
      office_id: office,
      school_id: school.id,
      scheduled_date: date,
      expected_return_date: ret || null,
      mode,
      classroom_ids: chosen.map((r) => r.id),
      student_basis: students,
      plan: planJson,
      items: plan.items,
      note: note.trim() || null,
    }
    // เลขอ้างอิงเฉพาะนัดใหม่ — ส่งซ้ำข้อมูลเดิมใช้เลขเดิม (ระบบไม่สร้างนัดซ้ำ)
    let ref: string | null = null
    if (!editId) {
      const sig = JSON.stringify(payload)
      if (!attempt.current || attempt.current.sig !== sig) attempt.current = { sig, ref: crypto.randomUUID() }
      ref = attempt.current.ref
    }
    setSaving(true)
    setSaveErr(null)
    const r = await tripSave({ ...payload, client_ref: ref })
    setSaving(false)
    if (!r.ok) {
      setSaveErr(r.message)
      topRef.current?.scrollIntoView({ behavior: 'smooth' })
      return
    }
    attempt.current = null
    setDoneText(
      `${school.name} · ${dayText(date, true)}${time ? ' ' + time : ''}${ret ? ` · ควรกลับ ${dayText(ret)}` : ''} · ผู้รับผิดชอบ ${respName}`,
    )
    toast(editId ? 'บันทึกการแก้นัดแล้ว' : 'บันทึกนัดไปทดสอบแล้ว')
    setStep(4)
    window.scrollTo({ top: 0 })
  }

  /* ---------- วาด ---------- */
  const title = editId ? 'แก้นัดไปทดสอบ' : 'นัดไปทดสอบ'
  // สำนักงานเริ่มต้นของตัวเลือกโรงเรียน: เจ้าหน้าที่ = สำนักงานแรกที่ดูแล / แอดมิน = ทุกสำนักงาน
  const pickerOffice = editableOffices.length < (base?.offices.length ?? 0) ? (editableOffices[0]?.id ?? '') : ''
  const needVariant = !!school && !!ex && school.robot_types.some((edu) => {
    const v = (base?.types ?? []).filter((t) => t.edu_name === edu && t.variant)
    return v.length > 0 && !v.some((t) => t.id === ex.variants.get(edu))
  })

  const blocked = editErr ?? (base && !editId && editableOffices.length === 0 ? 'บัญชีนี้ยังไม่มีสำนักงานที่บันทึกได้ — นัดไปทดสอบไม่ได้' : null)

  return (
    <div className="trip-new-page" ref={topRef}>
      <title>{`${title} — StockRobotics`}</title>
      <p className="small" style={{ marginBottom: 6 }}>
        <Link to="/testing">← กลับไปรายการนัด</Link>
      </p>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="desc">เลือกโรงเรียน → เลือกห้องและดูว่าต้องพาไปเท่าไร → นัดวัน</p>
        </div>
      </div>

      {baseErr && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>โหลดข้อมูลไม่สำเร็จ</strong> — {baseErr}
          </div>
          <button className="btn btn-sm" type="button" onClick={() => void loadBase()}>
            ลองใหม่
          </button>
        </div>
      )}
      {blocked && (
        <div className="alert alert-warn" role="alert" style={{ marginBottom: 12 }}>
          <Icon name="lock" />
          <div className="grow">{blocked}</div>
          <Link className="btn btn-sm" to="/testing">
            ไปที่รายการนัด
          </Link>
        </div>
      )}

      {!blocked && step < 4 && (
        <ol className="steps">
          {['เลือกโรงเรียน', 'ห้อง + ต้องพาไปเท่าไร', 'นัดวัน'].map((s, i) => (
            <li key={s} className={i + 1 < step ? 'done' : i + 1 === step ? 'now' : undefined} aria-current={i + 1 === step ? 'step' : undefined}>
              {s}
            </li>
          ))}
        </ol>
      )}

      {/* ===== ขั้น 1 ===== */}
      {!blocked && step === 1 && (
        <section aria-label="ขั้นที่ 1 เลือกโรงเรียน">
          {!base && !baseErr && (
            <div className="card" aria-busy="true">
              <div className="card-body">
                <span className="sr-only" role="status">
                  กำลังโหลด…
                </span>
                <div className="skel" />
                <div className="skel w-70" />
                <div className="skel" />
                <div className="skel w-50" />
              </div>
            </div>
          )}
          {base && schools.length === 0 && (
            <div className="card">
              <div className="empty">
                <Icon name="school" />
                <h3>ยังไม่มีโรงเรียนในสำนักงานที่ดูแล</h3>
                <p>รายชื่อโรงเรียนมาจากระบบ edu — ดูที่หน้า "โรงเรียน / สำนักงาน"</p>
                <Link className="btn" to="/directory">
                  ไปหน้าโรงเรียน / สำนักงาน
                </Link>
              </div>
            </div>
          )}
          {base && schools.length > 0 && (
            <div className="card">
              <div className="card-head">
                <h2>เลือกโรงเรียน</h2>
                <span className="right xs muted">
                  จำนวนเด็กและชนิดหุ่นจากระบบ edu{base.lastSync ? ` · ดึงล่าสุด ${dayText(base.lastSync)}` : ''}
                </span>
              </div>
              <div className="card-body">
                <SchoolPicker
                  idPrefix="trip-school"
                  schools={schools}
                  offices={editableOffices}
                  types={base.types}
                  value={schoolId || null}
                  defaultOffice={pickerOffice}
                  onChange={(id) => (id ? chooseSchool(id) : setSchoolId(''))}
                />
              </div>
              {!school ? (
                <div className="sch-empty small">ยังไม่ได้เลือกโรงเรียน — เลือกสำนักงาน แล้วกดช่อง "โรงเรียน" เพื่อดูรายชื่อ หรือพิมพ์ค้นหา</div>
              ) : (
                <div className="sch-info" aria-live="polite">
                  <div>
                    <strong style={{ fontSize: 'var(--fs-md)' }}>{school.name}</strong>
                    <div className="cell-sub">
                      {officeName.get(school.office_id ?? '')} · {(base.rooms.get(school.id) ?? []).length} ห้อง
                      {school.academic_year ? ` · ปี ${school.academic_year}` : ''}
                      {school.term ? ` เทอม ${school.term}` : ''}
                    </div>
                    <div style={{ marginTop: 6 }}>
                      <RobotChips eduNames={school.robot_types} types={base.types} variants={ex?.variants ?? null} />
                    </div>
                  </div>
                  <div className="kids">
                    <strong>{school.student_count ? num(school.student_count) : '—'}</strong>
                    <span className={`xs ${school.student_count ? 'muted' : 'n-warn'}`}>{school.student_count ? 'คน' : 'ไม่มีข้อมูลเด็ก'}</span>
                  </div>
                  <div className="has">
                    <span className="small muted">โรงเรียนมีแล้ว:</span>{' '}
                    {!ex ? (
                      <span className="small muted">กำลังโหลด…</span>
                    ) : ex.has.size ? (
                      base.items
                        .filter((i) => ex.has.has(i.id))
                        .map((i) => (
                          <span className="chip" key={i.id}>
                            {i.name} <b>{num(ex.has.get(i.id) ?? 0)}</b>
                          </span>
                        ))
                    ) : (
                      <span className="small muted">ยังไม่มีข้อมูล</span>
                    )}
                  </div>
                  {ex?.tripOut && (
                    <div className="has">
                      <span className="badge b-warn">มีนัดไปทดสอบที่ยังไม่กลับ</span>{' '}
                      <span className="small">
                        {ex.tripOut.out_at ? `ออกไป ${dayText(ex.tripOut.out_at)}` : 'ออกไปแล้ว'}
                        {ex.tripOut.expected_return_date ? ` · ควรกลับ ${dayText(ex.tripOut.expected_return_date)}` : ''}
                      </span>
                    </div>
                  )}
                  {needVariant && <div className="has small n-warn">ยังไม่เลือกรุ่น Code &amp; Go — เลือกได้ในขั้นถัดไป</div>}
                </div>
              )}
            </div>
          )}
          <div className="action-bar sticky-mobile" style={{ marginTop: 16 }}>
            {!school && <span className="small muted">เลือกโรงเรียนก่อน</span>}
            <button className="btn btn-primary btn-lg" type="button" disabled={!school} onClick={() => go(2)}>
              ถัดไป: เลือกห้อง + ดูของที่ต้องพา
            </button>
          </div>
        </section>
      )}

      {/* ===== ขั้น 2 ===== */}
      {!blocked && step === 2 && school && base && plan && editReady && (
        <section aria-label="ขั้นที่ 2 ห้องและของที่ต้องพาไป">
          {chosen.some((r) => r.student_count === 0) && (
            <div className="alert alert-warn" style={{ marginBottom: 12 }}>
              <Icon name="alert" />
              <div>
                <strong>ยังไม่มีจำนวนเด็กจากระบบ edu</strong> สำหรับบางห้อง — กรอกจำนวนเด็กเองในช่องของห้องนั้น (ระบบจะจำไว้ว่ากรอกเอง)
              </div>
            </div>
          )}
          {extraErr && (
            <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
              <Icon name="alert" />
              <div className="grow">{extraErr}</div>
              <button className="btn btn-sm" type="button" onClick={() => void loadExtra(school.id)}>
                ลองใหม่
              </button>
            </div>
          )}

          <div className="grid s2-grid">
            {/* ห้องเรียน */}
            <div className="card">
              <div className="card-head">
                <h2>ห้องที่ไปทดสอบ</h2>
                <span className="right xs muted">ติ๊กออกได้ถ้าบางห้องไม่ไป</span>
              </div>
              <div className="total-box">
                <div>
                  <div className="xs muted">โรงเรียน</div>
                  <strong>{school.name}</strong>
                  <div className="xs muted">ของออกจาก{officeName.get(office)}</div>
                </div>
                <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                  <div className="xs muted">เด็กทั้งโรงเรียน</div>
                  <span className="big">{num(rooms.reduce((a, r) => a + kidsOf(r), 0))}</span>{' '}
                  <span className="small muted">คน · {rooms.length} ห้อง</span>
                </div>
              </div>
              <div className="rooms">
                {rooms.length === 0 && <div className="card-body small muted">ยังไม่มีข้อมูลห้องเรียนจาก edu — คำนวณเฉพาะชุดสำรอง</div>}
                {rooms.map((r) => {
                  const k = kidsOf(r)
                  const isMax = mode === 'largest_room' && maxRoom?.id === r.id
                  return (
                    <label className={`room${isMax ? ' is-max' : ''}`} key={r.id}>
                      <input
                        type="checkbox"
                        name={`room-${r.id}`}
                        checked={!offRooms.includes(r.id)}
                        onChange={(e) => {
                          setOffRooms((o) => (e.target.checked ? o.filter((x) => x !== r.id) : [...o, r.id]))
                          resetCalc()
                        }}
                      />
                      <span>
                        ห้อง <strong>{r.name}</strong>
                      </span>
                      {r.student_count === 0 ? (
                        <span className="n">
                          <input
                            className="input input-num"
                            name={`kids-${r.id}`}
                            inputMode="numeric"
                            placeholder="กรอก"
                            aria-label={`จำนวนเด็กห้อง ${r.name}`}
                            value={manual[r.id] ? String(manual[r.id]) : ''}
                            onChange={(e) => {
                              const v = parseInt(e.target.value.replace(/\D/g, '').slice(0, 4), 10) || 0
                              setManual((m) => ({ ...m, [r.id]: v }))
                              resetCalc()
                            }}
                          />{' '}
                          คน
                        </span>
                      ) : (
                        <span className="n">{num(k)} คน</span>
                      )}
                    </label>
                  )
                })}
              </div>
              <div style={{ padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
                <div className="label small" style={{ fontWeight: 500, marginBottom: 6 }} id="mode-lbl">
                  วิธีทดสอบ
                </div>
                <div className="choice" role="radiogroup" aria-labelledby="mode-lbl">
                  <label>
                    <input
                      type="radio"
                      name="mode"
                      value="largest_room"
                      checked={mode === 'largest_room'}
                      onChange={() => {
                        setMode('largest_room')
                        resetCalc()
                      }}
                    />
                    <span>
                      <span className="t">ทดสอบทีละห้อง (ใช้ห้องที่เด็กมากที่สุด)</span>
                      <span className="d">ใช้ของชุดเดียววนไปทีละห้อง — พาไปเท่าห้องใหญ่สุด</span>
                    </span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="mode"
                      value="all_rooms"
                      checked={mode === 'all_rooms'}
                      onChange={() => {
                        setMode('all_rooms')
                        resetCalc()
                      }}
                    />
                    <span>
                      <span className="t">ทุกห้องพร้อมกัน (รวมทุกห้อง)</span>
                      <span className="d">ต้องใช้ของตามจำนวนเด็กรวมของห้องที่เลือก</span>
                    </span>
                  </label>
                </div>
              </div>
              <div className="base-box" role="status">
                <span className="small">คำนวณจากเด็ก</span>
                <span className="big">{num(students)}</span>
                <span className="small">คน</span>
                <span className="xs muted">
                  {mode === 'all_rooms'
                    ? `รวม ${chosen.length} ห้องที่เลือก`
                    : maxRoom
                      ? `ห้อง ${maxRoom.name} (ห้องที่เด็กมากที่สุด)`
                      : 'ห้องที่เด็กมากที่สุดในห้องที่เลือก'}
                </span>
              </div>
            </div>

            {/* คำนวณ */}
            <div className="stack">
              {s2Err.length > 0 && (
                <div className="alert alert-danger" role="alert" tabIndex={-1} ref={s2ErrRef}>
                  <Icon name="alert" />
                  <div className="grow">
                    <strong>ยังไปต่อไม่ได้</strong> — {s2Err.join(' · ')}
                  </div>
                </div>
              )}
              {plan.short.length > 0 && (
                <div className="alert alert-danger">
                  <Icon name="alert" />
                  <div className="grow">
                    <strong>ของพร้อมใช้ใน{officeName.get(office)}ไม่พอ:</strong>{' '}
                    {plan.short.map(([id, n]) => `${nm(id)} ขาด ${num(n)} ${un(id)}`).join(', ')} — โอนของมาจากสำนักงานอื่นก่อน หรือลดจำนวนที่พาไป
                  </div>
                  <Link className="btn btn-sm" to="/move">
                    โอนของมาเพิ่ม
                  </Link>
                </div>
              )}

              {sections.map((s) => {
                if (s.kind === 'unknown') {
                  return (
                    <div className="card" key={s.edu}>
                      <div className="kit-head">
                        <span className="badge b-muted">?</span>
                        <h2>{s.edu}</h2>
                      </div>
                      <div className="card-body small">
                        ยังไม่มีชุดอุปกรณ์ของ "{s.edu}" ในเว็บคลัง — เพิ่มของเองใน "เพิ่มอุปกรณ์อื่น" ด้านล่าง หรือให้แอดมินเพิ่มชนิดหุ่นในหน้าจัดการอุปกรณ์
                      </div>
                    </div>
                  )
                }
                if (s.kind === 'variant') {
                  const icon = s.options.find((t) => t.icon)?.icon
                  const can = canEditOffice(office)
                  return (
                    <div className="card" key={s.edu}>
                      <div className="kit-head">
                        {icon && <img src={`/robots/${icon}.svg`} alt="" width={40} height={40} />}
                        <h2>{s.edu}</h2>
                        <span className="badge b-warn">ยังไม่เลือกรุ่น</span>
                      </div>
                      <div className="var-pick">
                        <p className="small" style={{ marginBottom: 8 }}>
                          edu ส่งมาแค่ "{s.edu}" — เลือกรุ่นของโรงเรียนนี้ก่อน เว็บถึงจะรู้ว่าต้องพาอะไรไป{' '}
                          <span className="muted">(บันทึกให้โรงเรียนเลย เหมือนเลือกในหน้าโรงเรียน)</span>
                        </p>
                        {can ? (
                          <div className="choice choice-2" role="radiogroup" aria-label={`รุ่น ${s.edu} ของ${school.name}`}>
                            {s.options.map((t) => (
                              <label key={t.id}>
                                <input
                                  type="radio"
                                  name={`var-${s.edu}`}
                                  value={t.id}
                                  disabled={varBusy}
                                  checked={false}
                                  onChange={() => void pickVariant(s.edu, t.id)}
                                />
                                <span>
                                  <span className="t">รุ่น{t.variant}</span>
                                  {t.variant && VARIANT_DESC[t.variant] && <span className="d">{VARIANT_DESC[t.variant]}</span>}
                                </span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p className="small n-warn">บัญชีนี้เลือกรุ่นให้โรงเรียนนี้ไม่ได้ — ให้แอดมินหรือเจ้าหน้าที่ของสำนักงานเลือกในหน้าโรงเรียน / สำนักงาน</p>
                        )}
                      </div>
                    </div>
                  )
                }
                const ps = planSection(s.type.id)
                if (!ps || kitSections.findIndex((k) => k.type.id === s.type.id) !== kitSections.indexOf(s)) return null
                const sp = spareOf(s.type)
                return (
                  <div className="card" key={s.edu}>
                    <div className="kit-head">
                      {s.type.icon && <img src={`/robots/${s.type.icon}.svg`} alt="" width={40} height={40} />}
                      <h2>{s.type.name}</h2>
                      <div className="spare">
                        <span>ชุดสำรอง</span>
                        <Stepper
                          id={`spare-${s.type.id}`}
                          value={sp}
                          label={`ชุดสำรอง ${s.type.name}`}
                          onChange={(v) => {
                            setSpare((x) => ({ ...x, [s.type.id]: Math.min(50, v) }))
                            resetCalc()
                          }}
                        />
                        <span className="xs muted">ชุด</span>
                      </div>
                    </div>
                    {!ps.rows ? (
                      <div className="card-body small n-danger">ชุดอุปกรณ์นี้มีบรรทัดที่คิดวนกัน — ให้แอดมินแก้ในหน้าจัดการอุปกรณ์</div>
                    ) : ps.rows.length === 0 ? (
                      <div className="card-body small muted">ชุดนี้ยังไม่มีของที่ใช้ตอนไปทดสอบ</div>
                    ) : (
                      <div className="table-wrap">
                        <table className="t stack-sm">
                          <caption className="sr-only">ของที่ต้องพาไปของ {s.type.name}</caption>
                          <thead>
                            <tr>
                              <th scope="col">รายการ</th>
                              <th scope="col" className="num">
                                ต้องใช้
                              </th>
                              <th scope="col" className="num">
                                โรงเรียนมีแล้ว
                              </th>
                              <th scope="col" className="num">
                                ต้องพาไป
                              </th>
                              <th scope="col" className="num">
                                พร้อมใช้ในสำนักงาน
                              </th>
                            </tr>
                          </thead>
                          {ps.rows.map((r) => {
                            const rd = r.itemIds.reduce((a, id) => a + ready(id), 0)
                            const short = r.itemIds.some((id) => (plan.used.get(id) ?? 0) > ready(id))
                            const label = rowLabel(r)
                            const sum = r.parts?.reduce((a, b) => a + b, 0) ?? 0
                            return (
                              <tbody key={r.id}>
                                <tr className={short ? 'row-danger' : undefined}>
                                  <th scope="row">
                                    {label}
                                    {r.isChoice && <span className="badge b-outline"> เลือกได้ {r.itemIds.length} แบบ</span>}
                                    <span className="formula">{formula(r)}</span>
                                  </th>
                                  <td className="num" data-label="ต้องใช้">
                                    <strong>{num(r.need)}</strong>
                                    <span className="formula">{r.rule.basis === 'fixed' ? 'คงที่ต่อครั้ง' : `${num(students)} + สำรอง ${sp}`}</span>
                                  </td>
                                  <td className="num" data-label="โรงเรียนมีแล้ว">
                                    {r.has ? `−${num(r.has)}` : <span className="n-zero">0</span>}
                                  </td>
                                  <td className="num" data-label="ต้องพาไป">
                                    <input
                                      className="input input-num bring"
                                      type="number"
                                      name={`bring-${r.id}`}
                                      min={0}
                                      inputMode="numeric"
                                      value={r.bring}
                                      aria-label={`ต้องพาไป ${label} (${s.type.name})`}
                                      onChange={(e) => {
                                        const v = Math.max(0, parseInt(e.target.value, 10) || 0)
                                        setOverrides((o) => ({ ...o, [r.id]: v }))
                                        setSplits((x) => {
                                          const n = { ...x }
                                          delete n[r.id]
                                          return n
                                        })
                                      }}
                                    />
                                    {overrides[r.id] != null && overrides[r.id] !== r.auto && (
                                      <span className="formula">คำนวณได้ {num(r.auto)} (แก้เอง)</span>
                                    )}
                                  </td>
                                  <td className="num" data-label="พร้อมใช้ในสำนักงาน">
                                    <span className={short ? 'n-danger' : undefined}>{num(rd)}</span>
                                    {short ? <span className="formula n-danger">ไม่พอ</span> : <span className="formula n-ok">พอ</span>}
                                  </td>
                                </tr>
                                {r.isChoice && r.parts && (
                                  <tr className="split-row">
                                    <td colSpan={5} className="no-label">
                                      <div className="split" role="group" aria-label={`แบ่ง${label}ตามแบบ`}>
                                        {r.itemIds.map((id, k) => (
                                          <label key={id}>
                                            {nm(id)}{' '}
                                            <input
                                              className="input input-num"
                                              type="number"
                                              name={`split-${r.id}-${id}`}
                                              min={0}
                                              inputMode="numeric"
                                              value={r.parts![k]}
                                              aria-label={nm(id)}
                                              onChange={(e) => {
                                                const next = [...r.parts!]
                                                next[k] = Math.max(0, parseInt(e.target.value, 10) || 0)
                                                setSplits((x) => ({ ...x, [r.id]: next }))
                                              }}
                                            />{' '}
                                            <span className={`xs ${(plan.used.get(id) ?? 0) > ready(id) ? 'n-danger' : 'muted'}`}>พร้อมใช้ {num(ready(id))}</span>
                                          </label>
                                        ))}
                                        <span className={`sum ${sum === r.bring ? 'n-ok' : 'n-danger'}`} aria-live="polite">
                                          รวม {num(sum)}/{num(r.bring)}
                                          {sum === r.bring ? '' : ' — ต้องรวมให้เท่ากับต้องพาไป'}
                                        </span>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            )
                          })}
                        </table>
                      </div>
                    )}
                    <div className="card-foot xs muted">
                      ชุดสำรอง 1 ชุด = หุ่น 1 ตัว + ของที่คิดต่อหุ่น · ไม่รวมบรรทัด "ให้โรงเรียนเท่านั้น" · ช่อง "ต้องพาไป" แก้เองได้ · แก้ชุดได้ที่หน้า "จัดการอุปกรณ์"
                    </div>
                  </div>
                )
              })}

              <div className="card">
                <div className="card-head">
                  <h2>เพิ่มอุปกรณ์อื่น</h2>
                  <span className="right xs muted">ไม่คำนวณให้ — ใส่เอง</span>
                </div>
                {extras.length ? (
                  extras.map((x, k) => (
                    <div className="extra-row" key={k}>
                      <select
                        className="input"
                        name={`extra-item-${k}`}
                        aria-label={`อุปกรณ์อื่น แถว ${k + 1}`}
                        value={x.item_id}
                        onChange={(e) => setExtras((all) => all.map((y, i) => (i === k ? { ...y, item_id: e.target.value } : y)))}
                      >
                        <option value="">— เลือกอุปกรณ์ —</option>
                        {base.items.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                          </option>
                        ))}
                      </select>
                      <input
                        className="input input-num"
                        type="number"
                        name={`extra-qty-${k}`}
                        min={1}
                        inputMode="numeric"
                        value={x.qty}
                        aria-label={`จำนวน แถว ${k + 1}`}
                        onChange={(e) => setExtras((all) => all.map((y, i) => (i === k ? { ...y, qty: Math.max(0, parseInt(e.target.value, 10) || 0) } : y)))}
                      />
                      <span className="ready">
                        {x.item_id && (
                          <span className={(plan.used.get(x.item_id) ?? 0) > ready(x.item_id) ? 'n-danger' : undefined}>
                            พร้อมใช้ {num(ready(x.item_id))} {un(x.item_id)}
                          </span>
                        )}
                      </span>
                      <button
                        className="btn btn-ghost icon-btn"
                        type="button"
                        aria-label={`ลบแถว ${k + 1}`}
                        style={{ color: 'var(--danger-fg)' }}
                        onClick={() => {
                          setExtras((all) => all.filter((_, i) => i !== k))
                          document.getElementById('add-extra')?.focus()
                        }}
                      >
                        <Icon name="x" />
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="card-body small muted">ยังไม่มี</div>
                )}
                <div className="card-foot">
                  <button
                    className="btn btn-sm"
                    type="button"
                    id="add-extra"
                    onClick={() => {
                      const bat = base.items.find((i) => i.name === 'ถ่านชาร์จ')
                      setExtras((all) => [...all, { item_id: bat && !all.some((y) => y.item_id === bat.id) ? bat.id : '', qty: 10 }])
                      requestAnimationFrame(() => (document.querySelector(`[name="extra-item-${extras.length}"]`) as HTMLElement | null)?.focus())
                    }}
                  >
                    <Icon name="plus" />
                    เพิ่มอุปกรณ์อื่น
                  </button>
                  <span className="xs muted">เช่น ถ่านชาร์จสำรอง (ตอนไปทดสอบไม่คิดให้อัตโนมัติ)</span>
                </div>
              </div>
            </div>
          </div>
          <div className="action-bar sticky-mobile" style={{ marginTop: 16 }}>
            {!editId && (
              <button className="btn btn-lg" type="button" onClick={() => go(1)}>
                ย้อนกลับ
              </button>
            )}
            <button className="btn btn-primary btn-lg" type="button" onClick={() => go(3)}>
              ถัดไป: นัดวัน
            </button>
          </div>
        </section>
      )}
      {!blocked && step === 2 && (!plan || !editReady) && (
        <div className="card" aria-busy="true">
          <div className="card-body">
            <span className="sr-only" role="status">
              กำลังโหลด…
            </span>
            <div className="skel" />
            <div className="skel w-70" />
          </div>
        </div>
      )}

      {/* ===== ขั้น 3 ===== */}
      {!blocked && step === 3 && school && plan && (
        <section aria-label="ขั้นที่ 3 นัดวัน">
          {saveErr && (
            <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
              <Icon name="alert" />
              <div className="grow">
                <strong>บันทึกไม่สำเร็จ</strong> — {saveErr} · ข้อมูลที่กรอกไว้ยังอยู่ ลองกดบันทึกอีกครั้ง
              </div>
            </div>
          )}
          <div className="grid grid-main-side">
            <div className="card card-body stack">
              <div className="form-row">
                <div className={`field${dateErr && !date ? ' has-error' : ''}`}>
                  <label htmlFor="d1">
                    วันไปทดสอบ <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="d1"
                    type="date"
                    value={date}
                    aria-invalid={(!!dateErr && !date) || undefined}
                    aria-describedby="d1-err"
                    onChange={(e) => {
                      setDate(e.target.value)
                      if (!ret || ret < e.target.value) setRet(e.target.value)
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="t1">เวลา</label>
                  <input className="input" id="t1" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                </div>
                <div className={`field${dateErr && date ? ' has-error' : ''}`}>
                  <label htmlFor="d2">
                    วันที่ควรกลับ <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="d2"
                    type="date"
                    min={date}
                    value={ret}
                    aria-invalid={(!!dateErr && !!date) || undefined}
                    aria-describedby="d2-hint d2-err"
                    onChange={(e) => setRet(e.target.value)}
                  />
                  <span className="hint" id="d2-hint">
                    ใช้เตือนถ้าหุ่นยังไม่กลับ
                  </span>
                  <span className="err" id="d2-err">
                    {date ? dateErr : null}
                  </span>
                </div>
              </div>
              <p className="xs n-danger" role="alert" id="d1-err" hidden={!(dateErr && !date)}>
                {dateErr && !date ? dateErr : ''}
              </p>
              <div className="field">
                <label htmlFor="who">
                  ผู้รับผิดชอบ <span className="req">*</span>
                </label>
                <select className="input" id="who" value={respId} onChange={(e) => setResp(e.target.value)}>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                      {p.id === profile?.id ? ' (ฉัน)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="note">หมายเหตุ</label>
                <textarea className="input" id="note" maxLength={500} placeholder="เช่น ติดต่อครูสมใจ ห้องคอมชั้น 2" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <aside className="card" aria-label="สรุปนัด">
              <div className="card-head">
                <h2>สรุปนัด</h2>
              </div>
              <div className="card-body">
                <p>
                  <strong>{school.name}</strong>
                </p>
                <p className="small muted" style={{ marginBottom: 8 }}>
                  {mode === 'all_rooms' ? `รวม ${chosen.length} ห้อง` : 'ทีละห้อง'} · คำนวณจากเด็ก {num(students)} คน · ออกจาก{officeName.get(office)}
                </p>
                <ul className="list" style={{ margin: '0 -16px' }}>
                  {kitSections.map((s) => {
                    const ps = planSection(s.type.id)
                    const lines = (ps?.rows ?? []).flatMap((r) => (r.isChoice && r.parts ? r.itemIds.map((id, k) => [id, r.parts![k]] as const) : [[r.itemIds[0], r.bring] as const])).filter(([, n]) => n > 0)
                    return [
                      <li className="small" style={{ background: '#F8F9FB', padding: '6px 16px' }} key={`h-${s.type.id}`}>
                        <strong>{s.type.name}</strong>
                        <span className="muted" style={{ marginLeft: 'auto' }}>
                          สำรอง {spareOf(s.type)} ชุด
                        </span>
                      </li>,
                      ...lines.map(([id, n], k) => (
                        <li key={`${s.type.id}-${id}-${k}`}>
                          <span className="grow">{nm(id)}</span>
                          <strong className="tnum">
                            {num(n)} {un(id)}
                          </strong>
                        </li>
                      )),
                    ]
                  })}
                  {extras.some((x) => x.item_id && x.qty > 0) && (
                    <>
                      <li className="small" style={{ background: '#F8F9FB', padding: '6px 16px' }}>
                        <strong>อุปกรณ์อื่น (เพิ่มเอง)</strong>
                      </li>
                      {extras
                        .filter((x) => x.item_id && x.qty > 0)
                        .map((x, k) => (
                          <li key={`x-${k}`}>
                            <span className="grow">{nm(x.item_id)}</span>
                            <strong className="tnum">
                              {num(x.qty)} {un(x.item_id)}
                            </strong>
                          </li>
                        ))}
                    </>
                  )}
                </ul>
                <p className="xs muted" style={{ marginTop: 10 }}>
                  สถานะหลังบันทึก: <span className="badge b-info">นัดแล้ว</span> — ยังไม่ตัดของจากสต็อก จนกว่าวันออกเดินทางจะติ๊กของ "พาไปจริง" แล้วกด
                  "ออกไปทดสอบแล้ว"
                </p>
              </div>
            </aside>
          </div>
          <div className="action-bar sticky-mobile" style={{ marginTop: 16 }}>
            <button className="btn btn-lg" type="button" onClick={() => go(2)} disabled={saving}>
              ย้อนกลับ
            </button>
            <button className="btn btn-primary btn-lg" type="button" onClick={() => void save()} disabled={saving}>
              {saving ? (
                <>
                  <span className="spinner" aria-hidden="true" /> กำลังบันทึก…
                </>
              ) : editId ? (
                'บันทึกการแก้นัด'
              ) : (
                'บันทึกนัด'
              )}
            </button>
          </div>
        </section>
      )}

      {/* ===== สำเร็จ ===== */}
      {step === 4 && (
        <section aria-label="บันทึกนัดแล้ว">
          <div className="card">
            <div className="empty" role="status">
              <Icon name="check" className="ok-icon" />
              <h3>{editId ? 'บันทึกการแก้นัดแล้ว' : 'บันทึกนัดแล้ว'}</h3>
              <p>{doneText}</p>
              <p className="small" style={{ marginTop: 6 }}>
                วันออกเดินทาง: เปิดหน้า "ไปทดสอบ" → กด <strong>เช็กของ / ออกเดินทาง</strong> เพื่อติ๊กของที่พาไปจริง
              </p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                <Link className="btn btn-primary" to="/testing">
                  ไปที่รายการนัด
                </Link>
                {!editId && (
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      setSchoolId('')
                      setStep(1)
                      setNote('')
                      setExtras([])
                      resetCalc()
                    }}
                  >
                    นัดโรงเรียนอื่น
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {toastNode}
    </div>
  )
}
