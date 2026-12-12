// อัปเดตหุ่นโรงเรียน (+ ให้ของจากสต็อกสำนักงาน เมื่อเปิดสวิตช์)
import { useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/context'
import { useData } from '../state/data'
import { useDirty, useOnline, usePageHead, useToast } from '../state/ui'
import { rpc } from '../lib/errors'
import { fmt } from '../lib/format'
import { fillAccessories, groupItems } from '../lib/kit'
import type { Item } from '../lib/types'
import { RobotImg } from '../components/Icon'
import { AdjRow, NoteField, SaveBar } from '../components/parts'

export default function SchoolEditPage() {
  usePageHead('อัปเดตหุ่นโรงเรียน', { back: true })
  const { id = '' } = useParams()
  const d = useData()
  const { canEditOffice } = useAuth()
  const s = d.schoolById.get(id)
  if (!s) return <div className="empty">ไม่พบโรงเรียน</div>
  if (!s.office_id || !canEditOffice(s.office_id)) {
    return <div className="empty">บัญชีนี้บันทึกหุ่นของโรงเรียนนี้ไม่ได้ (บันทึกได้เฉพาะโรงเรียนในสำนักงานที่ดูแล)</div>
  }
  return <SchoolEditForm key={s.id + (s.robots_recorded_at ?? '')} schoolId={s.id} />
}

function SchoolEditForm({ schoolId }: { schoolId: string }) {
  const d = useData()
  const { isAdmin } = useAuth()
  const toast = useToast()
  const online = useOnline()
  const nav = useNavigate()
  const loc = useLocation()
  const returnTo = (loc.state as { returnTo?: string } | null)?.returnTo
  const s = d.schoolById.get(schoolId)!
  const office = s.office_id!
  const known = !!s.robots_recorded_at
  const groups = useMemo(() => d.groups.map((g) => ({ g, ...groupItems(d.items, d.lines, g.key) })), [d.groups, d.items, d.lines])
  const all: Item[] = groups.flatMap((x) => [...x.robots, ...x.acc])
  const cur = (itemId: string) => d.schoolQty(s.id, itemId)
  const avail = (itemId: string) => d.officeQty(office, itemId)

  const [vals, setVals] = useState<Record<string, number | ''>>(() =>
    Object.fromEntries(all.map((i) => [i.id, known ? cur(i.id) : ''])),
  )
  const [giveOn, setGiveOn] = useState(known) // บันทึกแล้ว: เพิ่มขึ้น = มักเป็นการให้ของ · ครั้งแรก: มักจดของที่มีอยู่
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const num = (v: number | '' | undefined) => (v === '' || v === undefined ? 0 : v)
  const up = (i: Item) => num(vals[i.id]) - cur(i.id)

  /** ให้ของ: เติมอุปกรณ์ตามจำนวนหุ่นที่เพิ่ม (ตามชุดในตั้งค่า) ไม่เติมทับบรรทัดที่แก้เอง */
  const autofill = (next: Record<string, number | ''>, on: boolean, skip: Set<string>) => {
    const out = { ...next }
    for (const x of groups) {
      const robots = Object.fromEntries(x.robots.map((r) => [r.id, Math.max(0, num(next[r.id]) - cur(r.id))]))
      const add = fillAccessories({ group: x.g.key, items: d.items, lines: d.lines, robots, avail, skip })
      for (const [k, v] of Object.entries(add)) {
        const base = cur(k)
        const nv = on ? base + v : base
        out[k] = known || nv ? nv : ''
      }
    }
    return out
  }

  const setRobot = (id: string, v: number | '') => {
    setVals((s0) => (giveOn ? autofill({ ...s0, [id]: v }, true, touched) : { ...s0, [id]: v }))
  }
  const setAcc = (id: string, v: number | '') => {
    setTouched((t) => new Set(t).add(id))
    setVals((s0) => ({ ...s0, [id]: v }))
  }
  const toggleGive = (on: boolean) => {
    setGiveOn(on)
    setVals((s0) => autofill(s0, on, touched))
  }

  const changed = all.filter((i) => (known ? num(vals[i.id]) !== cur(i.id) : vals[i.id] !== '' && num(vals[i.id]) !== cur(i.id)))
  const ups = all.filter((i) => up(i) > 0)
  useDirty(changed.length > 0 && !busy)
  const giving = giveOn && ups.length > 0
  const short = giving ? ups.filter((i) => up(i) > avail(i.id)) : []

  const goKit = (group: string) => {
    if (changed.length && !window.confirm('ตัวเลขที่กรอกไว้ยังไม่ได้บันทึก ออกจากหน้านี้เลยไหม?')) return
    setTimeout(() => nav(`/settings/items/${group}`), 0)
  }

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await rpc('school_update', {
        p_school: s.id,
        p_lines: changed.map((i) => ({ item: i.id, qty: num(vals[i.id]), before: cur(i.id) })),
        p_give: giving,
        p_note: note,
      })
      await d.reload()
      toast(giving ? `ให้โรงเรียนแล้ว · ตัดสต็อก${d.officeName(office)}` : known ? 'บันทึกการแก้แล้ว' : 'บันทึกหุ่นของโรงเรียนแล้ว')
      nav(returnTo || `/school/${s.id}`, { replace: true })
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <section className="school-h">
        <h2>{s.name}</h2>
        <p>{d.officeName(office)}</p>
      </section>
      {!known && s.robot_types.length > 0 && (
        <div className="tip">
          ข้อมูลจาก edu: เคยทดสอบ <b>{s.robot_types.join(', ')}</b>
          <br />
          <small>ใช้เป็นตัวช่วยจำเท่านั้น จำนวนต้องกรอกเอง</small>
        </div>
      )}
      <p className="hint" style={{ textAlign: 'left', padding: '12px 0 0' }}>
        กรอกจำนวนหุ่นที่โรงเรียนมี ชนิดที่ไม่มีเว้นว่างไว้
      </p>
      {groups.map(({ g, robots, acc }) => (
        <div className="sgroup" key={g.key}>
          <div className="sg-h">
            <RobotImg img={g.img} />
            <b>{g.name}</b>
          </div>
          {robots.map((i) => (
            <AdjRow key={i.id} label={`${i.name} (${g.name})`} icon="robot" name={i.name} unit={i.unit} cur={cur(i.id)} known={known} value={vals[i.id]} onChange={(v) => setRobot(i.id, v)} />
          ))}
          <details open={acc.some((i) => cur(i.id) > 0)}>
            <summary>
              อุปกรณ์ของ {g.name} <small>(ไม่บังคับ)</small>
            </summary>
            {acc.map((i) => (
              <AdjRow key={i.id} label={`${i.name} (${g.name})`} icon={i.icon} name={i.name} unit={i.unit} cur={cur(i.id)} known={known} value={vals[i.id]} onChange={(v) => setAcc(i.id, v)} />
            ))}
            <p className="missing">
              ไม่มีอุปกรณ์ที่ต้องการ?{' '}
              {isAdmin ? (
                <button type="button" className="link" onClick={() => goKit(g.key)}>
                  เพิ่มที่ตั้งค่า ›
                </button>
              ) : (
                'แจ้งแอดมินให้เพิ่มในหน้าตั้งค่า'
              )}
            </p>
          </details>
        </div>
      ))}

      {ups.length > 0 && (
        <div className="givebox">
          <label className="switch" style={{ margin: 0 }}>
            <span>
              <b>เอาของมาจากสต็อก{d.officeName(office)}</b>
              <br />
              <small>เปิด = ให้ของโรงเรียน (ตัดสต็อกด้วย) · ปิด = แค่แก้ตัวเลขให้ตรง</small>
            </span>
            <input type="checkbox" checked={giveOn} onChange={(e) => toggleGive(e.target.checked)} />
          </label>
          {giveOn && (
            <>
              <div className="give-list">
                {ups.map((i) => (
                  <div key={i.id} className={up(i) > avail(i.id) ? 'bad' : ''}>
                    <span>{i.name}</span>
                    <b>−{fmt(up(i))}</b>
                    <small>สำนักงานมี {fmt(avail(i.id))}</small>
                  </div>
                ))}
              </div>
              {short.length > 0 && (
                <p className="give-warn">สำนักงานมีของไม่พอ {short.length} รายการ · ลดจำนวน หรือปิดสวิตช์ถ้าแค่แก้ตัวเลข</p>
              )}
            </>
          )}
        </div>
      )}
      <NoteField value={note} onChange={setNote} placeholder="เช่น ให้ 10 ชุด ปีการศึกษา 2569" />
      {err && <div className="errline" role="alert">{err}</div>}
      <SaveBar
        summary={
          changed.length ? (
            <>
              <b>{giving ? 'ให้โรงเรียน · ตัดสต็อกสำนักงานด้วย' : known ? `แก้ ${changed.length} บรรทัด` : `กรอกแล้ว ${changed.length} บรรทัด`}</b>
              บันทึกในชื่อของคุณ
            </>
          ) : known ? (
            'ยังไม่ได้แก้ตัวเลข'
          ) : (
            'ยังไม่ได้กรอก (บันทึกได้เลยถ้าโรงเรียนไม่มีหุ่น)'
          )
        }
        label="บันทึก"
        onSave={save}
        disabled={(known && !changed.length) || short.length > 0 || !online}
        busy={busy}
      />
    </>
  )
}
