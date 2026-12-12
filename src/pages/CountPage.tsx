// อัปเดตสต็อก: แก้ตัวเลขเป็นจำนวนที่มีจริง (แทน ตรวจนับ / ได้ของใหม่ / ของเสีย)
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/context'
import { useData } from '../state/data'
import { useDirty, useOnline, usePageHead, useToast, useUi } from '../state/ui'
import { supabase } from '../lib/supabase'
import { rpc } from '../lib/errors'
import { dayLabel } from '../lib/format'
import { groupItems } from '../lib/kit'
import { AdjRow, GroupPick, NoteField, SaveBar } from '../components/parts'

export function NeedOffice({ what }: { what: string }) {
  return (
    <div className="empty" style={{ paddingTop: 32 }}>
      เลือกสำนักงานที่จะ{what}
      <br />
      จากช่องสำนักงานด้านบน ↑
    </div>
  )
}

export default function CountPage() {
  usePageHead('อัปเดตสต็อก', { back: true, offices: 'edit' })
  const { group } = useParams()
  const d = useData()
  const { canEditOffice } = useAuth()
  const { confirmLeave } = useUi()
  const nav = useNavigate()
  const office = d.office
  if (office === 'all' || !canEditOffice(office)) return <NeedOffice what="อัปเดตสต็อก" />
  return (
    <>
      <div className="group" style={{ paddingTop: 4 }}>
        หุ่นชนิดไหน
      </div>
      <GroupPick groups={d.groups} value={group ?? null} onPick={(k) => k !== group && confirmLeave() && nav(`/count/${k}`, { replace: true })} />
      {!group || !d.groupByKey.has(group) ? (
        <p className="hint">เลือกชนิดหุ่น แล้วแก้ตัวเลขเป็นจำนวนที่มีจริงตอนนี้</p>
      ) : (
        <CountForm key={`${office}|${group}`} office={office} group={group} />
      )}
    </>
  )
}

function CountForm({ office, group }: { office: string; group: string }) {
  const d = useData()
  const toast = useToast()
  const online = useOnline()
  const nav = useNavigate()
  const { robots, acc } = groupItems(d.items, d.lines, group)
  const rows = [...robots, ...acc]
  const [vals, setVals] = useState<Record<string, number | ''>>(() =>
    Object.fromEntries(rows.map((i) => [i.id, d.officeQty(office, i.id)])),
  )
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [last, setLast] = useState<{ at: string; by: string } | null>(null)

  useEffect(() => {
    let alive = true
    supabase
      ?.from('logs')
      .select('created_at, created_by')
      .eq('kind', 'count')
      .eq('office_id', office)
      .eq('group_key', group)
      .is('cancelled_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        const r = data?.[0] as { created_at: string; created_by: string } | undefined
        if (alive && r) setLast({ at: r.created_at, by: r.created_by })
      })
    return () => {
      alive = false
    }
  }, [office, group])

  const num = (v: number | '') => (v === '' ? 0 : v)
  const changed = rows.filter((i) => num(vals[i.id]) !== d.officeQty(office, i.id))
  useDirty(changed.length > 0 && !busy)

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await rpc('stock_update', {
        p_office: office,
        p_lines: changed.map((i) => ({ item: i.id, qty: num(vals[i.id]), before: d.officeQty(office, i.id) })),
        p_note: note,
      })
      await d.reload()
      toast(`บันทึกแล้ว ${changed.length} บรรทัด`)
      nav(`/office/${group}`, { replace: true })
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      {last && (
        <p className="lastby">
          แก้ล่าสุด {dayLabel(last.at)} โดย {d.personName(last.by)}
        </p>
      )}
      <div className="group">แก้เป็นจำนวนที่มีจริงตอนนี้ · กด ＋/− หรือพิมพ์เลข</div>
      <section>
        {rows.map((i) => (
          <AdjRow
            key={i.id}
            icon={i.icon}
            name={i.name}
            unit={i.unit}
            cur={d.officeQty(office, i.id)}
            value={vals[i.id]}
            onChange={(v) => setVals((s) => ({ ...s, [i.id]: v }))}
          />
        ))}
      </section>
      <NoteField value={note} onChange={setNote} placeholder="เช่น ซื้อล็อตใหม่ / เสีย 2 ตัว / หาย 1 เส้น" />
      {err && <div className="errline" role="alert">{err}</div>}
      <SaveBar
        summary={changed.length ? <><b>แก้ {changed.length} บรรทัด</b>บันทึกในชื่อของคุณ</> : 'ยังไม่ได้แก้ตัวเลข'}
        label="บันทึก"
        onSave={save}
        disabled={!changed.length || !online}
        busy={busy}
      />
    </>
  )
}
