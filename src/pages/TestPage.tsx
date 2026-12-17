// เมนู "ทดสอบ": รอบที่กำลังไป + ไปทดสอบรอบใหม่ + แก้ไขรอบ / หุ่นกลับครบ / มีของขาด / ยกเลิกรอบ
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/context'
import { useData } from '../state/data'
import { SHOW_TRIPS } from '../lib/features'
import { useDirty, useOnline, usePageHead, useToast, useUi } from '../state/ui'
import { supabase } from '../lib/supabase'
import { errMsg, rpc } from '../lib/errors'
import { dayLabel, fmt, shortOffice } from '../lib/format'
import { addSpare, fillAccessories, groupItems, kitRows, robotsNeeded, roundsNeeded, splitRobots } from '../lib/kit'
import type { Classroom, Item, Trip } from '../lib/types'
import { Sheet } from '../components/Sheet'
import { GroupPick, Loading, NoteField, QtyRow, SaveBar } from '../components/parts'

const SEARCH_KEY = 'sr.testq'
const roomsKey = (sid: string) => `sr.rooms.${sid}`
const sumRobots = (t: Trip, side: 'ours' | 'school', itemById: Map<string, Item>) =>
  t.trip_lines.filter((l) => l.side === side && itemById.get(l.item_id)?.is_robot).reduce((a, l) => a + l.qty, 0)

// =====================================================================
// หน้ารวม
// =====================================================================
export default function TestPage() {
  usePageHead('ทดสอบ', { offices: 'all' })
  const d = useData()
  const { role, canEditOffice } = useAuth()
  const [open, setOpen] = useState<string | null>(null)
  const office = d.office
  const trips = d.trips.filter((t) => office === 'all' || t.office_id === office)

  return (
    <>
      <div className="group" style={{ paddingTop: 4 }}>
        กำลังไปทดสอบ{trips.length ? ` (${trips.length})` : ''}
      </div>
      {!trips.length ? (
        <p className="calc-hint" style={{ padding: '6px 0 4px' }}>
          ไม่มีรอบที่กำลังไปทดสอบ
        </p>
      ) : (
        <section>
          {trips.map((t) => {
            const sc = d.schoolById.get(t.school_id)
            const n = sumRobots(t, 'ours', d.itemById)
            const m = sumRobots(t, 'school', d.itemById)
            return (
              <div className="trip" key={t.id} onClick={() => setOpen(t.id)}>
                <div className="t">
                  <b>{sc?.name ?? 'โรงเรียน'}</b>
                  <span>
                    {d.groupByKey.get(t.group_key)?.name} · <b className="ours">พาไป {n}</b>
                    {m > 0 && (
                      <>
                        {' '}· <b className="theirs">ของโรงเรียน {m}</b>
                      </>
                    )}
                  </span>
                  <span>
                    {d.personName(t.created_by)}
                    {office === 'all' ? ` · ${shortOffice(d.officeName(t.office_id))}` : ''} · ไปเมื่อ {dayLabel(t.created_at)}
                  </span>
                </div>
                {role !== 'viewer' && canEditOffice(t.office_id) ? (
                  <button
                    className="btn main sm"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setOpen(t.id)
                    }}
                  >
                    หุ่นกลับครบ
                  </button>
                ) : (
                  <button className="link" type="button" aria-label={`ดูรายละเอียดรอบ ${sc?.name ?? ''}`} onClick={(e) => { e.stopPropagation(); setOpen(t.id) }}>
                    ดู ›
                  </button>
                )}
              </div>
            )
          })}
        </section>
      )}
      {SHOW_TRIPS && role !== 'viewer' && <NewTrip />}
      <TripSheet tripId={open} onClose={() => setOpen(null)} />
    </>
  )
}

function NewTrip() {
  const d = useData()
  const { canEditOffice } = useAuth()
  const nav = useNavigate()
  const [q, setQ] = useState(() => sessionStorage.getItem(SEARCH_KEY) ?? '')
  const office = d.office
  if (office === 'all' || !canEditOffice(office)) {
    return (
      <>
        <div className="group" style={{ paddingTop: 22 }}>
          ไปทดสอบรอบใหม่
        </div>
        <p className="calc-hint">
          {office === 'all' ? 'เลือกสำนักงานที่จะพาหุ่นออกไป จากช่องสำนักงานด้านบน ↑' : 'บันทึกได้เฉพาะสำนักงานที่ดูแล — เลือกสำนักงานของคุณด้านบน ↑'}
        </p>
      </>
    )
  }
  const term = q.trim()
  const mine = d.schools.filter((s) => s.active && s.office_id === office && (!term || s.name.includes(term)))
  const other = term ? d.schools.filter((s) => s.active && s.office_id !== office && s.name.includes(term)) : []
  const row = (s: (typeof mine)[number]) => (
    <li key={s.id}>
      <button className="row" type="button" onClick={() => nav(`/test/${s.id}`)}>
        <div className="t">
          <b>{s.name}</b>
          <span>
            {s.office_id !== office ? `${d.officeName(s.office_id)} · ` : ''}นักเรียน {fmt(s.student_count)} คน
          </span>
        </div>
        <div className="arrow">›</div>
      </button>
    </li>
  )
  return (
    <>
      <div className="group" style={{ paddingTop: 22 }}>
        ไปทดสอบรอบใหม่ · พาหุ่นจาก{d.officeName(office)} ไปโรงเรียนไหน
      </div>
      <input
        className="search"
        type="search"
        placeholder="ค้นหาชื่อโรงเรียน"
        aria-label="ค้นหาชื่อโรงเรียน"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          sessionStorage.setItem(SEARCH_KEY, e.target.value)
        }}
      />
      <ul className="list">{mine.map(row)}</ul>
      {other.length > 0 && (
        <>
          <div className="office-h">โรงเรียนของสำนักงานอื่น</div>
          <ul className="list">{other.map(row)}</ul>
        </>
      )}
      {!mine.length && !other.length && <div className="empty">ไม่พบโรงเรียน</div>}
      {!term && <p className="hint">โรงเรียนของสำนักงานอื่น พิมพ์ค้นหาชื่อได้เลย</p>}
    </>
  )
}

// =====================================================================
// แผ่นรอบที่กำลังไป: จากสำนักงาน | ของโรงเรียน + ปุ่ม
// =====================================================================
function TripSheet({ tripId, onClose }: { tripId: string | null; onClose: () => void }) {
  const d = useData()
  const { role, canEditOffice } = useAuth()
  const toast = useToast()
  const online = useOnline()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const t = tripId ? d.trips.find((x) => x.id === tripId) : undefined

  useEffect(() => {
    setCancelling(false)
    setReason('')
    setErr(null)
    setBusy(false)
  }, [tripId])

  if (!t) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const s = d.schoolById.get(t.school_id)
  const can = role !== 'viewer' && canEditOffice(t.office_id)
  const rows = (side: 'ours' | 'school') =>
    t.trip_lines
      .filter((l) => l.side === side)
      .map((l) => ({ ...l, item: d.itemById.get(l.item_id) }))
      .sort((a, b) => Number(b.item?.is_robot) - Number(a.item?.is_robot) || (a.item?.sort ?? 0) - (b.item?.sort ?? 0))
  const ours = sumRobots(t, 'ours', d.itemById)
  const theirs = sumRobots(t, 'school', d.itemById)

  const back = async () => {
    setBusy(true)
    setErr(null)
    try {
      await rpc('trip_back', { p_trip: t.id, p_lines: null, p_note: null })
      await d.reload()
      toast('หุ่นกลับครบ · เข้าสต็อกแล้ว')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  const cancel = async () => {
    if (!reason.trim()) return setErr('กรุณาใส่เหตุผล')
    setBusy(true)
    setErr(null)
    try {
      await rpc('trip_cancel', { p_trip: t.id, p_reason: reason })
      await d.reload()
      toast('ยกเลิกรอบแล้ว · ของกลับเข้าสต็อก')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  if (cancelling) {
    return (
      <Sheet open onClose={onClose} label="ยกเลิกรอบไปทดสอบ">
        <div className="sheet-h">ยกเลิกรอบไปทดสอบนี้?</div>
        <p style={{ color: 'var(--muted)', fontSize: 15 }}>
          {s?.name} · {d.groupByKey.get(t.group_key)?.name} · โดย {d.personName(t.created_by)} · {dayLabel(t.created_at)}
        </p>
        <div className="effect">
          <b>สิ่งที่จะเกิดขึ้น</b>
          <span>• ของที่พาไปทั้งหมดกลับเข้าสต็อก{d.officeName(t.office_id)}ทันที</span>
          {rows('ours').map((r) => (
            <span key={r.item_id}>
              • {r.item?.name} +{r.qty}
            </span>
          ))}
          <span>• รายการไปทดสอบเดิมยังอยู่ในประวัติ (มีขีดฆ่า) และบันทึกว่าใครยกเลิก</span>
        </div>
        <label className="fld">
          <span>เหตุผลที่ยกเลิก (ต้องใส่)</span>
          <input type="text" maxLength={300} value={reason} placeholder="เช่น โรงเรียนเลื่อนนัด ไม่ได้ไป" onChange={(e) => setReason(e.target.value)} />
        </label>
        {err && <div className="errline" role="alert">{err}</div>}
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => setCancelling(false)}>
            ไม่ยกเลิก
          </button>
          <button type="button" className="btn main danger" disabled={busy || !online} onClick={cancel}>
            {busy ? 'กำลังบันทึก…' : 'ยืนยันยกเลิก'}
          </button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open onClose={onClose} label="รอบไปทดสอบ">
      <div className="sheet-h" style={{ margin: 0 }}>
        {s?.name}
      </div>
      <p style={{ color: 'var(--muted)', fontSize: 14 }}>
        {d.groupByKey.get(t.group_key)?.name} · {d.personName(t.created_by)} · ไปเมื่อ {dayLabel(t.created_at)}
        {t.classes.length ? ` · ${t.classes.join(', ')}` : ''}
      </p>
      <div className="split2">
        {(
          [
            ['o', 'จากสำนักงาน', 'ours', ours],
            ['s', 'ของโรงเรียน', 'school', theirs],
          ] as const
        ).map(([c, title, side, n]) => {
          const list = rows(side)
          return (
            <div className={`sbox ${c}`} key={side}>
              <div className="st">{title}</div>
              <div className="sn">
                {n}
                <small>ตัว</small>
              </div>
              {list.length ? (
                <ul>
                  {list.map((r) => (
                    <li key={r.item_id} className={r.item?.is_robot ? 'r' : ''}>
                      <span>{r.item?.name}</span>
                      <b>{r.qty}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="none">{side === 'school' ? 'ไม่ได้ใช้ของโรงเรียน' : 'ไม่ได้พาของไป'}</p>
              )}
            </div>
          )
        })}
      </div>
      <p className="sumline">
        นับหุ่นที่หน้างานรวมต้องได้ <b>{ours + theirs} ตัว</b>
      </p>
      {t.note && <p style={{ fontSize: 14, marginTop: 10 }}>หมายเหตุ: {t.note}</p>}
      {err && <div className="errline" role="alert">{err}</div>}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={onClose}>
          ปิด
        </button>
        {can && (
          <button type="button" className="btn main" disabled={busy || !online} onClick={back}>
            {busy ? 'กำลังบันทึก…' : 'หุ่นกลับครบ'}
          </button>
        )}
      </div>
      {can && (
        <div className="tripacts">
          <button type="button" onClick={() => { onClose(); nav(`/tripedit/${t.id}`) }}>
            ✎ แก้ไขรอบนี้
          </button>
          <button type="button" onClick={() => { onClose(); nav(`/back/${t.id}`) }}>
            มีของขาด?
          </button>
          <button type="button" className="red" onClick={() => { setErr(null); setCancelling(true) }}>
            ยกเลิกรอบนี้
          </button>
        </div>
      )}
    </Sheet>
  )
}

// =====================================================================
// ไปทดสอบรอบใหม่ (/test/:sid/:group) และ แก้ไขรอบ (/tripedit/:id)
// =====================================================================
export function TripPlanPage() {
  const { sid, group } = useParams()
  usePageHead('ไปทดสอบ', { back: true, offices: 'edit' })
  const d = useData()
  const { canEditOffice } = useAuth()
  const office = d.office
  const s = sid ? d.schoolById.get(sid) : undefined
  if (!s) return <div className="empty">ไม่พบโรงเรียน</div>
  if (office === 'all' || !canEditOffice(office)) {
    return <div className="empty" style={{ paddingTop: 32 }}>เลือกสำนักงานที่จะพาหุ่นออกไป จากช่องสำนักงานด้านบน ↑</div>
  }
  return <TripPlan key={`${office}|${s.id}`} office={office} schoolId={s.id} group={group ?? null} />
}

export function TripEditPage() {
  const { id = '' } = useParams()
  usePageHead('แก้ไขรอบไปทดสอบ', { back: true })
  const d = useData()
  const { canEditOffice } = useAuth()
  const t = d.trips.find((x) => x.id === id)
  if (!t) return <div className="empty">รอบนี้ปิดไปแล้ว หรือไม่พบรอบนี้</div>
  if (!canEditOffice(t.office_id)) return <div className="empty">แก้ได้เฉพาะรอบของสำนักงานที่ดูแล</div>
  return <TripPlan key={t.id} office={t.office_id} schoolId={t.school_id} group={t.group_key} edit={t} />
}

function useClassrooms(schoolId: string) {
  const [rooms, setRooms] = useState<Classroom[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    supabase
      ?.from('classrooms')
      .select('id, school_id, name, student_count')
      .eq('school_id', schoolId)
      .eq('active', true)
      .order('name')
      .then(({ data, error }) => {
        if (!alive) return
        if (error) setErr(errMsg(error, 'โหลดรายชื่อห้องไม่สำเร็จ'))
        else setRooms((data ?? []) as Classroom[])
      })
    return () => {
      alive = false
    }
  }, [schoolId])
  return { rooms, err }
}

function TripPlan({ office, schoolId, group, edit }: { office: string; schoolId: string; group: string | null; edit?: Trip }) {
  const d = useData()
  const toast = useToast()
  const online = useOnline()
  const nav = useNavigate()
  const loc = useLocation()
  const { canEditOffice } = useAuth()
  const s = d.schoolById.get(schoolId)!
  const { rooms, err: roomErr } = useClassrooms(schoolId)
  const { confirmLeave } = useUi()
  const [picked, setPicked] = useState<string[]>(() => {
    if (edit) return edit.classes
    try {
      return JSON.parse(sessionStorage.getItem(roomsKey(schoolId)) ?? '[]') as string[]
    } catch {
      return []
    }
  })
  useEffect(() => {
    if (!edit) sessionStorage.setItem(roomsKey(schoolId), JSON.stringify(picked))
  }, [picked, schoolId, edit])

  // เลือกชนิดหุ่นให้เองถ้าโรงเรียนมีหุ่นชนิดเดียว
  const schoolGroups = useMemo(
    () => d.groups.filter((g) => groupItems(d.items, d.lines, g.key).robots.some((r) => d.schoolQty(schoolId, r.id) > 0)),
    [d, schoolId],
  )
  useEffect(() => {
    if (!group && !edit && schoolGroups.length === 1) nav(`/test/${schoolId}/${schoolGroups[0].key}`, { replace: true })
  }, [group, edit, schoolGroups, schoolId, nav])

  const kids = (rooms ?? []).filter((r) => picked.includes(r.name)).reduce((a, r) => a + r.student_count, 0)
  const robotsIn = (g: string) => groupItems(d.items, d.lines, g).robots.reduce((a, r) => a + d.officeQty(office, r.id), 0)
  const known = !!s.robots_recorded_at

  return (
    <>
      <div className="schoolcard">
        <div>
          <b>{s.name}</b>
          <span>
            {s.office_id !== office ? `${d.officeName(s.office_id)} · ` : ''}นักเรียน {fmt(s.student_count)} คน
            {known
              ? ` · มีหุ่น ${schoolGroups.map((g) => g.name).join(', ') || 'ไม่มี'}`
              : ' · ยังไม่ได้บันทึกหุ่น'}
          </span>
        </div>
        {!edit && (
          <button className="link" type="button" onClick={() => confirmLeave() && nav('/test')}>
            เปลี่ยน
          </button>
        )}
      </div>
      {edit && (
        <div className="tip" style={{ marginTop: 10 }}>
          กำลังแก้รอบที่ออกไปแล้ว · โดย {d.personName(edit.created_by)} · {dayLabel(edit.created_at)}
          <br />
          <small>แก้ได้เฉพาะจำนวนที่พาไป · สต็อกสำนักงานจะปรับตามส่วนต่าง</small>
        </div>
      )}
      <div className="group">
        ห้องที่ทดสอบรอบนี้ <small style={{ fontWeight: 400 }}>(ไม่ต้องเลือกก็ได้)</small>
      </div>
      {roomErr ? (
        <p className="calc-hint">{roomErr}</p>
      ) : !rooms ? (
        <Loading text="กำลังโหลดรายชื่อห้อง…" />
      ) : !rooms.length ? (
        <p className="calc-hint">ยังไม่มีข้อมูลห้องเรียนจาก edu</p>
      ) : (
        <div className="pick cls" id="cls">
          {rooms.map((r) => (
            <label key={r.id}>
              <input
                type="checkbox"
                checked={picked.includes(r.name)}
                onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.name] : p.filter((x) => x !== r.name)))}
              />
              <span>
                {r.name} <small>{r.student_count}</small>
              </span>
            </label>
          ))}
        </div>
      )}
      {picked.length > 0 && (
        <div className="kids">
          เลือก {picked.length} ห้อง · รวม <b>{kids} คน</b>
        </div>
      )}
      <div className="group">พาหุ่นชนิดไหน</div>
      <GroupPick
        groups={d.groups}
        value={group}
        locked={!!edit}
        onPick={(k) => k !== group && confirmLeave() && nav(`/test/${schoolId}/${k}`, { replace: true })}
        note={(g) => `มี ${fmt(robotsIn(g.key))}`}
        disabled={(g) => !edit && !robotsIn(g.key)}
      />
      {!group || !d.groupByKey.has(group) ? (
        <p className="hint">เลือกชนิดหุ่นที่จะพาไป</p>
      ) : (
        <TripForm
          key={group}
          office={office}
          schoolId={schoolId}
          group={group}
          kids={kids}
          classes={picked}
          edit={edit}
          canEditSchool={!!s.office_id && canEditOffice(s.office_id)}
          onEditSchool={() => nav(`/schooledit/${schoolId}`, { state: { returnTo: loc.pathname } })}
          done={async (msg) => {
            if (!edit) sessionStorage.removeItem(roomsKey(schoolId))
            await d.reload()
            toast(msg)
            nav('/test', { replace: true })
          }}
          online={online}
        />
      )}
    </>
  )
}

function TripForm({
  office, schoolId, group, kids, classes, edit, canEditSchool, onEditSchool, done, online,
}: {
  office: string
  schoolId: string
  group: string
  kids: number
  classes: string[]
  edit?: Trip
  canEditSchool: boolean
  onEditSchool: () => void
  done: (msg: string) => Promise<void>
  online: boolean
}) {
  const d = useData()
  const s = d.schoolById.get(schoolId)!
  const g = d.groupByKey.get(group)!
  const { robots, acc } = groupItems(d.items, d.lines, group)
  const all = [...robots, ...acc]
  const known = !!s.robots_recorded_at
  const tq = (id: string) => (edit ? edit.trip_lines.find((l) => l.side === 'ours' && l.item_id === id)?.qty ?? 0 : 0)
  // ตอนแก้รอบ: ของที่พาไปแล้วนับเป็น "มีให้ใช้" ด้วย
  const avail = (id: string) => d.officeQty(office, id) + tq(id)
  const schoolHas = robots.reduce((a, r) => a + d.schoolQty(schoolId, r.id), 0)
  const robotRoom = robots.reduce((a, r) => a + avail(r.id), 0)
  const robotIds = robots.map((r) => r.id)
  const kitRowsOf = (gk: string) => kitRows(d.items, d.lines, gk)

  const [vals, setVals] = useState<Record<string, number | ''>>(() => Object.fromEntries(all.map((i) => [i.id, tq(i.id) || ''])))
  const [spareOn, setSpareOn] = useState(!edit)
  const [robotTouched, setRobotTouched] = useState(!!edit)
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const [note, setNote] = useState(edit?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const num = (id: string) => (vals[id] === '' || vals[id] === undefined ? 0 : (vals[id] as number))
  const spare = spareOn ? g.spare : 0
  const need = robotsNeeded(kids, schoolHas)

  const withAcc = (next: Record<string, number | ''>, sp: number, skip: Set<string>): Record<string, number | ''> => {
    const robotsMap = Object.fromEntries(robotIds.map((id) => [id, next[id] === '' ? 0 : (next[id] as number) || 0]))
    const total = Object.values(robotsMap).reduce((a, b) => a + b, 0)
    const f = fillAccessories({ group, items: d.items, lines: d.lines, robots: robotsMap, spare: total ? sp : 0, avail, skip })
    return { ...next, ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, (v || '') as number | ''])) }
  }

  // ติ๊กห้อง → ใส่จำนวนหุ่นที่ต้องพาไปให้เอง (จนกว่าจะแก้เอง)
  useEffect(() => {
    if (robotTouched || !kids) return
    setVals((v0) => {
      const split = splitRobots(need, robotIds, avail, spare)
      const next: Record<string, number | ''> = { ...v0, ...Object.fromEntries(robotIds.map((id) => [id, (split[id] || '') as number | ''])) }
      return withAcc(next, spare, touched)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kids, spareOn])

  const setRobot = (id: string, v: number | '') => {
    setRobotTouched(true)
    setVals((v0) => withAcc({ ...v0, [id]: v }, spare, touched))
  }
  const setAcc = (id: string, v: number | '') => {
    setTouched((t) => new Set(t).add(id))
    setVals((v0) => ({ ...v0, [id]: v }))
  }
  const toggleSpare = (on: boolean) => {
    setSpareOn(on)
    if (robotTouched) setVals((v0) => withAcc(v0, on ? g.spare : 0, touched))
  }

  const rt = robotIds.reduce((a, id) => a + num(id), 0)
  const sp = rt ? spare : 0
  const bad = all.filter((i) => num(i.id) > avail(i.id))
  const spareShort = !bad.length && rt + sp > robotRoom
  const accTotal = acc.reduce((a, i) => a + num(i.id), 0)
  const accOver = bad.some((i) => !i.is_robot)
  // ต้องใช้ตามสูตร (ไม่จำกัดตามที่มี) เทียบกับที่สำนักงานมี → บอกว่าขาดกี่ชิ้น
  const accShort = (() => {
    if (!rt) return [] as { name: string; miss: number }[]
    const need = fillAccessories({
      group, items: d.items, lines: d.lines,
      robots: Object.fromEntries(robotIds.map((id) => [id, num(id)])), spare: sp,
    })
    return kitRowsOf(group).flatMap(({ line, items }) => {
      const want = items.reduce((a, i) => a + (need[i.id] ?? 0), 0)
      const have = items.reduce((a, i) => a + avail(i.id), 0)
      return want > have ? [{ name: line.name, miss: want - have }] : []
    })
  })()
  const accBad = accOver || accShort.length > 0
  const rounds = roundsNeeded(kids, rt + schoolHas)
  const diffs = edit ? all.filter((i) => num(i.id) !== tq(i.id)) : []
  useDirty(!busy && (edit ? diffs.length > 0 : rt > 0))

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const robotsMap = addSpare(Object.fromEntries(robotIds.map((id) => [id, num(id)])), robotIds, avail, sp)
      const lines = all.map((i) => ({ item: i.id, qty: i.is_robot ? robotsMap[i.id] ?? 0 : num(i.id) }))
      if (edit) {
        await rpc('trip_edit', { p_trip: edit.id, p_lines: lines, p_classes: classes, p_kids: kids, p_note: note })
        await done('แก้รอบแล้ว · ปรับสต็อกตามส่วนต่าง')
      } else {
        await rpc('trip_start', {
          p_office: office,
          p_school: schoolId,
          p_group: group,
          p_classes: classes,
          p_kids: kids,
          p_lines: lines.filter((l) => l.qty > 0),
          p_note: note,
        })
        await done(`ออกเดินทางแล้ว · พาหุ่นไป ${rt + sp} ตัว`)
      }
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  let summary: ReactNode
  if (spareShort) summary = <><b style={{ color: '#D33A2C' }}>หุ่นไม่พอสำหรับชุดสำรอง</b>ลดจำนวนหุ่น {rt + sp - robotRoom} ตัว หรือปิดชุดสำรอง</>
  else if (bad.length) summary = <><b style={{ color: '#D33A2C' }}>ของที่สำนักงานไม่พอ {bad.length} บรรทัด</b>ลดจำนวนหรือปิดชุดสำรอง</>
  else if (edit) summary = diffs.length || sp
    ? <><b>แก้ {diffs.length + (sp ? 1 : 0)} บรรทัด · สต็อกปรับตามส่วนต่าง</b>{diffs.slice(0, 2).map((i) => `${i.name} ${tq(i.id)} → ${num(i.id)}`).join(' · ')}{diffs.length > 2 ? ' …' : ''}{sp ? ` · สำรองเพิ่ม ${sp}` : ''}</>
    : 'ยังไม่ได้แก้ตัวเลข'
  else summary = rt
    ? <><b>พาไป {rt}{sp ? ` + สำรอง ${sp}` : ''} ตัว</b>{schoolHas ? `ใช้ร่วมกับของโรงเรียน ${schoolHas} ตัว · ` : ''}อุปกรณ์ {fmt(accTotal)} ชิ้น</>
    : 'ยังไม่ได้กรอกจำนวนหุ่น'
  const noteChanged = edit ? note.trim() !== (edit.note ?? '') || classes.join() !== edit.classes.join() : false
  const disabled = !rt || bad.length > 0 || spareShort || !online || (!!edit && !diffs.length && !sp && !noteChanged)

  return (
    <>
      <div className="tiles">
        <div className="tile">
          <small>เด็ก</small>
          <b>{kids || '–'}</b>
          <span>คน</span>
        </div>
        <div className={`tile${known ? '' : ' unk'}`}>
          <small>โรงเรียนมี</small>
          <b>{known ? schoolHas : '?'}</b>
          <span>{known ? 'ตัว' : 'ยังไม่บันทึก'}</span>
          {canEditSchool && !edit && (
            <button type="button" className="tlink" onClick={onEditSchool}>
              {known ? 'แก้ ›' : 'บันทึก ›'}
            </button>
          )}
        </div>
        <div className="tile">
          <small>สำนักงานมี</small>
          <b>{robotRoom}</b>
          <span>ตัว</span>
        </div>
      </div>
      <div className="verdict">
        {!kids ? (
          <span className="hint2">ติ๊กห้องด้านบน ระบบจะใส่จำนวนหุ่นที่ต้องพาไปให้ · หรือกรอกเองด้านล่าง</span>
        ) : !need ? (
          <>
            <b className="ok">✓ ของโรงเรียนพอแล้ว</b>
            <span>ไม่ต้องพาหุ่นไป (พาเฉพาะชุดสำรองได้)</span>
          </>
        ) : (
          <>
            <span>ต้องพาไป</span>
            <b className="big">{need}</b>
            <span>ตัว</span>
            {robotRoom >= need ? <b className="ok">✓ สำนักงานมีพอ</b> : <b className="warn">⚠ ขาด {need - robotRoom} ตัว</b>}
            {rt > 0 && rounds > 1 && (
              <div className="rounds">
                หุ่นรวม {rt + schoolHas} ตัว · เด็ก {kids} คน → <b>แบ่ง {rounds} รอบ</b>
              </div>
            )}
          </>
        )}
      </div>
      <div className="group">พาไปกี่ตัว</div>
      <section>
        {robots.map((i) => (
          <QtyRow
            key={i.id}
            icon="robot"
            name={i.name}
            sub={`สำนักงานมี ${fmt(avail(i.id))} ${i.unit}`}
            value={vals[i.id] ?? ''}
            onChange={(v) => setRobot(i.id, v)}
            disabled={!avail(i.id)}
            bad={num(i.id) > avail(i.id)}
          />
        ))}
      </section>
      <label className="switch" style={{ marginTop: 6 }}>
        <span>
          {edit ? 'พาชุดสำรองเพิ่มอีก' : 'พาชุดสำรองไปด้วย'} {g.spare} ชุด
          <br />
          <small style={{ color: 'var(--muted)', fontSize: 12 }}>{edit ? 'ตัวเลขข้างบนรวมสำรองที่พาไปแล้ว' : 'เผื่อหุ่นเสียหน้างาน'}</small>
        </span>
        <input type="checkbox" checked={spareOn} onChange={(e) => toggleSpare(e.target.checked)} />
      </label>
      <details className={`fold${accBad ? ' warn' : ''}`} open={accBad || undefined}>
        <summary>
          <span>
            อุปกรณ์ที่พาไป · ระบบใส่ให้แล้ว
            <small>
              {accOver
                ? 'กรอกเกินที่สำนักงานมี กดดู'
                : accShort.length
                  ? `ของไม่พอ: ${accShort.map((x) => `${x.name} ขาด ${x.miss}`).join(' · ')}`
                : accTotal
                  ? acc.filter((i) => num(i.id)).map((i) => `${i.name} ${num(i.id)}`).join(' · ')
                  : 'ใส่ให้เมื่อกรอกจำนวนหุ่น'}
            </small>
          </span>
        </summary>
        <section>
          {acc.map((i) => (
            <QtyRow
              key={i.id}
              icon={i.icon}
              name={i.name}
              sub={`สำนักงานมี ${fmt(avail(i.id))} ${i.unit}`}
              value={vals[i.id] ?? ''}
              onChange={(v) => setAcc(i.id, v)}
              disabled={!avail(i.id)}
              bad={num(i.id) > avail(i.id)}
            />
          ))}
        </section>
      </details>
      <NoteField value={note} onChange={setNote} placeholder="เช่น แบ่ง 2 รอบ เช้า-บ่าย" />
      {err && <div className="errline" role="alert">{err}</div>}
      <SaveBar summary={summary} label={edit ? 'บันทึกการแก้' : 'ออกเดินทาง'} onSave={save} disabled={disabled} busy={busy} />
    </>
  )
}

// =====================================================================
// มีของขาด (/back/:id) — กลับเท่าที่นับได้ ของที่ขาดไม่บวกกลับ
// =====================================================================
export function TripBackPage() {
  usePageHead('มีของขาด', { back: true })
  const { id = '' } = useParams()
  const d = useData()
  const { canEditOffice } = useAuth()
  const t = d.trips.find((x) => x.id === id)
  if (!t) return <div className="empty">รอบนี้ปิดไปแล้ว หรือไม่พบรอบนี้</div>
  if (!canEditOffice(t.office_id)) return <div className="empty">บันทึกได้เฉพาะรอบของสำนักงานที่ดูแล</div>
  return <BackForm key={t.id} trip={t} />
}

function BackForm({ trip: t }: { trip: Trip }) {
  const d = useData()
  const toast = useToast()
  const online = useOnline()
  const nav = useNavigate()
  const lines = t.trip_lines
    .filter((l) => l.side === 'ours')
    .map((l) => ({ ...l, item: d.itemById.get(l.item_id) }))
    .sort((a, b) => Number(b.item?.is_robot) - Number(a.item?.is_robot) || (a.item?.sort ?? 0) - (b.item?.sort ?? 0))
  const [vals, setVals] = useState<Record<string, number | ''>>(() => Object.fromEntries(lines.map((l) => [l.item_id, l.qty])))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const num = (id: string) => (vals[id] === '' ? 0 : (vals[id] as number))
  const miss = lines.reduce((a, l) => a + Math.max(0, l.qty - num(l.item_id)), 0)
  useDirty(miss > 0 && !busy)

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await rpc('trip_back', {
        p_trip: t.id,
        p_lines: lines.map((l) => ({ item: l.item_id, back: Math.min(num(l.item_id), l.qty) })),
        p_note: miss ? `ขาด ${miss} ชิ้น · ${note.trim() || 'ไม่ได้ระบุ'}` : note,
      })
      await d.reload()
      toast(miss ? `บันทึกแล้ว · ขาด ${miss} ชิ้น` : 'หุ่นกลับครบ · เข้าสต็อกแล้ว')
      nav('/test', { replace: true })
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <div className="schoolcard">
        <div>
          <b>{d.schoolById.get(t.school_id)?.name}</b>
          <span>
            {d.groupByKey.get(t.group_key)?.name} · พาไปโดย {d.personName(t.created_by)} · {dayLabel(t.created_at)}
          </span>
        </div>
      </div>
      <div className="group">ของที่กลับมา · ใส่ตัวเลขที่พาไปไว้ให้แล้ว แก้เฉพาะที่ไม่ครบ</div>
      <section>
        {lines.map((l) => {
          const d0 = l.qty - num(l.item_id)
          return (
            <QtyRow
              key={l.item_id}
              icon={l.item?.icon ?? 'box'}
              name={l.item?.name ?? ''}
              sub={d0 > 0 ? <>พาไป {l.qty} · <b style={{ color: '#D33A2C' }}>ขาด {d0}</b></> : `พาไป ${l.qty} · ✓ ครบ`}
              value={vals[l.item_id]}
              max={l.qty}
              bad={d0 > 0}
              onChange={(v) => setVals((s) => ({ ...s, [l.item_id]: v }))}
            />
          )
        })}
      </section>
      {miss > 0 && <NoteField label="ของที่ขาดไปไหน" value={note} onChange={setNote} placeholder="เช่น ลืมไว้ที่โรงเรียน / เสีย 1 ตัว" />}
      {err && <div className="errline" role="alert">{err}</div>}
      <SaveBar
        summary={miss ? <><b style={{ color: '#D33A2C' }}>กลับไม่ครบ · ขาด {miss} ชิ้น</b>ของที่ขาดจะไม่ถูกบวกกลับเข้าสต็อก</> : <><b>ครบทุกอย่าง</b>ของจะกลับเข้าสต็อกสำนักงานทันที</>}
        label={miss ? 'บันทึก (ไม่ครบ)' : 'หุ่นกลับครบ'}
        onSave={save}
        disabled={!online}
        busy={busy}
      />
    </>
  )
}
