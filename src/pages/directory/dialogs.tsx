import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Icon } from '../../components/Icon'
import { useModalDialog } from '../../components/useModalDialog'
import { errorText, setSchoolVariant, whenText, type Classroom, type RobotTypeRow, type School, type VariantChoice } from './data'

// closedby ยังไม่มีใน type ของ React
const closedBy = (v: 'any' | 'closerequest') => ({ closedby: v }) as Record<string, string>

/* คำอธิบาย + รูปของแต่ละรุ่น (ตามแบบ) */
const VARIANT_INFO: Record<string, { d: (edu: string) => string; icon: ReactNode }> = {
  ใส่ถ่าน: {
    d: () => 'ใช้ถ่านในตัวหุ่น — ตอนให้โรงเรียนแถมถ่านชาร์จสำรอง',
    icon: (
      <>
        <rect x="3" y="7" width="16" height="10" rx="2" />
        <path d="M21 10v4" />
        <path d="M7 10v4M10.5 10v4" stroke="#E8542A" />
      </>
    ),
  },
  ชาร์จ: {
    d: (edu) => `ชาร์จในตัว — ชุดมีสายชาร์จ ${edu}`,
    icon: (
      <>
        <path d="M9 3v5M15 3v5" />
        <path d="M6 8h12v3a6 6 0 0 1-12 0z" fill="#FDEEE8" />
        <path d="M12 17v4" />
      </>
    ),
  },
}

export interface VariantGroup {
  edu: string
  options: RobotTypeRow[]
  current: VariantChoice | undefined
}

/* ================= เลือกรุ่นหุ่น ================= */
export function VariantDialog({
  school,
  groups,
  people,
  onSaved,
  onClosed,
}: {
  school: School
  /** ชนิดหุ่นของโรงเรียนนี้ที่ต้องเลือกรุ่น */
  groups: VariantGroup[]
  people: Map<string, string>
  onSaved: (changed: boolean) => void
  onClosed: () => void
}) {
  const { ref, close } = useModalDialog(onClosed)
  const [picked, setPicked] = useState<Record<string, string>>(() =>
    Object.fromEntries(groups.map((g) => [g.edu, g.current?.robot_type_id ?? ''])),
  )
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [unpicked, setUnpicked] = useState<string[]>([])
  const bodyRef = useRef<HTMLDivElement>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    // ยังไม่ได้เลือกรุ่น → แจ้งในช่อง และไม่ปิดหน้าต่าง
    const notPicked = groups.filter((g) => !picked[g.edu]).map((g) => g.edu)
    setUnpicked(notPicked)
    if (notPicked.length) {
      const k = groups.findIndex((g) => g.edu === notPicked[0])
      bodyRef.current?.querySelector<HTMLInputElement>(`input[name="v-${k}"]`)?.focus()
      return
    }
    const changes = groups.filter((g) => picked[g.edu] && picked[g.edu] !== (g.current?.robot_type_id ?? ''))
    if (!changes.length) return close()
    setErr(null)
    setBusy(true)
    for (const g of changes) {
      const error = await setSchoolVariant(school.id, g.edu, picked[g.edu])
      if (error) {
        setBusy(false)
        setErr(errorText(error))
        // บางชนิดอาจบันทึกไปแล้ว — ให้หน้าโหลดใหม่ตอนปิด
        if (changes.indexOf(g) > 0) onSaved(false)
        return
      }
    }
    setBusy(false)
    onSaved(true)
    close()
  }

  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="var-title"
      onCancel={(e) => busy && e.preventDefault()}
      {...closedBy('closerequest')}
    >
      <div className="dlg-head">
        <h1 id="var-title">เลือกรุ่นหุ่น — {school.name}</h1>
      </div>
      <form noValidate onSubmit={onSubmit}>
        <div className="dlg-body stack" ref={bodyRef}>
          {err && (
            <div className="alert alert-danger" role="alert">
              <Icon name="alert" />
              <div className="grow">
                <strong>บันทึกไม่สำเร็จ</strong> — {err}
              </div>
            </div>
          )}
          {groups.map((g, k) => {
            const focusId = picked[g.edu] || g.options[0]?.id
            const by = g.current
              ? `เลือกล่าสุดโดย ${(g.current.updated_by && people.get(g.current.updated_by)) || 'ไม่ทราบชื่อ'} · ${whenText(g.current.updated_at)}`
              : null
            const miss = unpicked.includes(g.edu)
            const described = [by ? `vb-${k}` : '', miss ? `ve-${k}` : ''].filter(Boolean).join(' ')
            return (
              <div className={`field${miss ? ' has-error' : ''}`} key={g.edu}>
                <span className="label" id={`vl-${k}`}>
                  {g.edu} เป็นรุ่นไหน?
                </span>
                <div className="choice choice-2" role="radiogroup" aria-labelledby={`vl-${k}`} aria-describedby={described || undefined}>
                  {g.options.map((o) => {
                    const info = o.variant ? VARIANT_INFO[o.variant] : undefined
                    return (
                      <label className="with-ic" key={o.id}>
                        <input
                          type="radio"
                          name={`v-${k}`}
                          value={o.id}
                          checked={picked[g.edu] === o.id}
                          onChange={() => {
                            setPicked((p) => ({ ...p, [g.edu]: o.id }))
                            setUnpicked((u) => u.filter((x) => x !== g.edu))
                          }}
                          {...(k === 0 && o.id === focusId ? { 'data-autofocus': '' } : {})}
                        />
                        {info && (
                          <svg
                            className="opt-ic"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="#2B2B2B"
                            strokeWidth={1.8}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            {info.icon}
                          </svg>
                        )}
                        <span>
                          <span className="t">รุ่น{o.variant}</span>
                          {info && <span className="d">{info.d(g.edu)}</span>}
                        </span>
                      </label>
                    )
                  })}
                </div>
                {by && (
                  <span className="hint" id={`vb-${k}`}>
                    {by}
                  </span>
                )}
                <span className="err" id={`ve-${k}`} role={miss ? 'alert' : undefined}>
                  กรุณาเลือกรุ่น
                </span>
              </div>
            )
          })}
          <p className="small muted">
            edu ส่งมาแค่ชื่อชนิดหุ่น — รุ่นที่เลือกใช้หาชุดอุปกรณ์ตอนไปทดสอบและตอนให้โรงเรียน · ดึงข้อมูลจาก edu
            ใหม่แล้วรุ่นที่เลือกไว้ไม่หาย
          </p>
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} disabled={busy}>
            ยกเลิก
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? (
              <>
                <span className="spinner" aria-hidden="true" /> กำลังบันทึก…
              </>
            ) : (
              'บันทึกรุ่น'
            )}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ================= ห้องเรียนของโรงเรียน ================= */
export function RoomsDialog({ school, rooms, onClosed }: { school: School; rooms: Classroom[]; onClosed: () => void }) {
  const { ref, close, onBackdropClick } = useModalDialog(onClosed)
  const max = Math.max(0, ...rooms.map((r) => r.student_count))
  const total = rooms.reduce((a, r) => a + r.student_count, 0)

  return (
    <dialog ref={ref} className="dlg" aria-labelledby="rooms-title" onClick={onBackdropClick} {...closedBy('any')}>
      <div className="dlg-head">
        <h1 id="rooms-title">ห้องเรียน — {school.name}</h1>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          close()
        }}
      >
        <div className="dlg-body">
          {rooms.length ? (
            <>
              <table className="t">
                <caption className="sr-only">จำนวนเด็กแต่ละห้อง</caption>
                <thead>
                  <tr>
                    <th scope="col">ห้อง</th>
                    <th scope="col" className="num">
                      เด็ก
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rooms.map((r) => {
                    const isMax = r.student_count > 0 && r.student_count === max
                    return (
                      <tr key={r.id} className={isMax ? 'room-max' : undefined}>
                        <th scope="row">
                          {r.name}
                          {isMax && (
                            <>
                              {' '}
                              <span className="badge b-orange">เด็กมากที่สุด</span>
                            </>
                          )}
                        </th>
                        <td className="num">
                          {r.student_count ? r.student_count.toLocaleString('th-TH') : <span className="n-warn">ไม่มีข้อมูลเด็ก</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">รวม</th>
                    <td className="num">{total.toLocaleString('th-TH')}</td>
                  </tr>
                </tfoot>
              </table>
              <p className="small muted" style={{ marginTop: 10 }}>
                {max
                  ? `ตอนไปทดสอบ เว็บคำนวณของจากห้องที่เด็กมากที่สุด (${max} คน)`
                  : 'ยังไม่มีจำนวนเด็กจาก edu — ตอนไปทดสอบต้องกรอกจำนวนเด็กเอง'}
              </p>
            </>
          ) : (
            <div className="empty" style={{ padding: '24px 12px' }}>
              <Icon name="school" />
              <h3>ยังไม่มีข้อมูลห้องเรียนจาก edu</h3>
              <p>ตรวจที่ระบบ edu ว่าใส่ห้องเรียนของโรงเรียนนี้แล้วหรือยัง</p>
            </div>
          )}
        </div>
        <div className="dlg-foot">
          <button className="btn" type="submit" data-autofocus>
            ปิด
          </button>
        </div>
      </form>
    </dialog>
  )
}
