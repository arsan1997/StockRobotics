import { useState, type FormEvent } from 'react'
import { Icon } from '../../components/Icon'
import { useModalDialog } from '../../components/useModalDialog'
import { returnLines } from '../../lib/tripPlan'
import { tripDepart, tripReturn, type Item, type Trip } from './data'

const closedBy = (v: 'any' | 'closerequest') => ({ closedby: v }) as Record<string, string>
const num = (n: number) => n.toLocaleString('th-TH')

function BigStep({ value, label, min = 0, onChange, id }: { value: number; label: string; min?: number; onChange: (v: number) => void; id?: string }) {
  return (
    <div className="stepper stepper-lg">
      <button type="button" aria-label={`ลด ${label}`} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <input
        id={id}
        name={id}
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        aria-label={label}
        value={String(value)}
        onChange={(e) => onChange(Math.max(min, parseInt(e.target.value.replace(/\D/g, '').slice(0, 6), 10) || 0))}
      />
      <button type="button" aria-label={`เพิ่ม ${label}`} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  )
}

function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <div className="alert alert-danger" role="alert" style={{ marginBottom: 10 }}>
      <Icon name="alert" />
      <div className="grow">
        <strong>บันทึกไม่สำเร็จ</strong> — {text}
      </div>
    </div>
  )
}

function Busy({ busy, text }: { busy: boolean; text: string }) {
  return busy ? (
    <>
      <span className="spinner" aria-hidden="true" /> กำลังบันทึก…
    </>
  ) : (
    <>{text}</>
  )
}

/* ================= เช็กของ / ออกเดินทาง ================= */
export function DepartDialog({
  trip,
  officeName,
  items,
  onDone,
  onClosed,
}: {
  trip: Trip
  officeName: string
  items: Item[]
  onDone: () => void
  onClosed: () => void
}) {
  const { ref, close } = useModalDialog(onClosed)
  const plan = trip.test_trip_items.filter((r) => r.planned > 0)
  const [rows, setRows] = useState(() => plan.map((r) => ({ item_id: r.item_id, on: false, qty: r.planned })))
  const [extras, setExtras] = useState<{ item_id: string; qty: number }[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const on = rows.filter((r) => r.on)
  const taken = new Map<string, number>()
  for (const r of on) if (r.qty > 0) taken.set(r.item_id, (taken.get(r.item_id) ?? 0) + r.qty)
  for (const x of extras) if (x.item_id && x.qty > 0) taken.set(x.item_id, (taken.get(x.item_id) ?? 0) + x.qty)
  const extraIds = (trip.plan.extras ?? []).map((x) => x.item_id)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || taken.size === 0) return
    setBusy(true)
    setErr(null)
    const r = await tripDepart(
      trip.id,
      [...taken].map(([item_id, qty]) => ({ item_id, qty })),
    )
    setBusy(false)
    if (!r.ok) return setErr(r.message)
    onDone()
    close()
  }

  return (
    <dialog ref={ref} className="dlg wide" aria-labelledby="out-title" onCancel={(e) => busy && e.preventDefault()} {...closedBy('closerequest')}>
      <div className="dlg-head">
        <h1 id="out-title">พาไปจริง</h1>
      </div>
      <form onSubmit={onSubmit}>
        <div className="dlg-body">
          <p style={{ fontWeight: 600 }}>
            {trip.schools?.name} · ออกจาก{officeName}
          </p>
          <p className="small muted" style={{ marginBottom: 10 }}>
            ติ๊กของที่ยกขึ้นรถแล้ว · จำนวนใส่ไว้ตามที่คำนวณตอนนัด แก้ได้ถ้าพาไปไม่เท่า
          </p>
          <div className="alert alert-warn" style={{ marginBottom: 10 }}>
            <Icon name="alert" />
            <div>
              <strong>เมื่อกดแล้ว จะตัดจากสต็อกสำนักงานทันที</strong> (ย้ายไปเป็น "ไปทดสอบอยู่") — ตอนกลับค่อยกด "หุ่นกลับครบ" หรือ "ไม่ครบ"
            </div>
          </div>
          <ErrorBox text={err} />
          <div className="check-list">
            {rows.map((r, k) => {
              const p = plan[k]
              const name = p.items?.name ?? 'รายการที่ไม่พบ'
              const diff = r.qty === p.planned ? '' : r.qty < p.planned ? `น้อยกว่าที่คำนวณ ${p.planned - r.qty}` : `มากกว่าที่คำนวณ ${r.qty - p.planned}`
              return (
                <div className={`check-row${r.on ? ' is-done' : ''}`} key={r.item_id}>
                  <label className="check-tick">
                    <input
                      type="checkbox"
                      name={`out-${r.item_id}`}
                      checked={r.on}
                      aria-label={`ยกขึ้นรถแล้ว ${name}`}
                      onChange={(e) => setRows((all) => all.map((x, i) => (i === k ? { ...x, on: e.target.checked } : x)))}
                    />
                    <span>
                      <strong>{name}</strong>
                      <span className="xs muted">
                        {extraIds.includes(r.item_id) ? 'เพิ่มเอง ' : 'คำนวณไว้ '}
                        {num(p.planned)} {p.items?.unit}
                      </span>
                      {diff && <span className="xs n-warn"> {diff}</span>}
                    </span>
                  </label>
                  <BigStep
                    id={`out-q-${r.item_id}`}
                    value={r.qty}
                    label={`จำนวนที่พาไปจริง ${name}`}
                    onChange={(v) => setRows((all) => all.map((x, i) => (i === k ? { ...x, qty: v } : x)))}
                  />
                </div>
              )
            })}
            {extras.map((x, k) => (
              <div className="check-row is-done" key={`x${k}`}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: '1 1 220px', flexWrap: 'wrap' }}>
                  <select
                    className="input"
                    name={`out-extra-${k}`}
                    aria-label={`อุปกรณ์อื่น แถว ${k + 1}`}
                    value={x.item_id}
                    style={{ flex: '1 1 180px', width: 'auto' }}
                    onChange={(e) => setExtras((all) => all.map((y, i) => (i === k ? { ...y, item_id: e.target.value } : y)))}
                  >
                    <option value="">— เลือกอุปกรณ์ —</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn btn-ghost icon-btn"
                    type="button"
                    aria-label={`ลบแถวอุปกรณ์อื่น ${k + 1}`}
                    style={{ color: 'var(--danger-fg)' }}
                    onClick={() => setExtras((all) => all.filter((_, i) => i !== k))}
                  >
                    <Icon name="x" />
                  </button>
                </div>
                <BigStep
                  id={`out-extra-q-${k}`}
                  value={x.qty}
                  label={`จำนวนอุปกรณ์อื่น แถว ${k + 1}`}
                  onChange={(v) => setExtras((all) => all.map((y, i) => (i === k ? { ...y, qty: v } : y)))}
                />
              </div>
            ))}
          </div>
          <button className="btn btn-sm" type="button" style={{ marginTop: 10 }} onClick={() => setExtras((all) => [...all, { item_id: '', qty: 1 }])}>
            <Icon name="plus" />
            เพิ่มอุปกรณ์อื่น
          </button>
        </div>
        <div className="dlg-foot" style={{ justifyContent: 'space-between' }}>
          <span className="small" role="status">
            ติ๊กแล้ว{' '}
            <strong>
              {on.length}/{rows.length}
            </strong>
          </span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button className="btn" type="button" onClick={close} disabled={busy}>
              ยังไม่ออก
            </button>
            <button className="btn btn-primary" type="submit" disabled={busy || taken.size === 0}>
              <Busy busy={busy} text="ออกไปทดสอบแล้ว" />
            </button>
          </span>
        </div>
      </form>
    </dialog>
  )
}

const takenOf = (trip: Trip) => trip.test_trip_items.filter((r) => (r.taken ?? 0) > 0).map((r) => ({ ...r, taken: r.taken ?? 0 }))

/* ================= หุ่นกลับครบ ================= */
export function ReturnOkDialog({ trip, officeName, onDone, onClosed }: { trip: Trip; officeName: string; onDone: () => void; onClosed: () => void }) {
  const { ref, close, onBackdropClick } = useModalDialog(onClosed)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const rows = takenOf(trip)
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setErr(null)
    const r = await tripReturn(
      trip.id,
      rows.map((x) => ({ item_id: x.item_id, good: x.taken, broken: 0, lost: 0 })),
      null,
    )
    setBusy(false)
    if (!r.ok) return setErr(r.message)
    onDone()
    close()
  }
  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="ok-title"
      onClick={(e) => !busy && onBackdropClick(e)}
      onCancel={(e) => busy && e.preventDefault()}
      {...closedBy('any')}
    >
      <div className="dlg-head">
        <h1 id="ok-title">หุ่นกลับครบ?</h1>
      </div>
      <form onSubmit={onSubmit}>
        <div className="dlg-body">
          <p style={{ fontWeight: 600, marginBottom: 6 }}>
            {trip.schools?.name} → {officeName}
          </p>
          <p className="small muted" style={{ marginBottom: 8 }}>
            ของทั้งหมดที่พาไปจะถูก <strong>บวกกลับเข้าสต็อกสำนักงาน</strong>:
          </p>
          <ErrorBox text={err} />
          <ul className="list" style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius)' }}>
            {rows.map((x) => (
              <li key={x.item_id}>
                <span className="grow">{x.items?.name}</span>
                <strong className="n-ok">
                  +{num(x.taken)} {x.items?.unit}
                </strong>
              </li>
            ))}
          </ul>
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} disabled={busy} data-autofocus>
            ยกเลิก
          </button>
          <button className="btn btn-ok" type="submit" disabled={busy}>
            <Busy busy={busy} text="ยืนยัน หุ่นกลับครบ" />
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ================= กลับไม่ครบ ================= */
export function ReturnPartialDialog({ trip, officeName, onDone, onClosed }: { trip: Trip; officeName: string; onDone: () => void; onClosed: () => void }) {
  const { ref, close } = useModalDialog(onClosed)
  const rows = takenOf(trip)
  const [vals, setVals] = useState<Record<string, { broken: number; lost: number }>>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const { lines, bad } = returnLines(rows, vals)
  const set = (id: string, k: 'broken' | 'lost', v: number) =>
    setVals((all) => {
      const cur = all[id] ?? { broken: 0, lost: 0 }
      return { ...all, [id]: { ...cur, [k]: v } }
    })

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (bad.length) return setErr('เสีย + หาย มากกว่าที่พาไป — ตรวจตัวเลขอีกครั้ง')
    setBusy(true)
    setErr(null)
    const r = await tripReturn(trip.id, lines, note.trim() || null)
    setBusy(false)
    if (!r.ok) return setErr(r.message)
    onDone()
    close()
  }

  return (
    <dialog ref={ref} className="dlg wide" aria-labelledby="back-title" onCancel={(e) => busy && e.preventDefault()} {...closedBy('closerequest')}>
      <div className="dlg-head">
        <h1 id="back-title">บันทึกของกลับ — ไม่ครบ</h1>
      </div>
      <form onSubmit={onSubmit}>
        <div className="dlg-body">
          <p style={{ fontWeight: 600, marginBottom: 6 }}>
            {trip.schools?.name} → {officeName}
          </p>
          <p className="small muted" style={{ marginBottom: 10 }}>
            กรอกจำนวนที่ <strong>หาย</strong> และ <strong>เสีย</strong> ต่อรายการ — ที่เหลือนับว่ากลับมาดี (ของเสียกลับเข้าสำนักงานเป็น "เสีย", ของหายตัดออก)
          </p>
          <ErrorBox text={err} />
          <div className="check-list">
            {rows.map((x, k) => {
              const l = lines[k]
              const name = x.items?.name ?? 'รายการที่ไม่พบ'
              return (
                <div className="check-row back-row" key={x.item_id}>
                  <div>
                    <strong>{name}</strong>
                    <div className="xs muted">
                      พาไป {num(x.taken)} {x.items?.unit}
                    </div>
                    <div className={`small ${l.good < 0 ? 'n-danger' : 'n-ok'}`} aria-live="polite" id={`good-${x.item_id}`}>
                      กลับมาดี {num(Math.max(0, l.good))}
                      {l.good < 0 && (
                        <span className="xs" style={{ display: 'block' }}>
                          เสีย + หาย มากกว่าที่พาไป ({num(x.taken)})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="back-inputs">
                    <div className="field">
                      <span className="label xs">หาย</span>
                      <BigStep id={`lost-${x.item_id}`} value={l.lost} label={`หาย ${name}`} onChange={(v) => set(x.item_id, 'lost', v)} />
                    </div>
                    <div className="field">
                      <span className="label xs">เสีย</span>
                      <BigStep id={`broken-${x.item_id}`} value={l.broken} label={`เสีย ${name}`} onChange={(v) => set(x.item_id, 'broken', v)} />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="back-note">หมายเหตุ</label>
            <textarea
              className="input"
              id="back-note"
              name="back-note"
              maxLength={500}
              placeholder="เช่น หุ่น 1 ตัวหายระหว่างกิจกรรม"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} disabled={busy}>
            ยกเลิก
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy || bad.length > 0}>
            <Busy busy={busy} text="บันทึกของกลับ" />
          </button>
        </div>
      </form>
    </dialog>
  )
}
