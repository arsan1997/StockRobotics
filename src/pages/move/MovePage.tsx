import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/context'
import { ConfirmDialog, type ConfirmSpec } from '../../components/ConfirmDialog'
import { Icon, type IconName } from '../../components/Icon'
import { RobotFilterChips, robotMatcher, useRobotFilter } from '../../components/RobotFilterChips'
import { useToast } from '../../components/Toast'
import { loadRobotCatalog } from '../../lib/robotCatalog'
import { buildRobotGroups, robotItemIcons } from '../../lib/robotGroups'
import {
  loadGood,
  loadMoveData,
  loadSchoolInfo,
  moveGiveSchool,
  moveReplaceBroken,
  moveTransfer,
  refFor,
  type Line,
  type MoveData,
  type SaveResult,
} from './data'
import { KitHelper } from './KitHelper'
import { findSchool, num, OfficeSelect, PickList, SchoolInput, Stepper } from './parts'

type Tab = 'move' | 'give' | 'swap'
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'move', label: 'โอนระหว่างสำนักงาน', icon: 'swap' },
  { id: 'give', label: 'ให้ของโรงเรียน', icon: 'gift' },
  { id: 'swap', label: 'เปลี่ยนหุ่นเสีย', icon: 'wrench' },
]

const linesOf = (q: Record<string, number>, order: string[]): Line[] =>
  order.filter((id) => (q[id] ?? 0) > 0).map((id) => ({ item_id: id, qty: q[id] }))

function Route({ from, to }: { from: string; to: ReactNode }) {
  return (
    <div className="route">
      {from} <Icon name="arrow" /> {to}
    </div>
  )
}

export default function MovePage() {
  const { profile, role, canEditOffice } = useAuth()
  const [data, setData] = useState<MoveData | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('move')
  const [done, setDone] = useState<string | null>(null)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null)
  const [toast, toastNode] = useToast()
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ move: null, give: null, swap: null })
  const refs = useRef<Record<Tab, { sig: string; ref: string } | null>>({ move: null, give: null, swap: null })
  const topRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef<HTMLDivElement>(null)

  // โอนระหว่างสำนักงาน
  const [mFrom, setMFrom] = useState('')
  const [mTo, setMTo] = useState('')
  const [mQty, setMQty] = useState<Record<string, number>>({})
  const [mNote, setMNote] = useState('')
  // ให้ของโรงเรียน
  const [gFrom, setGFrom] = useState('')
  const [gSchoolText, setGSchoolText] = useState('')
  const [gQty, setGQty] = useState<Record<string, number>>({})
  const [gNote, setGNote] = useState('')
  // เปลี่ยนหุ่นเสีย
  const [sFrom, setSFrom] = useState('')
  const [sSchoolText, setSSchoolText] = useState('')
  const [sItem, setSItem] = useState('')
  const [sQty, setSQty] = useState(1)
  const [sAction, setSAction] = useState<'repair' | 'discard'>('repair')
  const [sNote, setSNote] = useState('')
  // แจ้ง "ไม่พบโรงเรียน" หลังออกจากช่องเท่านั้น (ไม่ขึ้นระหว่างพิมพ์)
  const [gTouched, setGTouched] = useState(false)
  const [sTouched, setSTouched] = useState(false)
  // ข้อมูลของโรงเรียนที่เลือก
  const [schoolInfo, setSchoolInfo] = useState<{ id: string; stock: Map<string, number>; variants: Map<string, string> } | null>(null)

  // ชิปกรองตามชนิดหุ่น (จำแยกแท็บโอนของ / ให้โรงเรียน) — ข้อมูลชุดเป็นของเสริม โหลดไม่ได้ก็ไม่แสดงชิป
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof loadRobotCatalog>> | null>(null)
  const [mGroup, setMGroup] = useRobotFilter('move-move')
  const [gGroup, setGGroup] = useRobotFilter('move-give')
  useEffect(() => {
    let alive = true
    loadRobotCatalog()
      .then((c) => alive && setCatalog(c))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const load = useCallback(async () => {
    try {
      setData(await loadMoveData())
      setLoadErr(null)
    } catch (e) {
      setLoadErr((e as Error).message || 'โหลดข้อมูลไม่สำเร็จ')
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    if (done) doneRef.current?.focus()
  }, [done])

  const offices = data?.offices ?? []
  const items = data?.items ?? []
  const groups = catalog ? buildRobotGroups(catalog.types, catalog.rules) : null
  const itemIcons = catalog ? robotItemIcons(catalog.types, catalog.rules, items) : undefined
  const itemIds = items.map((i) => i.id)
  const mMatch = groups ? robotMatcher(groups, itemIds, mGroup) : undefined
  const gMatch = groups ? robotMatcher(groups, itemIds, gGroup) : undefined
  const itemOrder = items.map((i) => i.id)
  const officeName = new Map(offices.map((o) => [o.id, o.name]))
  const editable = offices.filter((o) => canEditOffice(o.id))
  const readOnly = !!data && editable.length === 0
  const firstEditable = editable[0]?.id ?? ''
  // สำนักงานต้นทาง: ค่าเริ่มต้น = แห่งแรกที่บันทึกได้
  const from = (v: string) => (editable.some((o) => o.id === v) ? v : firstEditable)
  const mF = from(mFrom)
  const gF = from(gFrom)
  const sF = from(sFrom)
  const good = (office: string) => (id: string) => data?.good.get(office)?.get(id) ?? 0
  const schools = data?.schools ?? []

  const gSchool = findSchool(gSchoolText, schools, officeName)
  const sSchool = findSchool(sSchoolText, schools, officeName)
  const activeSchool = tab === 'give' ? gSchool : tab === 'swap' ? sSchool : null

  // โหลดของที่โรงเรียนมี / รุ่นหุ่นที่เลือก เมื่อเลือกโรงเรียน
  const activeSchoolId = activeSchool?.id
  useEffect(() => {
    if (!activeSchoolId) return
    let alive = true
    loadSchoolInfo(activeSchoolId)
      .then((info) => alive && setSchoolInfo({ id: activeSchoolId, ...info }))
      .catch(() => alive && setSchoolInfo({ id: activeSchoolId, stock: new Map(), variants: new Map() }))
    return () => {
      alive = false
    }
  }, [activeSchoolId])
  const info = schoolInfo && schoolInfo.id === activeSchoolId ? schoolInfo : null

  /* ---------- แท็บ ---------- */
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = TABS.length - 1
    const to =
      e.key === 'ArrowRight' ? (i + 1) % TABS.length
      : e.key === 'ArrowLeft' ? (i + last) % TABS.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1
    if (to < 0) return
    e.preventDefault()
    setTab(TABS[to].id)
    tabRefs.current[TABS[to].id]?.focus()
  }

  /* ---------- บันทึก (ใช้ร่วม) ---------- */
  const save = async (kind: Tab, sig: string, run: (ref: string) => Promise<SaveResult>, okText: string, reset: () => void) => {
    refs.current[kind] = refFor(refs.current[kind], sig)
    setSaving(true)
    setSaveErr(null)
    setDone(null)
    const r = await run(refs.current[kind]!.ref)
    setSaving(false)
    if (!r.ok) {
      setSaveErr(r.message)
      topRef.current?.scrollIntoView({ behavior: 'smooth' })
      return
    }
    refs.current[kind] = null
    reset()
    setDone(okText)
    toast('บันทึกแล้ว')
    topRef.current?.scrollIntoView({ behavior: 'smooth' })
    try {
      const g = await loadGood()
      setData((d) => (d ? { ...d, good: g } : d))
    } catch {
      /* โหลดตัวเลขใหม่ไม่ได้ — กดเข้าหน้าใหม่ภายหลัง */
    }
    if (activeSchoolId) {
      loadSchoolInfo(activeSchoolId)
        .then((x) => setSchoolInfo({ id: activeSchoolId, ...x }))
        .catch(() => {})
    }
  }

  const who = profile?.display_name ?? ''
  const sumList = (q: Record<string, number>) => {
    const picked = items.filter((i) => (q[i.id] ?? 0) > 0)
    return (
      <ul className="sum-list">
        {picked.length ? (
          picked.map((i) => (
            <li key={i.id}>
              <span>{i.name}</span>
              <strong className="tnum">
                {num(q[i.id])} {i.unit}
              </strong>
            </li>
          ))
        ) : (
          <li className="muted">ยังไม่ได้เลือกของ</li>
        )}
      </ul>
    )
  }
  const stats = (q: Record<string, number>, office: string) => {
    const picked = items.filter((i) => (q[i.id] ?? 0) > 0)
    return {
      count: picked.length,
      qty: picked.reduce((a, i) => a + q[i.id], 0),
      over: picked.some((i) => q[i.id] > good(office)(i.id)),
    }
  }

  /* ---------- โอนระหว่างสำนักงาน ---------- */
  const mStats = stats(mQty, mF)
  const mSame = !!mTo && mTo === mF
  const mBad = readOnly || !mF || !mTo || mSame || mStats.over || mStats.count === 0
  const askMove = () => {
    const f = officeName.get(mF) ?? ''
    const t = officeName.get(mTo) ?? ''
    const lines = linesOf(mQty, itemOrder)
    const note = mNote.trim() || null
    setConfirm({
      title: 'ยืนยันการโอนของ',
      ok: 'ยืนยัน บันทึก',
      cancel: 'กลับไปแก้',
      okClass: 'btn-primary',
      body: (
        <>
          <div style={{ marginBottom: 10 }}>
            <Route from={f} to={t} />
          </div>
          {sumList(mQty)}
          <p className="small muted" style={{ marginTop: 10 }}>
            บันทึกในชื่อ <strong>{who}</strong> · ของจะถูกหักจาก{f}และเพิ่มที่{t}ทันที
          </p>
        </>
      ),
      onConfirm: () =>
        void save(
          'move',
          JSON.stringify([mF, mTo, lines, note]),
          (ref) => moveTransfer({ from: mF, to: mTo, lines, note, ref }),
          `โอนของจาก${f}ไป${t} เรียบร้อย (${num(mStats.qty)} ชิ้น)`,
          () => {
            setMQty({})
            setMNote('')
          },
        ),
    })
  }

  /* ---------- ให้ของโรงเรียน ---------- */
  const gStats = stats(gQty, gF)
  const gSchoolErr = gTouched && !!gSchoolText.trim() && !gSchool
  const gBad = readOnly || !gF || !gSchool || gStats.over || gStats.count === 0
  const hasText = (stock: Map<string, number> | undefined) => {
    if (!stock || stock.size === 0) return 'ยังไม่มีของที่บันทึกไว้'
    return items
      .filter((i) => stock.has(i.id))
      .map((i) => `${i.name} ${num(stock.get(i.id) ?? 0)}`)
      .join(' · ')
  }
  const askGive = () => {
    if (!gSchool) return
    const lines = linesOf(gQty, itemOrder)
    const note = gNote.trim() || null
    const school = gSchool
    setConfirm({
      title: 'ยืนยันให้ของโรงเรียน',
      ok: 'ยืนยัน บันทึก',
      cancel: 'กลับไปแก้',
      okClass: 'btn-primary',
      body: (
        <>
          <p style={{ marginBottom: 8 }}>
            ให้ <strong>{school.name}</strong> เป็นของโรงเรียนถาวร (ของออกจาก{officeName.get(gF)})
          </p>
          {sumList(gQty)}
          <p className="small muted" style={{ marginTop: 10 }}>
            ย้อนกลับไม่ได้จากหน้านี้ ถ้าบันทึกผิดต้องให้แอดมินแก้
          </p>
        </>
      ),
      onConfirm: () =>
        void save(
          'give',
          JSON.stringify([gF, school.id, lines, note]),
          (ref) => moveGiveSchool({ from: gF, school: school.id, lines, note, ref }),
          `บันทึกให้ของ${school.name} เรียบร้อย`,
          () => {
            setGQty({})
            setGNote('')
            setGSchoolText('')
          },
        ),
    })
  }

  /* ---------- เปลี่ยนหุ่นเสีย ---------- */
  const loanItems = items.filter((i) => i.kind === 'loan')
  const sIt = loanItems.find((i) => i.id === sItem) ?? null
  const sAvail = sIt ? good(sF)(sIt.id) : 0
  const sOver = !!sIt && sQty > sAvail
  const sSchoolErr = sTouched && !!sSchoolText.trim() && !sSchool
  const sBad = readOnly || !sF || !sSchool || !sIt || sQty < 1 || sOver
  const sOff = officeName.get(sF) ?? ''
  const swapSum = (
    <ul className="sum-list">
      <li>
        <span>
          {sOff} — {sIt?.name ?? 'อุปกรณ์'} พร้อมใช้
        </span>
        <strong className="n-danger">−{num(sQty)}</strong>
      </li>
      <li>
        <span>โรงเรียนได้ของใหม่</span>
        <strong>{num(sQty)} (จำนวนรวมเท่าเดิม)</strong>
      </li>
      <li>
        <span>{sAction === 'repair' ? `${sOff} — ของเสีย รอซ่อม` : 'ตัวเสีย'}</span>
        <strong className={sAction === 'repair' ? 'n-warn' : 'muted'}>{sAction === 'repair' ? `+${num(sQty)}` : 'ตัดออกจากระบบ'}</strong>
      </li>
    </ul>
  )
  const askSwap = () => {
    if (!sSchool || !sIt) return
    const school = sSchool
    const item = sIt
    const qty = sQty
    const action = sAction
    const note = sNote.trim() || null
    setConfirm({
      title: 'ยืนยันการเปลี่ยนหุ่นเสีย',
      ok: 'ยืนยัน บันทึก',
      cancel: 'กลับไปแก้',
      okClass: 'btn-primary',
      body: (
        <>
          <p style={{ marginBottom: 8 }}>
            <strong>{school.name}</strong>
          </p>
          {swapSum}
        </>
      ),
      onConfirm: () =>
        void save(
          'swap',
          JSON.stringify([sF, school.id, item.id, qty, action, note]),
          (ref) => moveReplaceBroken({ from: sF, school: school.id, item: item.id, qty, action, note, ref }),
          'บันทึกการเปลี่ยนหุ่นเสียเรียบร้อย',
          () => {
            setSQty(1)
            setSNote('')
            setSSchoolText('')
          },
        ),
    })
  }

  /* ---------- วาด ---------- */
  const loading = !data && !loadErr
  const dis = readOnly || saving
  const saveLabel = (text: string) =>
    saving ? (
      <>
        <span className="spinner" aria-hidden="true" /> กำลังบันทึก…
      </>
    ) : (
      text
    )

  const skeleton = (
    <div className="card-body" aria-busy="true">
      <span className="sr-only" role="status">
        กำลังโหลด…
      </span>
      <div className="skel" />
      <div className="skel w-70" />
      <div className="skel" />
      <div className="skel w-50" />
    </div>
  )
  const noItems = data && items.length === 0 && (
    <div className="empty">
      <Icon name="box" />
      <h3>ยังไม่มีรายการอุปกรณ์</h3>
      <p>ให้แอดมินเพิ่มรายการอุปกรณ์ก่อน</p>
    </div>
  )

  const swapHint = sSchool && sIt ? (
    info?.stock.has(sIt.id) ? (
      `โรงเรียนมี${sIt.name} อยู่ ${num(info.stock.get(sIt.id) ?? 0)} ${sIt.unit}`
    ) : info ? null : (
      'กำลังโหลดของที่โรงเรียนมี…'
    )
  ) : null

  const swapNoRecord = !!sSchool && !!sIt && !!info && !info.stock.has(sIt.id)

  return (
    <div className="move-page" ref={topRef}>
      <title>โอนของ — StockRobotics</title>
      <div className="page-head">
        <div>
          <h1>โอนของ</h1>
          <p className="desc">โอนระหว่างสำนักงาน · ให้ของโรงเรียน · เปลี่ยนหุ่นเสียให้โรงเรียน</p>
        </div>
      </div>

      {readOnly && (
        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          <Icon name="info" />
          <div>
            {role === 'viewer'
              ? 'บัญชีนี้ดูได้อย่างเดียว บันทึกการโอนของไม่ได้'
              : 'บัญชีนี้ยังไม่ได้รับสิทธิ์ดูแลสำนักงานใด — ให้แอดมินกำหนดสำนักงานที่ดูแลก่อน'}
          </div>
        </div>
      )}
      {done && (
        <div className="alert alert-ok" role="status" tabIndex={-1} ref={doneRef} style={{ marginBottom: 16 }}>
          <Icon name="check" />
          <div className="grow">{done}</div>
          <Link className="btn btn-sm" to="/history">
            ดูในประวัติ
          </Link>
        </div>
      )}
      {saveErr && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>บันทึกไม่สำเร็จ</strong> — {saveErr} · ยังไม่มีการโอนของใดๆ ข้อมูลที่กรอกไว้ยังอยู่ ลองกดบันทึกอีกครั้ง
          </div>
        </div>
      )}
      {loadErr && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>โหลดข้อมูลไม่สำเร็จ</strong> — {loadErr}
          </div>
          <button className="btn btn-sm" type="button" onClick={() => void load()}>
            ลองใหม่
          </button>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="ประเภทการโอน">
        {TABS.map((tb, i) => (
          <button
            key={tb.id}
            ref={(el) => {
              tabRefs.current[tb.id] = el
            }}
            role="tab"
            type="button"
            id={`t-${tb.id}`}
            aria-controls={`p-${tb.id}`}
            aria-selected={tab === tb.id}
            tabIndex={tab === tb.id ? 0 : -1}
            onClick={() => setTab(tb.id)}
            onKeyDown={(e) => onTabKey(e, i)}
          >
            <Icon name={tb.icon} />
            {tb.label}
          </button>
        ))}
      </div>

      {/* ================= โอนระหว่างสำนักงาน ================= */}
      <section id="p-move" role="tabpanel" aria-labelledby="t-move" hidden={tab !== 'move'}>
        <div className="grid grid-main-side">
          <div className="stack">
            <div className="card card-body">
              <div className="form-row">
                <div className="field">
                  <OfficeSelect id="m-from" label="จากสำนักงาน" value={mF} offices={readOnly ? offices : editable} disabled={dis || !data} onChange={setMFrom} />
                </div>
                <div className={`field${mSame ? ' has-error' : ''}`}>
                  <OfficeSelect
                    id="m-to"
                    label="ไปสำนักงาน"
                    value={mTo}
                    offices={offices}
                    disabled={dis || !data}
                    placeholder="— เลือก —"
                    invalid={mSame}
                    describedBy="m-to-err"
                    onChange={setMTo}
                  />
                  <span className="err" id="m-to-err">
                    ต้องเป็นคนละสำนักงานกับต้นทาง
                  </span>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-head">
                <h2>เลือกของที่จะโอน</h2>
              </div>
              {loading && skeleton}
              {noItems}
              {data && (
                <>
                {groups && (
                  <div className="pick-chips">
                    <RobotFilterChips groups={groups} itemIds={itemIds} value={mGroup} onChange={setMGroup} />
                  </div>
                )}
                <PickList
                  match={mMatch}
                  icons={itemIcons}
                  prefix="m"
                  items={items}
                  qty={mQty}
                  avail={good(mF)}
                  officeName={officeName.get(mF) ?? ''}
                  disabled={dis}
                  onChange={(id, v) => setMQty((q) => ({ ...q, [id]: v }))}
                />
                </>
              )}
              <div className="card-foot small muted">
                ใส่จำนวนเฉพาะรายการที่จะโอน · โอนได้เฉพาะของที่ "พร้อมใช้" (ไม่รวมของเสียและของที่ไปทดสอบอยู่)
              </div>
            </div>

            <div className="card card-body">
              <div className="field">
                <label htmlFor="m-note">หมายเหตุ (ไม่บังคับ)</label>
                <textarea
                  className="input"
                  id="m-note"
                  name="m-note"
                  maxLength={500}
                  placeholder="เช่น ส่งทางรถบริษัท รอบวันศุกร์"
                  value={mNote}
                  disabled={dis}
                  onChange={(e) => setMNote(e.target.value)}
                />
              </div>
            </div>
          </div>

          {!readOnly && (
            <aside className="card sticky-mobile side-sticky" aria-label="สรุปการโอน">
              <div className="card-head hide-sm">
                <h2>สรุปการโอน</h2>
              </div>
              <div className="card-body">
                <div className="hide-sm">
                  <Route from={officeName.get(mF) ?? ''} to={mTo ? officeName.get(mTo) : <span className="muted">เลือกปลายทาง</span>} />
                  <div style={{ marginTop: 10 }}>{sumList(mQty)}</div>
                </div>
                <div className="action-bar" style={{ marginTop: 12, justifyContent: 'space-between' }}>
                  <span className="small" role="status">
                    <strong>{mStats.count}</strong> รายการ · <strong>{num(mStats.qty)}</strong> ชิ้น
                  </span>
                  <button className="btn btn-primary" type="button" disabled={mBad || saving} onClick={askMove}>
                    {saveLabel('บันทึกการโอน')}
                  </button>
                </div>
              </div>
            </aside>
          )}
        </div>
      </section>

      {/* ================= ให้ของโรงเรียน ================= */}
      <section id="p-give" role="tabpanel" aria-labelledby="t-give" hidden={tab !== 'give'}>
        <div className="alert alert-warn" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div>
            ของที่ให้จะกลายเป็น <strong>ของโรงเรียนถาวร</strong> — ตัดออกจากสต็อกสำนักงาน และไปนับเป็น "ของที่โรงเรียนมีแล้ว"
            ตอนคำนวณไปทดสอบครั้งหน้า
          </div>
        </div>
        <div className="grid grid-main-side">
          <div className="stack">
            <div className="card card-body">
              <div className="form-row">
                <div className="field">
                  <OfficeSelect id="g-from" label="ของออกจากสำนักงาน" value={gF} offices={readOnly ? offices : editable} disabled={dis || !data} onChange={setGFrom} />
                </div>
                <div className={`field${gSchoolErr ? ' has-error' : ''}`}>
                  <SchoolInput
                    id="g-school"
                    label="ให้โรงเรียน"
                    value={gSchoolText}
                    schools={schools}
                    officeName={officeName}
                    disabled={dis || !data}
                    invalid={gSchoolErr}
                    describedBy="g-school-hint g-school-err"
                    onChange={(v) => {
                      setGSchoolText(v)
                      setGTouched(false)
                    }}
                    onBlur={() => setGTouched(true)}
                  />
                  <span className="hint" id="g-school-hint">
                    {gSchool ? (info ? `มีอยู่แล้ว: ${hasText(info.stock)}` : 'กำลังโหลดของที่โรงเรียนมี…') : 'พิมพ์แล้วเลือกจากรายการ'}
                  </span>
                  <span className="err" id="g-school-err">
                    ไม่พบโรงเรียนนี้ — เลือกจากรายการที่ขึ้นมา
                  </span>
                </div>
              </div>
            </div>

            {data && (
              <KitHelper
                key={gSchool?.id ?? 'none'}
                school={gSchool}
                variants={info?.variants ?? new Map()}
                types={data.types}
                rules={data.rules}
                itemMap={data.itemMap}
                avail={good(gF)}
                disabled={dis}
                onApply={(totals, label) => {
                  setGQty((q) => {
                    const next = { ...q }
                    for (const [id, n] of totals) next[id] = n
                    return next
                  })
                  toast(`ใส่จำนวนตามชุด ${label} แล้ว`)
                }}
              />
            )}

            <div className="card">
              <div className="card-head">
                <h2>ของที่ให้</h2>
              </div>
              {loading && skeleton}
              {noItems}
              {data && (
                <>
                {groups && (
                  <div className="pick-chips">
                    <RobotFilterChips groups={groups} itemIds={itemIds} value={gGroup} onChange={setGGroup} />
                  </div>
                )}
                <PickList
                  match={gMatch}
                  icons={itemIcons}
                  prefix="g"
                  items={items}
                  qty={gQty}
                  avail={good(gF)}
                  officeName={officeName.get(gF) ?? ''}
                  disabled={dis}
                  onChange={(id, v) => setGQty((q) => ({ ...q, [id]: v }))}
                />
                </>
              )}
            </div>
            <div className="card card-body">
              <div className="field">
                <label htmlFor="g-note">หมายเหตุ (ไม่บังคับ)</label>
                <textarea
                  className="input"
                  id="g-note"
                  name="g-note"
                  maxLength={500}
                  placeholder="เช่น ให้สำหรับเทอม 2/2569"
                  value={gNote}
                  disabled={dis}
                  onChange={(e) => setGNote(e.target.value)}
                />
              </div>
            </div>
          </div>
          {!readOnly && (
            <aside className="card sticky-mobile side-sticky" aria-label="สรุปการให้">
              <div className="card-head hide-sm">
                <h2>สรุปการให้</h2>
              </div>
              <div className="card-body">
                <div className="hide-sm">{sumList(gQty)}</div>
                <div className="action-bar" style={{ marginTop: 12, justifyContent: 'space-between' }}>
                  <span className="small" role="status">
                    <strong>{gStats.count}</strong> รายการ · <strong>{num(gStats.qty)}</strong> ชิ้น
                  </span>
                  <button className="btn btn-primary" type="button" disabled={gBad || saving} onClick={askGive}>
                    {saveLabel('บันทึกการให้')}
                  </button>
                </div>
              </div>
            </aside>
          )}
        </div>
      </section>

      {/* ================= เปลี่ยนหุ่นเสีย ================= */}
      <section id="p-swap" role="tabpanel" aria-labelledby="t-swap" hidden={tab !== 'swap'}>
        <div className="grid grid-main-side">
          <div className="stack">
            <div className="card card-body stack">
              {loading && skeleton}
              <div className="form-row">
                <div className={`field${sSchoolErr ? ' has-error' : ''}`}>
                  <SchoolInput
                    id="s-school"
                    label="โรงเรียน"
                    value={sSchoolText}
                    schools={schools}
                    officeName={officeName}
                    disabled={dis || !data}
                    invalid={sSchoolErr}
                    describedBy="s-school-hint s-school-err"
                    onChange={(v) => {
                      setSSchoolText(v)
                      setSTouched(false)
                    }}
                    onBlur={() => setSTouched(true)}
                  />
                  <span className="hint" id="s-school-hint">
                    {swapHint ?? 'พิมพ์แล้วเลือกจากรายการ'}
                  </span>
                  <span className="err" id="s-school-err">
                    ไม่พบโรงเรียนนี้ — เลือกจากรายการที่ขึ้นมา
                  </span>
                </div>
                <div className="field">
                  <OfficeSelect
                    id="s-from"
                    label="ของใหม่ออกจากสำนักงาน"
                    value={sF}
                    offices={readOnly ? offices : editable}
                    disabled={dis || !data}
                    extra={(o) => (sIt ? ` (พร้อมใช้ ${num(good(o.id)(sIt.id))})` : '')}
                    onChange={setSFrom}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="s-item">
                    อุปกรณ์ที่เสีย <span className="req">*</span>
                  </label>
                  <select
                    className="input"
                    id="s-item"
                    name="s-item"
                    value={sIt?.id ?? ''}
                    disabled={dis || !loanItems.length}
                    aria-describedby="s-item-hint"
                    onChange={(e) => setSItem(e.target.value)}
                  >
                    <option value="">— เลือก —</option>
                    {loanItems.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                  <span className="hint" id="s-item-hint">
                    แสดงเฉพาะของชนิด "ยืมแล้วกลับ"
                  </span>
                </div>
                <div className={`field${sOver ? ' has-error' : ''}`}>
                  <label htmlFor="s-qty">
                    จำนวนที่เปลี่ยน <span className="req">*</span>
                  </label>
                  <div>
                    <Stepper
                      id="s-qty"
                      value={sQty}
                      min={1}
                      disabled={dis}
                      invalid={sOver}
                      describedBy="s-qty-err"
                      onChange={setSQty}
                    />
                  </div>
                  <span className="err" id="s-qty-err">
                    เกินจำนวนที่พร้อมใช้ (มี {num(sAvail)})
                  </span>
                </div>
              </div>
              {swapNoRecord && sIt && (
                <div className="alert alert-warn" role="status">
                  <Icon name="alert" />
                  <div>
                    ในระบบยังไม่มีบันทึกว่าโรงเรียนนี้มี{sIt.name} (ข้อมูลเก่ายังไม่ได้ย้ายเข้า) — ตรวจให้แน่ใจก่อนบันทึก
                  </div>
                </div>
              )}
              <div className="field">
                <span className="label" id="broken-lbl">
                  ตัวที่เสียทำอย่างไร <span className="req">*</span>
                </span>
                <div className="choice choice-2" role="radiogroup" aria-labelledby="broken-lbl">
                  <label>
                    <input type="radio" name="broken" value="repair" checked={sAction === 'repair'} disabled={dis} onChange={() => setSAction('repair')} />
                    <span>
                      <span className="t">เอากลับมาซ่อมที่สำนักงาน</span>
                      <span className="d">เข้าสต็อกสำนักงานเป็น "เสีย" — รอซ่อม</span>
                    </span>
                  </label>
                  <label>
                    <input type="radio" name="broken" value="discard" checked={sAction === 'discard'} disabled={dis} onChange={() => setSAction('discard')} />
                    <span>
                      <span className="t">ไม่เอากลับ</span>
                      <span className="d">ซ่อมไม่ได้ / ทิ้ง — ตัดออกจากระบบ</span>
                    </span>
                  </label>
                </div>
              </div>
              <div className="field">
                <label htmlFor="s-note">อาการเสีย / หมายเหตุ</label>
                <textarea
                  className="input"
                  id="s-note"
                  name="s-note"
                  maxLength={500}
                  placeholder="เช่น มอเตอร์ล้อซ้ายไม่หมุน 2 ตัว"
                  value={sNote}
                  disabled={dis}
                  onChange={(e) => setSNote(e.target.value)}
                />
              </div>
            </div>
          </div>
          {!readOnly && (
            <aside className="card" aria-label="ผลที่จะเกิด">
              <div className="card-head">
                <h2>ผลที่จะเกิด</h2>
              </div>
              <div className="card-body">
                {swapSum}
                <button className="btn btn-primary btn-block" type="button" style={{ marginTop: 12 }} disabled={sBad || saving} onClick={askSwap}>
                  {saveLabel('บันทึกการเปลี่ยน')}
                </button>
              </div>
            </aside>
          )}
        </div>
      </section>

      {confirm && <ConfirmDialog spec={confirm} onClosed={() => setConfirm(null)} />}
      {toastNode}
    </div>
  )
}
