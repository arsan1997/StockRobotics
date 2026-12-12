// โอนของให้สำนักงานอื่น (เข้าปลายทางทันที)
import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/context'
import { useData } from '../state/data'
import { useDirty, useOnline, usePageHead, useToast, useUi } from '../state/ui'
import { rpc } from '../lib/errors'
import { fmt, shortOffice } from '../lib/format'
import { fillAccessories, groupItems } from '../lib/kit'
import { GroupPick, NoteField, QtyRow, SaveBar } from '../components/parts'
import { NeedOffice } from './CountPage'

export default function MovePage() {
  usePageHead('โอนของ', { back: true, offices: 'edit' })
  const { group } = useParams()
  const d = useData()
  const { canEditOffice } = useAuth()
  const nav = useNavigate()
  const [to, setTo] = useState<string | null>(null)
  const { confirmLeave } = useUi()
  const office = d.office
  if (office === 'all' || !canEditOffice(office)) return <NeedOffice what="ส่งของออก" />
  const dest = to && to !== office ? to : null
  const robotsIn = (g: string) => groupItems(d.items, d.lines, g).robots.reduce((a, r) => a + d.officeQty(office, r.id), 0)

  return (
    <>
      <div className="route">
        <div>
          <small>ส่งจาก</small>
          <b>{shortOffice(d.officeName(office))}</b>
        </div>
        <i>→</i>
        <div>
          <small>ไปที่</small>
          <b className={dest ? '' : 'none'}>{dest ? shortOffice(d.officeName(dest)) : 'เลือกด้านล่าง'}</b>
        </div>
      </div>
      <div className="group" style={{ paddingTop: 12 }}>
        โอนไปสำนักงานไหน
      </div>
      <div className="pick" role="radiogroup" aria-label="สำนักงานปลายทาง">
        {d.activeOffices
          .filter((o) => o.id !== office)
          .map((o) => (
            <label key={o.id}>
              <input type="radio" name="to" value={o.id} checked={o.id === dest} onChange={() => setTo(o.id)} />
              <span>{shortOffice(o.name)}</span>
            </label>
          ))}
      </div>
      <div className="group" style={{ paddingTop: 18 }}>
        โอนหุ่นชนิดไหน
      </div>
      <GroupPick
        groups={d.groups}
        value={group ?? null}
        onPick={(k) => k !== group && confirmLeave() && nav(`/move/${k}`, { replace: true })}
        note={(g) => `มี ${fmt(robotsIn(g.key))}`}
      />
      {!group || !d.groupByKey.has(group) ? (
        <p className="hint">เลือกชนิดหุ่นก่อน แล้วกรอกจำนวนที่โอน</p>
      ) : (
        <MoveForm key={`${office}|${group}`} office={office} group={group} dest={dest} />
      )}
    </>
  )
}

function MoveForm({ office, group, dest }: { office: string; group: string; dest: string | null }) {
  const d = useData()
  const toast = useToast()
  const online = useOnline()
  const nav = useNavigate()
  const { robots, acc } = groupItems(d.items, d.lines, group)
  const [vals, setVals] = useState<Record<string, number | ''>>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const avail = (id: string) => d.officeQty(office, id)
  const num = (id: string) => (vals[id] === '' || vals[id] === undefined ? 0 : (vals[id] as number))
  const bad = [...robots, ...acc].filter((i) => num(i.id) > avail(i.id))
  const nRobots = robots.reduce((a, r) => a + num(r.id), 0)
  const nAcc = acc.reduce((a, r) => a + num(r.id), 0)
  useDirty(nRobots + nAcc > 0 && !busy)

  const fill = () => {
    if (!nRobots) {
      toast('กรอกจำนวนหุ่นก่อน')
      return
    }
    const f = fillAccessories({
      // โอนของ: ใส่เฉพาะของที่คิดต่อหุ่น (ของต่อครั้ง เช่น ถ่านสำรอง ให้กรอกเอง)
      group, items: d.items, lines: d.lines.filter((l) => l.mode === 'robot'),
      robots: Object.fromEntries(robots.map((r) => [r.id, num(r.id)])),
      avail,
    })
    setVals((s) => ({ ...s, ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v || ''])) }))
  }

  const save = async () => {
    if (!dest) return
    setBusy(true)
    setErr(null)
    try {
      await rpc('stock_move', {
        p_from: office,
        p_to: dest,
        p_lines: [...robots, ...acc].filter((i) => num(i.id) > 0).map((i) => ({ item: i.id, qty: num(i.id) })),
        p_note: note,
      })
      await d.reload()
      toast(`โอนไป${d.officeName(dest)}แล้ว`)
      nav('/history', { replace: true })
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  const row = (i: (typeof robots)[number]) => (
    <QtyRow
      key={i.id}
      icon={i.icon}
      name={i.name}
      sub={`มีที่สำนักงาน ${fmt(avail(i.id))} ${i.unit}`}
      value={vals[i.id] ?? ''}
      onChange={(v) => setVals((s) => ({ ...s, [i.id]: v }))}
      disabled={!avail(i.id)}
      bad={num(i.id) > avail(i.id)}
    />
  )
  const parts = [nRobots ? `หุ่น ${fmt(nRobots)} ตัว` : '', nAcc ? `อุปกรณ์ ${fmt(nAcc)} ชิ้น` : ''].filter(Boolean)
  let summary: ReactNode
  if (!dest) summary = <b style={{ color: 'var(--orange)' }}>ยังไม่ได้เลือกสำนักงานปลายทาง</b>
  else if (bad.length) summary = <><b style={{ color: '#D33A2C' }}>กรอกเกินที่มี {bad.length} บรรทัด</b>แก้ตัวเลขสีแดงก่อน</>
  else if (!parts.length) summary = 'ยังไม่ได้กรอกจำนวน'
  else summary = <><b>{shortOffice(d.officeName(office))} → {shortOffice(d.officeName(dest))}</b>{parts.join(' · ')}</>

  return (
    <>
      <div className="group">หุ่นที่โอน</div>
      <section>{robots.map(row)}</section>
      <div className="group" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        อุปกรณ์ที่โอน
        <button type="button" className="link" onClick={fill}>
          ใส่ตามจำนวนหุ่น
        </button>
      </div>
      <section>{acc.map(row)}</section>
      <NoteField value={note} onChange={setNote} placeholder="เช่น ให้ยืมไปใช้ช่วงสอบ" />
      {err && <div className="errline" role="alert">{err}</div>}
      <SaveBar summary={summary} label="โอนของ" onSave={save} disabled={!dest || !parts.length || bad.length > 0 || !online} busy={busy} />
    </>
  )
}
