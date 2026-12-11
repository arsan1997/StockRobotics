import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { GroupType } from '../lib/robotGroups'
import { Icon } from './Icon'

export interface PickerSchool {
  id: string
  name: string
  office_id: string | null
  robot_types: string[]
  student_count: number
}

/**
 * ตัวเลือกโรงเรียน: เลือกสำนักงาน → กดช่องโรงเรียนเพื่อดูรายชื่อ หรือพิมพ์ค้นหา
 * (combobox ตามแบบ ARIA: ↑ ↓ เลือก, Enter ยืนยัน, Esc ปิด)
 */
export function SchoolPicker({
  idPrefix,
  schools,
  offices,
  types,
  value,
  onChange,
  defaultOffice = '',
  disabled = false,
}: {
  idPrefix: string
  schools: readonly PickerSchool[]
  offices: readonly { id: string; name: string }[]
  types: readonly GroupType[]
  value: string | null
  onChange: (schoolId: string | null) => void
  defaultOffice?: string
  disabled?: boolean
}) {
  const picked = schools.find((s) => s.id === value) ?? null
  const [office, setOffice] = useState(() => picked?.office_id ?? defaultOffice)
  const [q, setQ] = useState(picked?.name ?? '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // เลือกโรงเรียนจากที่อื่น (เช่น เปิดแก้นัด / ล้างค่า) → แสดงชื่อและสำนักงานให้ตรง
  const pickedId = picked?.id ?? null
  const pickedName = picked?.name ?? ''
  const pickedOffice = picked?.office_id ?? null
  useEffect(() => {
    setQ(pickedName)
    if (pickedOffice) setOffice(pickedOffice)
  }, [pickedId, pickedName, pickedOffice])

  const count = (o: string) => schools.filter((s) => !o || s.office_id === o).length
  const term = picked && q === picked.name ? '' : q.trim().toLocaleLowerCase()
  const match = (s: PickerSchool) => !term || s.name.toLocaleLowerCase().includes(term)
  const shown = schools.filter((s) => (!office || s.office_id === office) && match(s))
  const others = office && term ? schools.filter((s) => s.office_id !== office && match(s)).length : 0
  const optionCount = shown.length + (others ? 1 : 0)
  const officeName = new Map(offices.map((o) => [o.id, o.name]))
  const iconOf = (edu: string) => types.find((t) => t.edu_name === edu && t.icon)?.icon ?? null
  const optId = (i: number) => (i < shown.length ? `${idPrefix}-o${i}` : `${idPrefix}-all`)

  useEffect(() => {
    if (!open || active < 0) return
    document.getElementById(optId(active))?.scrollIntoView({ block: 'nearest' })
  })

  const openList = () => {
    setOpen(true)
    setActive(shown.findIndex((s) => s.id === value))
  }
  const close = () => {
    setOpen(false)
    setActive(-1)
    if (picked) setQ(picked.name)
  }
  const choose = (i: number) => {
    if (i < 0) return
    if (i >= shown.length) {
      // ค้นหาในทุกสำนักงาน
      setOffice('')
      setActive(-1)
      inputRef.current?.focus()
      return
    }
    const s = shown[i]
    onChange(s.id)
    setQ(s.name)
    setOpen(false)
    setActive(-1)
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) return openList()
      setActive((a) => (optionCount ? (a + 1) % optionCount : -1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (open) setActive((a) => (a <= 0 ? optionCount - 1 : a - 1))
    } else if (e.key === 'Enter' && open) {
      e.preventDefault()
      choose(active)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      close()
    }
  }

  const hint = office
    ? `${officeName.get(office) ?? ''} มี ${count(office)} โรงเรียน — กดช่องโรงเรียนเพื่อดูทั้งหมด`
    : `ทั้งหมด ${count('')} โรงเรียน — เลือกสำนักงานก่อนจะหาง่ายขึ้น`

  return (
    <div
      className="picker"
      ref={rootRef}
      onBlur={() =>
        setTimeout(() => {
          if (!rootRef.current?.contains(document.activeElement)) close()
        }, 120)
      }
    >
      <div className="field picker-office">
        <label htmlFor={`${idPrefix}-off`}>สำนักงาน</label>
        <select
          className="input"
          id={`${idPrefix}-off`}
          value={office}
          disabled={disabled}
          onChange={(e) => {
            const o = e.target.value
            setOffice(o)
            if (picked && o && picked.office_id !== o) {
              onChange(null)
              setQ('')
            }
            setOpen(true)
            setActive(-1)
            inputRef.current?.focus()
          }}
        >
          <option value="">ทุกสำนักงาน ({count('')})</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} ({count(o.id)})
            </option>
          ))}
        </select>
      </div>
      <div className="field picker-school">
        <label htmlFor={`${idPrefix}-q`} id={`${idPrefix}-lbl`}>
          โรงเรียน
        </label>
        <div className="combo">
          <span className="combo-ic" aria-hidden="true">
            <Icon name="search" />
          </span>
          <input
            ref={inputRef}
            className="input"
            id={`${idPrefix}-q`}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${idPrefix}-list`}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? optId(active) : undefined}
            aria-describedby={`${idPrefix}-hint`}
            autoComplete="off"
            placeholder="แตะเพื่อดูรายชื่อ หรือพิมพ์ค้นหา"
            value={q}
            disabled={disabled}
            onClick={openList}
            onChange={(e) => {
              setQ(e.target.value)
              setOpen(true)
              setActive(-1)
            }}
            onKeyDown={onKey}
          />
          <button
            type="button"
            className="combo-btn"
            tabIndex={-1}
            aria-label="แสดงรายชื่อโรงเรียน"
            disabled={disabled}
            onClick={() => {
              if (open) close()
              else {
                inputRef.current?.focus()
                openList()
              }
            }}
          >
            <Icon name="arrow" />
          </button>
          <ul className="combo-list" id={`${idPrefix}-list`} role="listbox" aria-labelledby={`${idPrefix}-lbl`} hidden={!open} ref={listRef} onMouseDown={(e) => e.preventDefault()}>
            {shown.map((s, i) => (
              <li
                key={s.id}
                id={optId(i)}
                role="option"
                aria-selected={s.id === value}
                className={i === active ? 'is-active' : undefined}
                onClick={() => choose(i)}
              >
                <span className="o-name">{s.name}</span>
                <span className="o-meta">
                  {!office && s.office_id ? `${officeName.get(s.office_id) ?? ''} · ` : ''}
                  {s.robot_types.map((t) => {
                    const ic = iconOf(t)
                    return ic ? <img key={t} src={`/robots/${ic}.svg`} alt="" width={16} height={16} /> : null
                  })}{' '}
                  {s.robot_types.join(', ') || 'ไม่มีข้อมูลชนิดหุ่น'} · {s.student_count ? `เด็ก ${s.student_count.toLocaleString('th-TH')}` : 'ไม่มีข้อมูลเด็ก'}
                </span>
              </li>
            ))}
            {shown.length === 0 && (
              <li className="o-empty" role="presentation">
                ไม่พบ "{q.trim()}"{office ? `ใน${officeName.get(office) ?? ''}` : ''}
              </li>
            )}
            {others > 0 && (
              <li
                id={`${idPrefix}-all`}
                role="option"
                aria-selected={false}
                className={`o-all${active === shown.length ? ' is-active' : ''}`}
                onClick={() => choose(shown.length)}
              >
                ค้นหาในทุกสำนักงาน (พบอีก {others} แห่ง)
              </li>
            )}
          </ul>
        </div>
        <span className="hint" id={`${idPrefix}-hint`}>
          {hint}
        </span>
      </div>
    </div>
  )
}
