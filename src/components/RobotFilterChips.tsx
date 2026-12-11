import { useState } from 'react'
import { chipList, effectiveGroup, inGroup, type RobotGroups } from '../lib/robotGroups'

const KEY = 'stockhub.group.'

/** กลุ่มที่เลือกล่าสุดของแต่ละหน้า (จำในเครื่อง) */
export function useRobotFilter(page: string): [string, (v: string) => void] {
  const [v, setV] = useState(() => {
    try {
      return localStorage.getItem(KEY + page) ?? 'all'
    } catch {
      return 'all'
    }
  })
  const set = (next: string) => {
    setV(next)
    try {
      localStorage.setItem(KEY + page, next)
    } catch {
      /* เก็บไม่ได้ก็ไม่เป็นไร */
    }
  }
  return [v, set]
}

/** ฟังก์ชันกรองตามกลุ่มที่เลือก (กลุ่มที่ไม่มีในหน้านี้ = ทั้งหมด) */
export function robotMatcher(groups: RobotGroups, itemIds: readonly string[], value: string, wanted?: readonly string[] | null) {
  const g = effectiveGroup(chipList(groups, itemIds, wanted), value)
  return (id: string) => inGroup(groups, g, id)
}

/**
 * ชิปกรองรายการตามชนิดหุ่น: ทั้งหมด / ชนิดหุ่น / อื่นๆ
 * done = นับแล้วไหม (ใส่เมื่อต้องการแสดงความคืบหน้า "x/y")
 */
export function RobotFilterChips({
  groups,
  itemIds,
  value,
  onChange,
  wanted,
  done,
  label = 'กรองรายการตามชนิดหุ่น',
}: {
  groups: RobotGroups
  itemIds: readonly string[]
  value: string
  onChange: (v: string) => void
  wanted?: readonly string[] | null
  done?: (id: string) => boolean
  label?: string
}) {
  const chips = chipList(groups, itemIds, wanted)
  const cur = effectiveGroup(chips, value)
  if (chips.length <= 1) return null
  return (
    <div className="gchips" role="group" aria-label={label}>
      {chips.map((c) => {
        const n = c.ids.length
        const d = done ? c.ids.filter(done).length : null
        return (
          <button key={c.key} type="button" aria-pressed={c.key === cur} className={d != null && d === n ? 'is-done' : undefined} onClick={() => onChange(c.key)}>
            {c.icon && <img src={`/robots/${c.icon}.svg`} alt="" width={18} height={18} />}
            <span>{c.label}</span>
            <span className="gc-n">{d != null ? `${d}/${n}` : n}</span>
            {d != null && <span className="sr-only">{d === n ? ' นับครบแล้ว' : ' รายการนับแล้ว'}</span>}
          </button>
        )
      })}
    </div>
  )
}
