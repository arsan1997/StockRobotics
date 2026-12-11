import { useId } from 'react'
import type { Office, MoveItem, School } from './data'

const num = (n: number) => n.toLocaleString('th-TH')
export { num }

/** ตัวเพิ่ม-ลดจำนวน (ช่องตัวเลขอยู่ตรงกลาง) */
export function Stepper({
  id,
  value,
  label,
  min = 0,
  disabled,
  invalid,
  describedBy,
  onChange,
}: {
  id?: string
  value: number
  label?: string
  min?: number
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  onChange: (v: number) => void
}) {
  return (
    <div className={`stepper${invalid ? ' is-error' : ''}`}>
      <button type="button" aria-label={label ? `ลด ${label}` : 'ลด'} disabled={disabled} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <input
        id={id}
        name={id}
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={String(value)}
        readOnly={disabled}
        onChange={(e) => onChange(Math.max(min, parseInt(e.target.value.replace(/\D/g, '').slice(0, 6), 10) || 0))}
      />
      <button type="button" aria-label={label ? `เพิ่ม ${label}` : 'เพิ่ม'} disabled={disabled} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  )
}

/** รายการของให้กรอกจำนวน พร้อมจำนวนพร้อมใช้ของสำนักงานต้นทาง */
export function PickList({
  prefix,
  items,
  qty,
  avail,
  officeName,
  disabled,
  onChange,
  match = () => true,
  icons,
}: {
  prefix: string
  items: MoveItem[]
  qty: Record<string, number>
  avail: (id: string) => number
  officeName: string
  disabled: boolean
  onChange: (id: string, v: number) => void
  /** ตรงกับชิปกรองตามชนิดหุ่นไหม — ที่ไม่ตรงแต่ใส่จำนวนไว้แล้วยังแสดง (ป้าย "เลือกไว้แล้ว") */
  match?: (id: string) => boolean
  icons?: ReadonlyMap<string, string>
}) {
  const shown = items.filter((i) => match(i.id) || (qty[i.id] ?? 0) > 0)
  return (
    <div>
      {shown.length === 0 && <div className="card-body small muted">ไม่มีรายการในกลุ่มนี้</div>}
      {shown.map((i) => {
        const q = qty[i.id] ?? 0
        const max = avail(i.id)
        const err = q > max
        const errId = `${prefix}-err-${i.id}`
        return (
          <div className={`pick-row${q ? ' is-picked' : ''}${err ? ' is-error' : ''}`} key={i.id}>
            <div>
              <div className="name">
                {icons?.get(i.id) && <img className="pick-ic" src={`/robots/${icons.get(i.id)}.svg`} alt="" width={20} height={20} />}
                {i.name} {i.kind === 'give' && <span className="badge b-outline">ให้แล้วไม่กลับ</span>}
                {!match(i.id) && <span className="badge b-muted">เลือกไว้แล้ว</span>}
              </div>
              <div className="avail">
                พร้อมใช้ที่{officeName} <strong className="tnum">{num(max)}</strong> {i.unit}
              </div>
              <div className="err" id={errId}>
                เกินจำนวนที่พร้อมใช้ (มี {num(max)})
              </div>
            </div>
            <Stepper
              id={`${prefix}-q-${i.id}`}
              value={q}
              label={`จำนวน ${i.name}`}
              disabled={disabled}
              invalid={err}
              describedBy={err ? errId : undefined}
              onChange={(v) => onChange(i.id, v)}
            />
          </div>
        )
      })}
    </div>
  )
}

/** เลือกโรงเรียนด้วยการพิมพ์ค้นหา (datalist) — คืนค่าเป็นข้อความ ให้หน้าแปลงเป็นโรงเรียนเอง */
export function schoolLabel(s: School, officeName: Map<string, string>) {
  const o = s.office_id ? officeName.get(s.office_id) : null
  return o ? `${s.name} (${o})` : s.name
}

export function findSchool(text: string, schools: School[], officeName: Map<string, string>): School | null {
  const t = text.trim()
  if (!t) return null
  const exact = schools.find((s) => schoolLabel(s, officeName) === t)
  if (exact) return exact
  const byName = schools.filter((s) => s.name === t)
  return byName.length === 1 ? byName[0] : null
}

export function SchoolInput({
  id,
  label,
  value,
  schools,
  officeName,
  disabled,
  invalid,
  describedBy,
  onChange,
  onBlur,
}: {
  id: string
  label: string
  value: string
  schools: School[]
  officeName: Map<string, string>
  disabled: boolean
  invalid: boolean
  describedBy?: string
  onChange: (v: string) => void
  onBlur?: () => void
}) {
  const listId = useId()
  return (
    <>
      <label htmlFor={id}>
        {label} <span className="req">*</span>
      </label>
      <div className="input-with-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2" />
        </svg>
        <input
          className="input"
          id={id}
          name={id}
          type="search"
          list={listId}
          autoComplete="off"
          placeholder="พิมพ์ชื่อโรงเรียน"
          value={value}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
      </div>
      <datalist id={listId}>
        {schools.map((s) => (
          <option key={s.id} value={schoolLabel(s, officeName)} />
        ))}
      </datalist>
    </>
  )
}

export function OfficeSelect({
  id,
  label,
  value,
  offices,
  disabled,
  extra,
  placeholder,
  invalid,
  describedBy,
  onChange,
}: {
  id: string
  label: string
  value: string
  offices: Office[]
  disabled: boolean
  extra?: (o: Office) => string
  placeholder?: string
  invalid?: boolean
  describedBy?: string
  onChange: (v: string) => void
}) {
  return (
    <>
      <label htmlFor={id}>
        {label} <span className="req">*</span>
      </label>
      <select
        className="input"
        id={id}
        name={id}
        value={value}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {offices.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
            {extra ? extra(o) : ''}
          </option>
        ))}
      </select>
    </>
  )
}
