import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/context'
import { ConfirmDialog, type ConfirmSpec } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/Toast'
import { returnResult } from '../../lib/tripPlan'
import { dayText, daysBetween, loadTrips, todayIso, tripCancel, type Trip, type TripsData } from './data'
import { DepartDialog, ReturnOkDialog, ReturnPartialDialog } from './TripDialogs'

type Tab = 'open' | 'scheduled' | 'out' | 'returned' | 'cancelled'
const TABS: { id: Tab; label: string }[] = [
  { id: 'open', label: 'ยังไม่จบ' },
  { id: 'scheduled', label: 'นัดแล้ว' },
  { id: 'out', label: 'ออกไปแล้ว' },
  { id: 'returned', label: 'กลับแล้ว' },
  { id: 'cancelled', label: 'ยกเลิก' },
]
const STATUS: Record<Trip['status'], [string, string]> = {
  scheduled: ['นัดแล้ว', 'b-info'],
  out: ['ออกไปแล้ว', 'b-warn'],
  returned: ['กลับแล้ว', 'b-ok'],
  cancelled: ['ยกเลิกแล้ว', 'b-muted'],
}
const inTab = (t: Trip, tab: Tab) => (tab === 'open' ? t.status === 'scheduled' || t.status === 'out' : t.status === tab)
type Dlg = { kind: 'out' | 'ok' | 'partial'; trip: Trip } | null

export default function TestingPage() {
  const { canEditOffice, role, isAdmin, profile, officeIds } = useAuth()
  const [data, setData] = useState<TripsData | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('open')
  const [fOffice, setFOffice] = useState('')
  const [q, setQ] = useState('')
  const [dlg, setDlg] = useState<Dlg>(null)
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null)
  const [actionErr, setActionErr] = useState<string | null>(null)
  const [toast, toastNode] = useToast()
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({})

  const load = useCallback(async () => {
    try {
      setData(await loadTrips())
      setErr(null)
    } catch (e) {
      setErr((e as Error).message || 'โหลดรายการนัดไม่สำเร็จ')
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const canCreate = isAdmin || (role === 'staff' && (!!profile?.all_offices || officeIds.length > 0))
  const officeName = new Map((data?.offices ?? []).map((o) => [o.id, o.name]))
  const today = todayIso()
  const trips = data?.trips ?? []
  const ql = q.trim().toLocaleLowerCase()
  const filtered = trips.filter((t) => (!fOffice || t.office_id === fOffice) && (!ql || (t.schools?.name ?? '').toLocaleLowerCase().includes(ql)))
  const list = filtered.filter((t) => inTab(t, tab))
  const count = (tb: Tab) => filtered.filter((t) => inTab(t, tb)).length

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

  const cancelTrip = (t: Trip) =>
    setConfirm({
      title: 'ยกเลิกนัดนี้?',
      ok: 'ยกเลิกนัด',
      cancel: 'ไม่ยกเลิก',
      body: (
        <p>
          <strong>{t.schools?.name}</strong> · นัด {dayText(t.scheduled_date, true)} — ยังไม่ได้ตัดของจากสต็อก ยกเลิกแล้วไม่กระทบตัวเลขในสำนักงาน
        </p>
      ),
      onConfirm: async () => {
        setActionErr(null)
        const r = await tripCancel(t.id)
        if (!r.ok) return setActionErr(r.message)
        toast(`ยกเลิกนัด${t.schools?.name ?? ''}แล้ว`)
        void load()
      },
    })

  const who = (t: Trip) => t.plan?.responsible?.name ?? data?.people.get(t.created_by) ?? '—'
  const dueText = (t: Trip) => {
    const time = t.plan?.time ? ` ${t.plan.time}` : ''
    if (t.status === 'scheduled') {
      const back = t.expected_return_date ? ` · ควรกลับ ${dayText(t.expected_return_date)}` : ''
      return t.scheduled_date === today ? `นัดวันนี้${time}${back}` : `นัด ${dayText(t.scheduled_date)}${time}${back}`
    }
    if (t.status === 'out') return t.expected_return_date ? `ควรกลับ ${dayText(t.expected_return_date)}` : 'ยังไม่ได้กำหนดวันกลับ'
    if (t.status === 'returned') return t.returned_at ? `กลับ ${dayText(t.returned_at)}` : 'กลับแล้ว'
    return 'ยกเลิกแล้ว'
  }
  const roomText = (t: Trip) =>
    t.mode === 'all_rooms' ? `รวม ${t.classroom_ids.length} ห้อง` : t.plan?.classroom?.name ? `ห้อง ${t.plan.classroom.name}` : 'ห้องที่เด็กมากที่สุด'

  return (
    <div className="testing-page">
      <title>ไปทดสอบ — StockRobotics</title>
      <div className="page-head">
        <div>
          <h1>ไปทดสอบ</h1>
          <p className="desc">นัดพาของไปทดสอบที่โรงเรียน → วันออกเดินทางติ๊กของที่พาไปจริง → หุ่นกลับครบ / บันทึกของที่เสียหรือหาย</p>
        </div>
        {canCreate && (
          <div className="actions">
            <Link className="btn btn-primary" to="/testing/new">
              <Icon name="plus" />
              นัดไปทดสอบ
            </Link>
          </div>
        )}
      </div>

      <div className="filters">
        <div className="field">
          <label htmlFor="f-office">สำนักงาน</label>
          <select className="input" id="f-office" value={fOffice} onChange={(e) => setFOffice(e.target.value)}>
            <option value="">ทุกสำนักงาน</option>
            {(data?.offices ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="f-q">ค้นหาโรงเรียน</label>
          <div className="input-with-icon">
            <Icon name="search" />
            <input className="input" id="f-q" type="search" placeholder="ชื่อโรงเรียน" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="สถานะนัด">
        {TABS.map((tb, i) => (
          <button
            key={tb.id}
            ref={(el) => {
              tabRefs.current[tb.id] = el
            }}
            role="tab"
            type="button"
            id={`tt-${tb.id}`}
            aria-controls="trips"
            aria-selected={tab === tb.id}
            tabIndex={tab === tb.id ? 0 : -1}
            onClick={() => setTab(tb.id)}
            onKeyDown={(e) => onTabKey(e, i)}
          >
            {tb.label} {data && <span className="count">{count(tb.id)}</span>}
          </button>
        ))}
      </div>

      {actionErr && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>บันทึกไม่สำเร็จ</strong> — {actionErr}
          </div>
        </div>
      )}
      {err && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>โหลดรายการนัดไม่สำเร็จ</strong>
            <br />
            {err}
          </div>
          <button className="btn btn-sm" type="button" onClick={() => void load()}>
            <Icon name="refresh" />
            ลองอีกครั้ง
          </button>
        </div>
      )}

      {!data && !err && (
        <div className="card" aria-busy="true">
          <span className="sr-only" role="status">
            กำลังโหลด…
          </span>
          <div className="card-body">
            <div className="skel w-50" />
            <div className="skel" />
            <div className="skel w-70" />
          </div>
          <div className="card-body" style={{ borderTop: '1px solid var(--line)' }}>
            <div className="skel w-50" />
            <div className="skel" />
          </div>
        </div>
      )}

      {data && trips.length === 0 && (
        <div className="card">
          <div className="empty">
            <Icon name="calendar" />
            <h3>ยังไม่มีนัดไปทดสอบ</h3>
            <p>กด "นัดไปทดสอบ" เลือกโรงเรียน แล้วเว็บจะคำนวณให้ว่าต้องพาของไปเท่าไร</p>
            {canCreate && (
              <Link className="btn btn-primary" to="/testing/new">
                <Icon name="plus" />
                นัดไปทดสอบ
              </Link>
            )}
          </div>
        </div>
      )}

      {data && trips.length > 0 && (
        <div className="card" id="trips" role="tabpanel" aria-labelledby={`tt-${tab}`}>
          {list.length === 0 ? (
            <div className="empty">
              <Icon name="check" />
              <h3>ไม่มีรายการในสถานะนี้</h3>
            </div>
          ) : (
            list.map((t) => {
              const [sl, sc] = STATUS[t.status]
              const edit = canEditOffice(t.office_id)
              const late = t.status === 'out' && t.expected_return_date && t.expected_return_date < today ? daysBetween(t.expected_return_date, today) : 0
              const d = new Date(t.scheduled_date + 'T00:00:00')
              const chips = t.test_trip_items.filter((r) => (t.status === 'scheduled' || t.status === 'cancelled' ? r.planned : (r.taken ?? 0)) > 0)
              const extraIds = new Set((t.plan?.extras ?? []).map((x) => x.item_id))
              const result = t.status === 'returned' ? returnResult(t.test_trip_items.map((r) => ({ broken: r.returned_broken ?? 0, lost: r.lost ?? 0 }))) : null
              return (
                <div className={`trip${late ? ' is-late' : ''}`} key={t.id}>
                  <div className="trip-date">
                    <div className="d">{d.getDate()}</div>
                    <div className="m">{d.toLocaleDateString('th-TH', { month: 'short' })}</div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className="title">{t.schools?.name ?? 'โรงเรียนที่ไม่พบ'}</span>
                      <span className={`badge ${sc}`}>{sl}</span>
                      {late > 0 && <span className="badge b-danger">เกินกำหนด {late} วัน</span>}
                      {t.status === 'scheduled' && t.scheduled_date === today && <span className="badge b-orange">ออกวันนี้</span>}
                    </div>
                    {(t.plan?.robotTypes?.length ?? 0) > 0 && (
                      <div className="types">
                        {t.plan.robotTypes!.map((rt) => (
                          <span className="rt" key={rt.robot_type_id}>
                            {rt.icon && <img src={`/robots/${rt.icon}.svg`} alt="" width={22} height={22} />}
                            {rt.name}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="meta">
                      <span>{officeName.get(t.office_id) ?? t.office_id}</span>
                      <span>
                        เด็ก {t.student_basis.toLocaleString('th-TH')} คน ({roomText(t)})
                      </span>
                      <span>{dueText(t)}</span>
                      <span>ผู้รับผิดชอบ: {who(t)}</span>
                    </div>
                    {chips.length > 0 && (
                      <div className="items">
                        {chips.map((r) => {
                          const n = t.status === 'scheduled' || t.status === 'cancelled' ? r.planned : (r.taken ?? 0)
                          const extra = (extraIds.has(r.item_id) && r.needed === r.planned) || r.planned === 0
                          return (
                            <span className={`chip${extra ? ' extra' : ''}`} key={r.item_id}>
                              {r.items?.name ?? '?'} <b>{n.toLocaleString('th-TH')}</b>
                              {extra && <span className="xs muted"> เพิ่มเอง</span>}
                            </span>
                          )
                        })}
                      </div>
                    )}
                    {t.note && <p className="xs muted" style={{ marginTop: 4 }}>หมายเหตุ: {t.note}</p>}
                  </div>
                  <div className="trip-actions">
                    {t.status === 'scheduled' && edit && (
                      <>
                        <button className="btn btn-primary" type="button" onClick={() => setDlg({ kind: 'out', trip: t })}>
                          <Icon name="truck" />
                          เช็กของ / ออกเดินทาง
                        </button>
                        <Link className="btn btn-ghost btn-sm" to={`/testing/${t.id}/edit`}>
                          แก้นัด
                        </Link>
                        <button className="btn btn-ghost btn-sm" type="button" style={{ color: 'var(--danger-fg)' }} onClick={() => cancelTrip(t)}>
                          ยกเลิกนัด
                        </button>
                      </>
                    )}
                    {t.status === 'out' && edit && (
                      <>
                        <button className="btn btn-ok" type="button" onClick={() => setDlg({ kind: 'ok', trip: t })}>
                          <Icon name="check" />
                          หุ่นกลับครบ
                        </button>
                        <button className="btn btn-danger" type="button" onClick={() => setDlg({ kind: 'partial', trip: t })}>
                          ไม่ครบ
                        </button>
                      </>
                    )}
                    {t.status === 'returned' &&
                      (result ? (
                        <span className="badge b-danger" style={{ justifyContent: 'center', padding: 8 }}>
                          ไม่ครบ: {result}
                        </span>
                      ) : (
                        <span className="badge b-ok" style={{ justifyContent: 'center', padding: 8 }}>
                          กลับครบ
                        </span>
                      ))}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {dlg?.kind === 'out' && (
        <DepartDialog
          trip={dlg.trip}
          officeName={officeName.get(dlg.trip.office_id) ?? ''}
          items={data?.items ?? []}
          onClosed={() => setDlg(null)}
          onDone={() => {
            toast(`ออกไปทดสอบแล้ว — ตัดของจากสต็อก${officeName.get(dlg.trip.office_id) ?? 'สำนักงาน'}แล้ว`)
            void load()
          }}
        />
      )}
      {dlg?.kind === 'ok' && (
        <ReturnOkDialog
          trip={dlg.trip}
          officeName={officeName.get(dlg.trip.office_id) ?? ''}
          onClosed={() => setDlg(null)}
          onDone={() => {
            toast(`หุ่นกลับครบ — บวกของกลับเข้า${officeName.get(dlg.trip.office_id) ?? 'สำนักงาน'}แล้ว`)
            void load()
          }}
        />
      )}
      {dlg?.kind === 'partial' && (
        <ReturnPartialDialog
          trip={dlg.trip}
          officeName={officeName.get(dlg.trip.office_id) ?? ''}
          onClosed={() => setDlg(null)}
          onDone={() => {
            toast(`บันทึกของกลับ (ไม่ครบ) — ${dlg.trip.schools?.name ?? ''}`)
            void load()
          }}
        />
      )}
      {confirm && <ConfirmDialog spec={confirm} onClosed={() => setConfirm(null)} />}
      {toastNode}
    </div>
  )
}
