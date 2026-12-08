import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Icon } from '../../../components/Icon'
import { useModalDialog } from '../../../components/useModalDialog'
import { errorText, isDuplicate, nameKey, saveItem, tidy, saveType, setTypeSpare, typeLabel, type Item, type ItemKind, type RobotType } from './data'

// closedby ยังไม่มีใน type ของ React
const closedBy = (v: 'any' | 'closerequest') => ({ closedby: v }) as Record<string, string>

type FocusFallback = () => HTMLElement | null

function Busy({ busy, children }: { busy: boolean; children: ReactNode }) {
  return busy ? (
    <>
      <span className="spinner" aria-hidden="true" /> กำลังบันทึก…
    </>
  ) : (
    children
  )
}

function DialogError({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <div className="alert alert-danger" role="alert">
      <Icon name="alert" />
      <div className="grow">
        <strong>บันทึกไม่สำเร็จ</strong> — {text}
      </div>
    </div>
  )
}

/* ================= ยืนยัน (ซ่อนรายการ / ซ่อนชนิดหุ่น / ลบบรรทัดในชุด) ================= */
export interface ConfirmSpec {
  title: string
  body: ReactNode
  ok: string
  cancel?: string
  onConfirm: () => void
  fallbackFocus?: FocusFallback
}

export function ConfirmDialog({ spec, onClosed }: { spec: ConfirmSpec; onClosed: () => void }) {
  const { ref, close, onBackdropClick } = useModalDialog(onClosed, spec.fallbackFocus)
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    close()
    spec.onConfirm()
  }
  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="cf-title"
      aria-describedby="cf-body"
      onClick={onBackdropClick}
      {...closedBy('any')}
    >
      <div className="dlg-head">
        <h1 id="cf-title">{spec.title}</h1>
      </div>
      <form onSubmit={onSubmit}>
        <div className="dlg-body" id="cf-body">
          {spec.body}
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} data-autofocus>
            {spec.cancel ?? 'ยกเลิก'}
          </button>
          <button className="btn btn-danger" type="submit">
            {spec.ok}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ================= เพิ่ม/แก้ไขรายการอุปกรณ์ ================= */
const UNITS = ['ตัว', 'แผ่น', 'ก้อน', 'อัน', 'เส้น', 'เครื่อง', 'ชุด', 'เล่ม']

export function ItemDialog({
  item,
  items,
  onSaved,
  onClosed,
}: {
  item: Item | null
  items: Item[]
  onSaved: (isNew: boolean) => void
  onClosed: () => void
}) {
  const { ref, close } = useModalDialog(onClosed)
  const [name, setName] = useState(item?.name ?? '')
  const [unit, setUnit] = useState(item?.unit ?? '')
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? 'loan')
  const [nameErr, setNameErr] = useState<string | null>(null)
  const [unitErr, setUnitErr] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const unitRef = useRef<HTMLInputElement>(null)

  const dupMsg = (n: string) => `มีรายการชื่อ "${n}" อยู่แล้ว ใช้ชื่ออื่น`

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const n = tidy(name)
    const u = tidy(unit)
    const dup = items.some((i) => nameKey(i.name) === nameKey(n) && i.id !== item?.id)
    setNameErr(!n ? 'กรุณากรอกชื่อรายการ' : dup ? dupMsg(n) : null)
    setUnitErr(!u)
    if (!n || dup) return nameRef.current?.focus()
    if (!u) return unitRef.current?.focus()
    setErr(null)
    setBusy(true)
    const nextSort = Math.max(0, ...items.map((i) => i.sort_order)) + 1
    const error = await saveItem(item?.id ?? null, { name: n, unit: u, kind }, nextSort)
    setBusy(false)
    if (isDuplicate(error)) {
      setNameErr(dupMsg(n))
      return nameRef.current?.focus()
    }
    if (error) return setErr(errorText(error))
    onSaved(!item)
    close()
  }

  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="item-title"
      onCancel={(e) => busy && e.preventDefault()}
      {...closedBy('closerequest')}
    >
      <div className="dlg-head">
        <h1 id="item-title">{item ? 'แก้ไข: ' + item.name : 'เพิ่มรายการอุปกรณ์'}</h1>
      </div>
      <form noValidate onSubmit={onSubmit}>
        <div className="dlg-body stack">
          <DialogError text={err} />
          <div className="form-row">
            <div className={`field${nameErr ? ' has-error' : ''}`}>
              <label htmlFor="i-name">
                ชื่อรายการ <span className="req">*</span>
              </label>
              <input
                ref={nameRef}
                className="input"
                id="i-name"
                placeholder="เช่น สนามไวนิล Botley"
                autoComplete="off"
                data-autofocus
                maxLength={80}
                aria-invalid={!!nameErr || undefined}
                aria-describedby="i-name-err"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <span className="err" id="i-name-err">
                {nameErr ?? 'กรุณากรอกชื่อรายการ'}
              </span>
            </div>
            <div className={`field${unitErr ? ' has-error' : ''}`}>
              <label htmlFor="i-unit">
                หน่วยนับ <span className="req">*</span>
              </label>
              <input
                ref={unitRef}
                className="input"
                id="i-unit"
                placeholder="ตัว / แผ่น / ก้อน"
                list="units"
                autoComplete="off"
                maxLength={20}
                aria-invalid={unitErr || undefined}
                aria-describedby="i-unit-err"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
              <datalist id="units">
                {UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
              <span className="err" id="i-unit-err">
                กรุณากรอกหน่วยนับ
              </span>
            </div>
          </div>
          <div className="field">
            <span className="label" id="kind-lbl">
              ชนิด <span className="req">*</span>
            </span>
            <div className="choice choice-2" role="radiogroup" aria-labelledby="kind-lbl">
              <label>
                <input type="radio" name="kind" value="loan" checked={kind === 'loan'} onChange={() => setKind('loan')} />
                <span>
                  <span className="t">ยืมแล้วกลับ</span>
                  <span className="d">เช่น หุ่น, สนาม, สายชาร์จ, แท็บเล็ต — พาไปทดสอบแล้วต้องกลับมา</span>
                </span>
              </label>
              <label>
                <input type="radio" name="kind" value="give" checked={kind === 'give'} onChange={() => setKind('give')} />
                <span>
                  <span className="t">ให้แล้วไม่กลับ</span>
                  <span className="d">เช่น คู่มือนักเรียน — ให้โรงเรียนแล้วตัดออกจากสต็อก</span>
                </span>
              </label>
            </div>
          </div>
          <p className="small muted">
            จำนวนที่ต้องใช้ตอนไปทดสอบ / ให้โรงเรียน ตั้งที่แท็บ <strong>ชุดอุปกรณ์ตามชนิดหุ่น</strong>
          </p>
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} disabled={busy}>
            ยกเลิก
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            <Busy busy={busy}>บันทึกรายการ</Busy>
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ================= เพิ่ม/เปลี่ยนชื่อชนิดหุ่น ================= */
const EDU_TYPES = ['Code & Go', 'Botley', 'Botzees', 'mBot2']

export function TypeDialog({
  type,
  types,
  onSaved,
  onClosed,
}: {
  type: RobotType | null
  types: RobotType[]
  onSaved: (isNew: boolean) => void
  onClosed: () => void
}) {
  const { ref, close } = useModalDialog(onClosed)
  const [edu, setEdu] = useState(type?.edu_name ?? '')
  const [variant, setVariant] = useState(type?.variant ?? '')
  const [eduErr, setEduErr] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const eduRef = useRef<HTMLInputElement>(null)

  const e1 = edu.trim()
  const v1 = variant.trim()
  const eduOptions = [...new Set([...EDU_TYPES, ...types.map((t) => t.edu_name)])]
  const dupMsg = () => `มีชนิดหุ่น "${typeLabel(e1, v1)}" อยู่แล้ว`

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const dup = types.some((t) => nameKey(t.edu_name) === nameKey(e1) && nameKey(t.variant) === nameKey(v1) && t.id !== type?.id)
    setEduErr(!e1 ? 'กรุณากรอกชื่อชนิดหุ่นตาม edu' : dup ? dupMsg() : null)
    if (!e1 || dup) return eduRef.current?.focus()
    setErr(null)
    setBusy(true)
    const nextSort = Math.max(0, ...types.map((t) => t.sort_order)) + 1
    const error = await saveType(type?.id ?? null, { edu_name: e1, variant: v1 || null }, nextSort)
    setBusy(false)
    if (isDuplicate(error)) {
      setEduErr(dupMsg())
      return eduRef.current?.focus()
    }
    if (error) return setErr(errorText(error))
    onSaved(!type)
    close()
  }

  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="type-title"
      onCancel={(e) => busy && e.preventDefault()}
      {...closedBy('closerequest')}
    >
      <div className="dlg-head">
        <h1 id="type-title">{type ? 'เปลี่ยนชื่อชนิดหุ่น' : 'เพิ่มชนิดหุ่น'}</h1>
      </div>
      <form noValidate onSubmit={onSubmit}>
        <div className="dlg-body stack">
          <DialogError text={err} />
          <div className={`field${eduErr ? ' has-error' : ''}`}>
            <label htmlFor="t-edu">
              ชื่อชนิดหุ่นในระบบ edu <span className="req">*</span>
            </label>
            <input
              ref={eduRef}
              className="input"
              id="t-edu"
              list="edu-types"
              autoComplete="off"
              data-autofocus
              maxLength={60}
              placeholder="เช่น Botley"
              aria-invalid={!!eduErr || undefined}
              aria-describedby="t-edu-hint t-edu-err"
              value={edu}
              onChange={(e) => setEdu(e.target.value)}
            />
            <datalist id="edu-types">
              {eduOptions.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
            <span className="hint" id="t-edu-hint">
              ต้องสะกด<strong>ตรงกับในระบบ edu ทุกตัวอักษร</strong> (ช่องว่าง, ตัวพิมพ์เล็ก-ใหญ่, เครื่องหมาย &amp;)
              ถ้าไม่ตรง โรงเรียนที่ใช้หุ่นนี้จะหาชุดอุปกรณ์ไม่เจอ
            </span>
            <span className="err" id="t-edu-err">
              {eduErr ?? 'กรุณากรอกชื่อชนิดหุ่นตาม edu'}
            </span>
          </div>
          <div className="field">
            <label htmlFor="t-variant">รุ่น (ไม่บังคับ)</label>
            <input
              className="input"
              id="t-variant"
              autoComplete="off"
              maxLength={40}
              placeholder="เช่น ใส่ถ่าน / ชาร์จ"
              aria-describedby="t-variant-hint"
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
            />
            <span className="hint" id="t-variant-hint">
              ใส่เมื่อ edu ส่งมาชื่อเดียว แต่หุ่นมีหลายรุ่นที่ใช้ของต่างกัน (เช่น Code &amp; Go) —
              เลือกรุ่นให้แต่ละโรงเรียนในหน้าโรงเรียน
            </span>
          </div>
          <p className="small">
            จะแสดงเป็น: <strong>{e1 ? typeLabel(e1, v1) : '—'}</strong>
          </p>
          {type && (
            <div className="alert alert-warn">
              <Icon name="alert" />
              <div>เปลี่ยนชื่อที่นี่ ไม่ได้เปลี่ยนใน edu — ถ้า edu ยังใช้ชื่อเดิม โรงเรียนที่ใช้หุ่นนี้จะไม่มีตารางคำนวณ</div>
            </div>
          )}
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} disabled={busy}>
            ยกเลิก
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            <Busy busy={busy}>บันทึก</Busy>
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ================= ชุดสำรองตอนไปทดสอบ ================= */
const SPARE_MAX = 50

export function SpareDialog({
  type,
  onSaved,
  onClosed,
}: {
  type: RobotType
  onSaved: () => void
  onClosed: () => void
}) {
  const { ref, close } = useModalDialog(onClosed)
  const [qty, setQty] = useState(String(type.spare_sets))
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [qtyErr, setQtyErr] = useState(false)
  const qtyRef = useRef<HTMLInputElement>(null)

  /** จำนวนเต็ม 0–50 เท่านั้น — ว่าง / ทศนิยม / นอกช่วง = ไม่ถูกต้อง (คืน null) */
  const parse = (s: string): number | null => {
    if (!/^\s*\d+\s*$/.test(s)) return null
    const n = Number(s)
    return n >= 0 && n <= SPARE_MAX ? n : null
  }
  const step = (d: number) => {
    const cur = parse(qty) ?? type.spare_sets
    setQty(String(Math.min(SPARE_MAX, Math.max(0, cur + d))))
    setQtyErr(false)
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const n = parse(qty)
    setQtyErr(n === null)
    if (n === null) return qtyRef.current?.focus()
    setErr(null)
    setBusy(true)
    const error = await setTypeSpare(type.id, n)
    setBusy(false)
    if (error) return setErr(errorText(error))
    onSaved()
    close()
  }

  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="spare-title"
      onCancel={(e) => busy && e.preventDefault()}
      {...closedBy('closerequest')}
    >
      <div className="dlg-head">
        <h1 id="spare-title">ชุดสำรองตอนไปทดสอบ — {type.name}</h1>
      </div>
      <form noValidate onSubmit={onSubmit}>
        <div className="dlg-body stack">
          <DialogError text={err} />
          <div className={`field${qtyErr ? ' has-error' : ''}`}>
            <label htmlFor="s-qty">จำนวนชุดสำรอง</label>
            <div>
              <div className={`stepper${qtyErr ? ' is-error' : ''}`}>
                <button type="button" aria-label="ลด" onClick={() => step(-1)}>
                  −
                </button>
                <input
                  ref={qtyRef}
                  id="s-qty"
                  type="number"
                  min={0}
                  max={SPARE_MAX}
                  step={1}
                  inputMode="numeric"
                  data-autofocus
                  aria-invalid={qtyErr || undefined}
                  aria-describedby="s-hint s-err"
                  value={qty}
                  onChange={(e) => {
                    setQty(e.target.value)
                    if (qtyErr && parse(e.target.value) !== null) setQtyErr(false)
                  }}
                />
                <button type="button" aria-label="เพิ่ม" onClick={() => step(1)}>
                  +
                </button>
              </div>
            </div>
            <span className="hint" id="s-hint">
              1 ชุด = หุ่น 1 ตัว + ของที่คิดต่อหุ่น (เช่น สายชาร์จ, สนาม) · ใช้เป็นค่าเริ่มต้น
              ปรับได้อีกทีในแต่ละนัดไปทดสอบ
            </span>
            <span className="err" id="s-err">
              ใส่ได้ 0–{SPARE_MAX} ชุด (จำนวนเต็ม)
            </span>
          </div>
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} disabled={busy}>
            ยกเลิก
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            <Busy busy={busy}>บันทึก</Busy>
          </button>
        </div>
      </form>
    </dialog>
  )
}
