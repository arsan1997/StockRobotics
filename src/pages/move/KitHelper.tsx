import { useState } from 'react'
import { kitCalc } from '../../lib/kitCalc'
import { fillFromKit, fillTotals } from '../../lib/kitFill'
import type { MoveItem, RobotType, School, TypeRule } from './data'
import { num } from './parts'

/**
 * "ให้เป็นชุด": เลือกชนิดหุ่น + จำนวนชุด → คำนวณของตามชุด (แบบให้โรงเรียน: ไม่มีชุดสำรอง, บรรทัดคงที่ได้ครั้งเดียว)
 * บรรทัดที่เลือกได้หลายแบบ (สนาม) แบ่งเองได้ ค่าเริ่มต้น = แบบแรกก่อนเท่าที่พร้อมใช้
 */
export function KitHelper({
  school,
  variants,
  types,
  rules,
  itemMap,
  avail,
  disabled,
  onApply,
}: {
  school: School | null
  /** รุ่นที่โรงเรียนเลือกไว้: edu_name → robot_type_id */
  variants: Map<string, string>
  types: RobotType[]
  rules: TypeRule[]
  itemMap: Map<string, MoveItem>
  avail: (id: string) => number
  disabled: boolean
  onApply: (totals: Map<string, number>, label: string) => void
}) {
  // ชนิดหุ่นของโรงเรียนก่อน (ใช้รุ่นที่โรงเรียนเลือกไว้ถ้ามี) แล้วตามด้วยชนิดอื่น
  const schoolTypes: RobotType[] = []
  for (const edu of school?.robot_types ?? []) {
    const chosen = variants.get(edu)
    const list = types.filter((t) => t.edu_name === edu && (!chosen || t.id === chosen))
    for (const t of list) if (!schoolTypes.includes(t)) schoolTypes.push(t)
  }
  const otherTypes = types.filter((t) => !schoolTypes.includes(t))

  const [typeId, setTypeId] = useState('')
  const [sets, setSets] = useState('')
  const [splits, setSplits] = useState<Record<string, number[]>>({})
  const effType = types.find((t) => t.id === typeId) ?? schoolTypes[0] ?? null
  const n = Math.max(0, parseInt(sets, 10) || 0)

  const calc = effType && n > 0 ? kitCalc(rules.filter((r) => r.robotTypeId === effType.id), itemMap, 'give', n) : null
  const fill = calc ? fillFromKit(calc.list, avail) : null
  if (fill) for (const c of fill.choices) if (splits[c.key]?.length === c.parts.length) c.parts = splits[c.key]
  const totals = fill ? fillTotals(fill) : new Map<string, number>()
  const splitBad = fill?.choices.some((c) => c.parts.reduce((a, b) => a + b, 0) !== c.total) ?? false

  const changeType = (v: string) => {
    setTypeId(v)
    setSplits({})
  }

  return (
    <div className="card">
      <div className="card-head">
        <h2>ให้เป็นชุด</h2>
        <span className="small muted">คำนวณจากชุดอุปกรณ์ของหุ่นแต่ละชนิด</span>
      </div>
      <div className="card-body stack">
        <div className="form-row">
          <div className="field">
            <label htmlFor="k-type">ชนิดหุ่น</label>
            <select
              className="input"
              id="k-type"
              name="k-type"
              value={effType?.id ?? ''}
              disabled={disabled}
              onChange={(e) => changeType(e.target.value)}
            >
              {!effType && <option value="">— เลือก —</option>}
              {schoolTypes.length > 0 && (
                <optgroup label="ที่โรงเรียนนี้ใช้">
                  {schoolTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherTypes.length > 0 && (
                <optgroup label={schoolTypes.length ? 'ชนิดอื่น' : 'ทุกชนิด'}>
                  {otherTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <div className="field">
            <label htmlFor="k-sets">จำนวนชุด</label>
            <span className="num-unit">
              <input
                className="input input-num"
                id="k-sets"
                name="k-sets"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                placeholder="0"
                value={sets}
                disabled={disabled}
                onChange={(e) => {
                  setSets(e.target.value)
                  setSplits({})
                }}
                onBlur={() => setSets(n ? String(n) : '')}
              />
              ชุด
            </span>
          </div>
        </div>

        {effType && n > 0 && !calc && <p className="small n-danger">ชุดอุปกรณ์ของ {effType.name} มีบรรทัดที่คิดวนกัน — ให้แอดมินแก้ในหน้าจัดการอุปกรณ์</p>}
        {calc && fill && (
          <>
            {totals.size === 0 && fill.choices.length === 0 ? (
              <p className="small muted">ชุดนี้ยังไม่มีของที่ใช้ตอนให้โรงเรียน</p>
            ) : (
              <ul className="sum-list" aria-label={`ของตามชุด ${effType?.name} ${n} ชุด`}>
                {[...fill.fixed].map(([id, q]) => {
                  const it = itemMap.get(id)
                  return (
                    <li key={id}>
                      <span>{it?.name}</span>
                      <strong className={`tnum${q > avail(id) ? ' n-danger' : ''}`}>
                        {num(q)} {it?.unit}
                      </strong>
                    </li>
                  )
                })}
                {fill.choices.map((c) => {
                  const sum = c.parts.reduce((a, b) => a + b, 0)
                  return (
                    <li key={c.key} style={{ display: 'block' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{c.name}</span>
                        <strong className="tnum">
                          {num(c.total)} {c.unit}
                        </strong>
                      </div>
                      <div className="split" role="group" aria-label={`แบ่ง${c.name}ตามแบบ`} style={{ marginTop: 6 }}>
                        {c.itemIds.map((id, k) => {
                          const it = itemMap.get(id)
                          return (
                            <label key={id}>
                              {it?.name}{' '}
                              <input
                                className="input input-num"
                                type="number"
                                name={`k-split-${id}`}
                                min={0}
                                step={1}
                                inputMode="numeric"
                                value={c.parts[k]}
                                disabled={disabled}
                                onChange={(e) => {
                                  const next = [...c.parts]
                                  next[k] = Math.max(0, parseInt(e.target.value, 10) || 0)
                                  setSplits((s) => ({ ...s, [c.key]: next }))
                                }}
                              />{' '}
                              <span className={`xs ${c.parts[k] > avail(id) ? 'n-danger' : 'muted'}`}>พร้อมใช้ {num(avail(id))}</span>
                            </label>
                          )
                        })}
                        {sum !== c.total && (
                          <span className="xs n-danger" role="alert">
                            รวม {num(sum)} จาก {num(c.total)}
                          </span>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="action-bar">
              <button
                className="btn"
                type="button"
                disabled={disabled || splitBad || totals.size === 0}
                onClick={() => effType && onApply(totals, `${effType.name} ${n} ชุด`)}
              >
                ใส่ในรายการของที่ให้
              </button>
            </div>
          </>
        )}
        {!effType && <p className="small muted">เลือกชนิดหุ่นก่อน</p>}
      </div>
    </div>
  )
}
