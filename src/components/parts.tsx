// ชิ้นส่วนหน้าจอที่ใช้ซ้ำหลายหน้า
import type { ReactNode } from 'react'
import { fmt, toInt } from '../lib/format'
import type { Group } from '../lib/types'
import { Ico, RobotImg } from './Icon'

/** ช่องกรอกจำนวน − [ ] ＋ */
export function Mini({
  value, onChange, disabled, label, max,
}: { value: number | ''; onChange: (v: number | '') => void; disabled?: boolean; label: string; max?: number }) {
  const n = value === '' ? 0 : value
  const set = (v: number) => onChange(v <= 0 ? '' : max !== undefined ? Math.min(v, max) : v)
  return (
    <div className="mini">
      <button type="button" aria-label={`ลด ${label}`} disabled={disabled} onClick={() => set(n - 1)}>
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        placeholder="0"
        aria-label={label}
        disabled={disabled}
        value={value}
        onChange={(e) => (e.target.value === '' ? onChange('') : set(toInt(e.target.value)))}
      />
      <button type="button" aria-label={`เพิ่ม ${label}`} disabled={disabled} onClick={() => set(n + 1)}>
        ＋
      </button>
    </div>
  )
}

/** แถวกรอกจำนวน (ไอคอน · ชื่อ · คำอธิบาย · ช่องกรอก) */
export function QtyRow({
  icon, name, sub, value, onChange, disabled, bad, className = '', max,
}: {
  icon: string
  name: string
  sub?: ReactNode
  value: number | ''
  onChange: (v: number | '') => void
  disabled?: boolean
  bad?: boolean
  className?: string
  max?: number
}) {
  const has = value !== '' && value > 0
  return (
    <div className={`line addrow ${className}${has ? ' has' : ''}${bad ? ' bad' : ''}${disabled ? ' off' : ''}`}>
      <Ico name={icon} />
      <div className="nm">
        {name}
        {sub !== undefined && <span className="have">{sub}</span>}
      </div>
      <Mini value={value} onChange={onChange} disabled={disabled} label={name} max={max} />
    </div>
  )
}

/** แถวแก้ตัวเลขเป็นค่าใหม่ (แสดง เดิม → ใหม่) */
export function AdjRow({
  icon, name, unit, cur, value, onChange, known = true, disabled, label,
}: {
  label?: string
  icon: string
  name: string
  unit: string
  cur: number
  value: number | ''
  onChange: (v: number | '') => void
  known?: boolean
  disabled?: boolean
}) {
  const v = value === '' ? 0 : value
  const changed = known ? v !== cur : value !== ''
  return (
    <div className={`line addrow adj${changed ? ' has' : ''}`}>
      <Ico name={icon} />
      <div className="nm">
        {name}
        <span className="was">
          {!known ? (
            'ยังไม่ได้บันทึก'
          ) : changed ? (
            <>
              <s>{fmt(cur)}</s> → <b>{fmt(v)}</b> {unit}
            </>
          ) : (
            `ตอนนี้ ${fmt(cur)} ${unit}`
          )}
        </span>
      </div>
      <Mini value={value} onChange={onChange} label={label ?? name} disabled={disabled} />
    </div>
  )
}

/** ปุ่มเลือกชนิดหุ่น 4 กลุ่ม */
export function GroupPick({
  groups, value, onPick, note, disabled, locked,
}: {
  groups: Group[]
  value: string | null
  onPick: (key: string) => void
  note?: (g: Group) => ReactNode
  disabled?: (g: Group) => boolean
  locked?: boolean
}) {
  return (
    <div className={`rpick${locked ? ' locked' : ''}`} role="group" aria-label="เลือกชนิดหุ่น">
      {groups.map((g) => (
        <button
          key={g.key}
          type="button"
          className={g.key === value ? 'on' : ''}
          aria-pressed={g.key === value}
          disabled={locked ? g.key !== value : disabled?.(g)}
          onClick={() => onPick(g.key)}
        >
          <RobotImg img={g.img} />
          <span>{g.name}</span>
          {note && <em>{note(g)}</em>}
        </button>
      ))}
    </div>
  )
}

/** แถบบันทึกติดด้านล่าง */
export function SaveBar({
  summary, label, onSave, disabled, busy, danger,
}: {
  summary: ReactNode
  label: string
  onSave: () => void
  disabled?: boolean
  busy?: boolean
  danger?: boolean
}) {
  return (
    <>
      <div style={{ height: 110 }} />
      <div className="savebar">
        <div className="wrap">
          <div className="sum">{summary}</div>
          <button className={`btn main${danger ? ' danger' : ''}`} type="button" disabled={disabled || busy} onClick={onSave}>
            {busy ? 'กำลังบันทึก…' : label}
          </button>
        </div>
      </div>
    </>
  )
}

export function Loading({ text = 'กำลังโหลด…' }: { text?: string }) {
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" /> {text}
    </p>
  )
}

/** ช่องหมายเหตุ */
export function NoteField({ value, onChange, placeholder, label = 'หมายเหตุ (ไม่ใส่ก็ได้)' }: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  label?: string
}) {
  return (
    <label className="fld">
      <span>{label}</span>
      <input type="text" maxLength={300} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
