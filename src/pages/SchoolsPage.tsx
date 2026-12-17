// รายชื่อโรงเรียน + หน้าโรงเรียน 1 แห่ง + หุ่น 1 ชนิดของโรงเรียน
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/context'
import { useData } from '../state/data'
import { useOnline, usePageHead, useToast } from '../state/ui'
import { supabase } from '../lib/supabase'
import { errMsg } from '../lib/errors'
import { dayLabel, fullWhen, fmt, hhmm } from '../lib/format'
import { groupItems } from '../lib/kit'
import type { School } from '../lib/types'
import { RobotImg, Svg } from '../components/Icon'
import { GroupDetail } from './StockPage'

const QKEY = 'sr.schoolq'

function EduLine() {
  const d = useData()
  const { role } = useAuth()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const sync = async () => {
    if (!supabase) return
    setBusy(true)
    try {
      const { data, error } = await supabase.functions.invoke('sync-directory', { body: {} })
      if (error) {
        let msg = 'ดึงข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง'
        try {
          const body = await (error as { context?: Response }).context?.json()
          if (body?.error) msg = body.error
        } catch { /* ใช้ข้อความทั่วไป */ }
        toast(msg)
      } else {
        await d.reload()
        const n = (data as { school_count?: number } | null)?.school_count
        toast(n ? `อัปเดตแล้ว · ${fmt(n)} โรงเรียน` : 'อัปเดตข้อมูลจาก edu แล้ว')
      }
    } catch (e) {
      toast(errMsg(e, 'ดึงข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง'))
    }
    setBusy(false)
  }
  return (
    <div className="edu">
      <div className="t">
        รายชื่อโรงเรียนและจำนวนนักเรียนจาก edu
        <br />
        อัปเดตล่าสุด <b>{d.lastSync ? `${dayLabel(d.lastSync)} ${hhmm(d.lastSync)} น.` : '—'}</b>
      </div>
      {role !== 'viewer' && (
        <button type="button" id="sync" className={busy ? 'busy' : ''} disabled={busy || !online} onClick={sync}>
          <Svg name="sync" />
          {busy ? 'กำลังดึง…' : 'ดึงล่าสุด'}
        </button>
      )}
    </div>
  )
}

export const robotsOfSchool = (d: ReturnType<typeof useData>, s: School) =>
  d.groups.map((g) => {
    const { robots } = groupItems(d.items, d.lines, g.key)
    return { g, robots, n: robots.reduce((a, r) => a + d.schoolQty(s.id, r.id), 0) }
  })

export default function SchoolsPage() {
  usePageHead('โรงเรียน', { offices: 'all' })
  const d = useData()
  const nav = useNavigate()
  const [q, setQ] = useState(() => sessionStorage.getItem(QKEY) ?? '')
  const [filter, setFilter] = useState<'all' | 'unknown'>('all')
  const office = d.office
  const inOffice = useMemo(
    () => d.schools.filter((s) => s.active && (office === 'all' || s.office_id === office)),
    [d.schools, office],
  )
  const unknown = inOffice.filter((s) => !s.robots_recorded_at).length
  const term = q.trim()
  const list = inOffice.filter((s) => (!term || s.name.includes(term)) && (filter === 'all' || !s.robots_recorded_at))

  const row = (s: School) => {
    const known = !!s.robots_recorded_at
    const per = robotsOfSchool(d, s)
    const n = per.reduce((a, x) => a + x.n, 0)
    const types = per.filter((x) => x.n > 0).map((x) => x.g.name).join(' · ') || 'ไม่มีหุ่น'
    return (
      <li key={s.id}>
        <button className="row" type="button" onClick={() => nav(`/school/${s.id}`)}>
          <div className="t">
            <b>{s.name}</b>
            <span>{known ? types : <span className="unk">ยังไม่ได้บันทึกหุ่น</span>}</span>
          </div>
          {known ? (
            <div className="n">
              {fmt(n)}
              <small>ตัว</small>
            </div>
          ) : (
            <div className="n" style={{ color: '#C4C7CC' }}>
              –
            </div>
          )}
          <div className="arrow">›</div>
        </button>
      </li>
    )
  }

  return (
    <>
      <input
        className="search"
        type="search"
        placeholder="ค้นหาชื่อโรงเรียน"
        aria-label="ค้นหาชื่อโรงเรียน"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          sessionStorage.setItem(QKEY, e.target.value)
        }}
      />
      <EduLine />
      <div className="fchips" id="sf">
        <button type="button" aria-pressed={filter === 'all'} className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
          ทั้งหมด {fmt(inOffice.length)}
        </button>
        <button
          type="button"
          aria-pressed={filter === 'unknown'}
          className={`${filter === 'unknown' ? 'on' : ''} ${unknown ? 'warn' : ''}`}
          onClick={() => setFilter('unknown')}
        >
          ยังไม่ได้บันทึกหุ่น {fmt(unknown)}
        </button>
      </div>
      {!list.length ? (
        <div className="empty">{filter === 'unknown' && !term ? 'บันทึกครบทุกโรงเรียนแล้ว ✓' : 'ไม่พบโรงเรียน'}</div>
      ) : office === 'all' ? (
        d.activeOffices.map((o) => {
          const g = list.filter((s) => s.office_id === o.id)
          if (!g.length) return null
          return (
            <div key={o.id}>
              <div className="office-h">{o.name}</div>
              <ul className="list">{g.map(row)}</ul>
            </div>
          )
        })
      ) : (
        <ul className="list">{list.map(row)}</ul>
      )}
    </>
  )
}

export function SchoolPage() {
  usePageHead('โรงเรียน', { back: true })
  const { id = '' } = useParams()
  const d = useData()
  const { canEditOffice } = useAuth()
  const nav = useNavigate()
  const s = d.schoolById.get(id)
  if (!s) return <div className="empty">ไม่พบโรงเรียน</div>
  const canEdit = !!s.office_id && canEditOffice(s.office_id)
  const head = (
    <section className="school-h">
      <h2>{s.name}</h2>
      <p>
        {d.officeName(s.office_id)} · นักเรียน {fmt(s.student_count)} คน
      </p>
    </section>
  )
  if (!s.robots_recorded_at) {
    return (
      <>
        {head}
        <div className="unknown-box">
          <div className="q-ico">?</div>
          <b>ยังไม่ได้บันทึกว่าโรงเรียนนี้มีหุ่นอะไร</b>
          <span>{s.robot_types.length ? `edu บอกว่าเคยทดสอบ ${s.robot_types.join(', ')}` : 'ยังไม่มีข้อมูลหุ่นจาก edu'}</span>
          {canEdit ? (
            <button className="btn main" type="button" onClick={() => nav(`/schooledit/${s.id}`)}>
              บันทึกหุ่นของโรงเรียน
            </button>
          ) : (
            <small style={{ color: 'var(--muted)' }}>เจ้าหน้าที่ของสำนักงานนี้หรือแอดมินเป็นคนบันทึก</small>
          )}
        </div>
      </>
    )
  }
  const per = robotsOfSchool(d, s)
  const n = per.reduce((a, x) => a + x.n, 0)
  return (
    <>
      {head}
      <section className="hero" style={{ paddingTop: 12 }}>
        <div className="label">หุ่นที่โรงเรียนมี</div>
        <div className="big">
          {fmt(n)}
          <small>ตัว</small>
        </div>
        <div className="lastby" style={{ padding: 0 }}>
          อัปเดตล่าสุด {fullWhen(s.robots_recorded_at)} โดย {d.personName(s.robots_recorded_by)}
        </div>
        {canEdit && (
          <button className="upd" type="button" onClick={() => nav(`/schooledit/${s.id}`)}>
            <Svg name="edit" />
            อัปเดตหุ่นโรงเรียน
          </button>
        )}
      </section>
      <section className="lines">
        {per.map(({ g, robots, n: q }) => {
          const sub = robots.length > 1 && q ? robots.filter((r) => d.schoolQty(s.id, r.id)).map((r) => `${r.name.replace(/^หุ่น(แบบ)?/, '')} ${d.schoolQty(s.id, r.id)}`).join(' · ') : ''
          return (
            <button key={g.key} type="button" className="line tap" style={q ? undefined : { opacity: 0.35 }} onClick={() => nav(`/school/${s.id}/${g.key}`)}>
              <RobotImg img={g.img} />
              <div className="nm">
                {g.name}
                {sub && <span>{sub}</span>}
              </div>
              <div className="q">
                {fmt(q)}
                <small>ตัว</small>
              </div>
              <div className="arrow">›</div>
            </button>
          )
        })}
      </section>
    </>
  )
}

export function SchoolGroupPage() {
  usePageHead('อุปกรณ์ของโรงเรียน', { back: true })
  const { id = '', group = '' } = useParams()
  const d = useData()
  const s = d.schoolById.get(id)
  if (!s || !d.groupByKey.has(group)) return <div className="empty">ไม่พบข้อมูล</div>
  return <GroupDetail group={group} title={s.name} qty={(item) => d.schoolQty(s.id, item)} />
}
