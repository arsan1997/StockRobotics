import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/context'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/Toast'
import { errorText, loadDirectory, runSync, whenText, type DirectoryData, type School } from './data'
import { RoomsDialog, VariantDialog, type VariantGroup } from './dialogs'

type Tab = 'sch' | 'off'
type Dlg = { kind: 'var'; school: School } | { kind: 'rooms'; school: School }
type SyncNote = { kind: 'ok' | 'warn' | 'error'; text: string } | null

const TABS: { id: Tab; label: string; icon: 'school' | 'building' }[] = [
  { id: 'sch', label: 'โรงเรียน', icon: 'school' },
  { id: 'off', label: 'สำนักงาน', icon: 'building' },
]
const UNKNOWN = '?'
const num = (n: number) => n.toLocaleString('th-TH')

export default function DirectoryPage() {
  const { role, isAdmin, officeIds, profile, canEditOffice } = useAuth()
  const [data, setData] = useState<DirectoryData | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('sch')
  const [q, setQ] = useState('')
  const [fo, setFo] = useState('')
  const [ft, setFt] = useState('')
  const [varOnly, setVarOnly] = useState(false)
  const [dlg, setDlg] = useState<Dlg | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [syncNote, setSyncNote] = useState<SyncNote>(null)
  const [toast, toastNode] = useToast()
  const reqId = useRef(0)
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ sch: null, off: null })

  const reload = useCallback(async (): Promise<DirectoryData | null> => {
    const id = ++reqId.current
    try {
      const d = await loadDirectory()
      if (id !== reqId.current) return null
      setData(d)
      setLoadErr(null)
      return d
    } catch (e) {
      if (id !== reqId.current) return null
      setLoadErr(errorText(e))
      return null
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const retry = () => {
    setLoadErr(null)
    setData(null)
    void reload()
  }

  /* ---------- ข้อมูลที่คำนวณ ---------- */
  const schools = data?.schools ?? []
  const offices = data?.offices ?? []
  const types = data?.types ?? []
  const officeName = new Map(offices.map((o) => [o.id, o.name]))
  const knownEdu = [...new Set(types.map((t) => t.edu_name))]
  const iconOf = (edu: string) => types.find((t) => t.edu_name === edu && t.icon)?.icon ?? null
  const variantOptions = (edu: string) => types.filter((t) => t.edu_name === edu && t.variant)
  const roomsOf = (s: School) => data?.rooms.get(s.id) ?? []

  /** รุ่นที่เลือกไว้ (เฉพาะที่ยังเป็นรุ่นที่ใช้งานอยู่) */
  const chosen = (s: School, edu: string) => {
    const v = data?.variants.get(`${s.id}|${edu}`)
    return v && variantOptions(edu).some((o) => o.id === v.robot_type_id) ? v : undefined
  }
  const missing = (s: School) => s.robot_types.filter((t) => variantOptions(t).length > 0 && !chosen(s, t))
  const missingSchools = schools.filter((s) => missing(s).length > 0)
  const nMissing = missingSchools.length
  const variantEdu = [...new Set(missingSchools.flatMap(missing))]

  const unknownCounts = new Map<string, number>()
  for (const s of schools) for (const t of s.robot_types) if (!knownEdu.includes(t)) unknownCounts.set(t, (unknownCounts.get(t) ?? 0) + 1)

  const roomCount = data ? [...data.rooms.values()].reduce((a, l) => a + l.length, 0) : 0
  const kidsTotal = schools.reduce((a, s) => a + s.student_count, 0)

  const ql = q.trim().toLocaleLowerCase()
  const list = schools.filter(
    (s) =>
      (!ql || s.name.toLocaleLowerCase().includes(ql)) &&
      (!fo || s.office_id === fo) &&
      (!ft || (ft === UNKNOWN ? s.robot_types.some((t) => !knownEdu.includes(t)) : s.robot_types.includes(ft))) &&
      (!varOnly || missing(s).length > 0),
  )

  const canSync = role === 'admin' || role === 'staff'
  const scopeText =
    role === 'staff' && !profile?.all_offices
      ? `บัญชีนี้เลือกรุ่นได้เฉพาะโรงเรียนในสำนักงานที่ดูแล (${officeIds.map((id) => officeName.get(id) ?? id).join(', ') || 'ยังไม่ได้กำหนดสำนักงาน'})`
      : role === 'viewer'
        ? 'บัญชีนี้ดูได้อย่างเดียว — ให้แอดมินหรือเจ้าหน้าที่ของสำนักงานเป็นคนเลือก'
        : ''

  /* ---------- สถานะการดึงข้อมูล ---------- */
  const last = data?.lastSuccess
  const lastWhen = last ? whenText(last.finished_at ?? last.started_at) : null
  const lastBy = last
    ? last.triggered_by
      ? `กดเองโดย ${data?.people.get(last.triggered_by) ?? 'ไม่ทราบชื่อ'}`
      : 'อัตโนมัติ'
    : ''
  const latest = data?.lastRun
  const latestFailed = latest?.status === 'error' && latest.id !== last?.id && !syncNote

  /* ---------- การกระทำ ---------- */
  const doSync = async () => {
    if (syncing) return
    setSyncing(true)
    setSyncNote(null)
    const before = data
    const res = await runSync()
    if (res.kind === 'busy') {
      setSyncing(false)
      setSyncNote({ kind: 'warn', text: 'กำลังดึงข้อมูลอยู่ รอสักครู่' })
      return
    }
    if (res.kind === 'error') {
      setSyncing(false)
      setSyncNote({
        kind: 'error',
        text: `(${res.message}) — รายชื่อด้านล่างยังเป็นข้อมูลเดิม${lastWhen ? `จาก${lastWhen}` : ''} ลองใหม่อีกครั้งภายหลัง`,
      })
      void reload()
      return
    }
    const after = await reload()
    setSyncing(false)
    // เทียบกับข้อมูลก่อนดึง: โรงเรียนใหม่ / จำนวนเด็กที่เปลี่ยน
    let detail = `${num(res.offices)} สำนักงาน · ${num(res.schools)} โรงเรียน · ${num(res.classrooms)} ห้อง`
    if (before && after) {
      const old = new Map(before.schools.map((s) => [s.id, s.student_count]))
      const added = after.schools.filter((s) => !old.has(s.id)).length
      const changed = after.schools.filter((s) => old.has(s.id) && old.get(s.id) !== s.student_count).length
      detail = `${added ? `โรงเรียนใหม่ ${added} แห่ง` : 'ไม่มีโรงเรียนใหม่'}, ${changed ? `อัปเดตจำนวนเด็ก ${changed} แห่ง` : 'จำนวนเด็กไม่เปลี่ยน'}`
    }
    const extra = [
      res.unknownRobotTypes.length ? `ชนิดหุ่นที่ยังไม่มีในเว็บคลัง: ${res.unknownRobotTypes.join(', ')}` : '',
      res.missingStudentCounts ? `${res.missingStudentCounts} โรงเรียนยังไม่มีจำนวนเด็กจาก edu` : '',
    ].filter(Boolean)
    setSyncNote({ kind: 'ok', text: `ดึงข้อมูลเรียบร้อย — ${detail}${extra.length ? ' · ' + extra.join(' · ') : ''}` })
    toast(`ดึงข้อมูลจาก edu เรียบร้อย (${num(res.schools)} โรงเรียน · ${num(res.classrooms)} ห้อง)`)
  }

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const lastI = TABS.length - 1
    const to =
      e.key === 'ArrowRight' ? (i + 1) % TABS.length
      : e.key === 'ArrowLeft' ? (i + lastI) % TABS.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? lastI
      : -1
    if (to < 0) return
    e.preventDefault()
    setTab(TABS[to].id)
    tabRefs.current[TABS[to].id]?.focus()
  }

  // ปุ่มในแถบเตือน: เปิด = ล้างตัวกรองอื่น ให้เห็นตรงกับจำนวนที่แถบนับ / ปิด = ล้างเฉพาะตัวกรอง "ยังไม่เลือกรุ่น"
  const toggleVarOnly = () => {
    if (!varOnly) {
      setQ('')
      setFo('')
      setFt('')
    }
    setVarOnly(!varOnly)
  }

  const variantGroups = (s: School): VariantGroup[] =>
    s.robot_types
      .filter((t) => variantOptions(t).length > 0)
      .map((t) => ({ edu: t, options: variantOptions(t), current: chosen(s, t) }))

  /* ---------- วาด ---------- */
  const loading = !data && !loadErr

  const typeCell = (s: School) => {
    const edit = !!s.office_id && canEditOffice(s.office_id)
    return (
      <div className="rtypes">
        {s.robot_types.map((t) => {
          if (!knownEdu.includes(t)) {
            return (
              <span className="rtype" key={t}>
                <span className="unknown-ic" aria-hidden="true">
                  ?
                </span>
                <span className="nm">{t}</span>
                <span className="badge b-muted">ยังไม่มีในเว็บคลัง</span>
              </span>
            )
          }
          const img = iconOf(t)
          const needs = variantOptions(t).length > 0
          const cur = needs ? chosen(s, t) : undefined
          const curName = cur ? types.find((x) => x.id === cur.robot_type_id)?.variant : null
          return (
            <span className="rtype" key={t}>
              {img ? <img src={`/robots/${img}.svg`} alt="" width={22} height={22} /> : <span className="unknown-ic" aria-hidden="true" />}
              <span className="nm">{t}</span>
              {needs &&
                (cur ? (
                  <span className="badge b-info">รุ่น{curName}</span>
                ) : (
                  <span className="badge b-warn">ยังไม่เลือกรุ่น</span>
                ))}
              {needs && edit && (
                <>
                  {' '}
                  <button
                    className={`btn btn-sm var-btn${cur ? ' btn-ghost' : ''}`}
                    type="button"
                    aria-label={`${cur ? 'เปลี่ยน รุ่น' : 'เลือกรุ่น'} ${t} ของ${s.name}`}
                    onClick={() => setDlg({ kind: 'var', school: s })}
                  >
                    {cur ? 'เปลี่ยน' : 'เลือกรุ่น'}
                  </button>
                </>
              )}
            </span>
          )
        })}
        {s.robot_types.length === 0 && <span className="muted small">—</span>}
      </div>
    )
  }

  const loadError = loadErr && (
    <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
      <Icon name="alert" />
      <div className="grow">
        <strong>โหลดข้อมูลไม่สำเร็จ</strong> — {loadErr}
      </div>
      <button type="button" className="btn btn-sm" onClick={retry}>
        ลองใหม่
      </button>
    </div>
  )

  const schoolsPanel = (
    <>
      {data && (nMissing > 0 || unknownCounts.size > 0) && (
        <div className="banners">
          {nMissing > 0 && (
            <div className="alert alert-warn">
              <Icon name="alert" />
              <div className="grow">
                มี <strong>{nMissing}</strong> โรงเรียนที่<strong>ยังไม่เลือกรุ่น {variantEdu.join(', ')}</strong> — edu ส่งมาแค่ "
                {variantEdu.join('", "')}" ต้องเลือกว่าเป็นรุ่น{variantEdu.flatMap((e) => variantOptions(e).map((o) => o.variant)).filter((v, i, a) => a.indexOf(v) === i).join('หรือ')}{' '}
                ไม่งั้นตอนไปทดสอบ / ให้โรงเรียน จะคำนวณของไม่ได้
                {scopeText && (
                  <div className="xs" style={{ marginTop: 2 }}>
                    {scopeText}
                  </div>
                )}
              </div>
              <button className="btn btn-sm" type="button" aria-pressed={varOnly} onClick={toggleVarOnly}>
                {varOnly ? 'แสดงทุกโรงเรียน' : 'แสดงเฉพาะโรงเรียนเหล่านี้'}
              </button>
            </div>
          )}
          {unknownCounts.size > 0 && (
            <div className="alert alert-info">
              <Icon name="info" />
              <div className="grow">
                ชนิดหุ่นที่ยังไม่มีในเว็บคลัง:{' '}
                {[...unknownCounts].map(([name, n], i) => (
                  <span key={name}>
                    {i > 0 && ', '}
                    <strong>{name}</strong> ({n} โรงเรียน)
                  </span>
                ))}{' '}
                — โรงเรียนเหล่านี้จะไม่มีตารางคำนวณ
                {isAdmin && (
                  <span>
                    {' '}
                    · <Link to="/admin/items">เพิ่มชนิดหุ่นในหน้าจัดการอุปกรณ์</Link> (ชื่อต้องตรงกับ edu)
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="filters">
        <div className="field grow">
          <label htmlFor="q">ค้นหาโรงเรียน</label>
          <div className="input-with-icon">
            <Icon name="search" />
            <input className="input" id="q" type="search" placeholder="ชื่อโรงเรียน" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="fo">สำนักงาน</label>
          <select className="input" id="fo" value={fo} onChange={(e) => setFo(e.target.value)}>
            <option value="">ทุกสำนักงาน</option>
            {offices.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ft">ชนิดหุ่น</label>
          <select className="input" id="ft" value={ft} onChange={(e) => setFt(e.target.value)}>
            <option value="">ทุกชนิด</option>
            {knownEdu.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            <option value={UNKNOWN}>ยังไม่มีในเว็บคลัง</option>
          </select>
        </div>
        <label className="check" style={{ paddingBottom: 4 }}>
          <input type="checkbox" id="var-only" checked={varOnly} onChange={(e) => setVarOnly(e.target.checked)} />{' '}
          <span>เฉพาะที่ยังไม่เลือกรุ่น ({nMissing})</span>
        </label>
      </div>

      {loading && (
        <div className="card" aria-busy="true">
          <div className="card-body">
            <span className="sr-only" role="status">
              กำลังโหลด…
            </span>
            <div className="skel" />
            <div className="skel w-70" />
            <div className="skel" />
            <div className="skel w-50" />
          </div>
        </div>
      )}

      {data && schools.length === 0 && (
        <div className="card">
          <div className="empty">
            <Icon name="school" />
            <h3>ยังไม่มีรายชื่อโรงเรียน</h3>
            <p>กด "ดึงข้อมูลล่าสุด" เพื่อดึงรายชื่อจากระบบ edu ครั้งแรก</p>
          </div>
        </div>
      )}

      {data && schools.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="t stack-sm">
              <caption className="sr-only">รายชื่อโรงเรียน</caption>
              <thead>
                <tr>
                  <th scope="col">โรงเรียน</th>
                  <th scope="col">สำนักงาน</th>
                  <th scope="col">ชนิดหุ่น</th>
                  <th scope="col" className="num">
                    ห้อง
                  </th>
                  <th scope="col" className="num">
                    เด็ก
                  </th>
                  <th scope="col">ของที่โรงเรียนมี</th>
                  <th scope="col">
                    <span className="sr-only">ห้องเรียน</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.length ? (
                  list.map((s) => {
                    const nRooms = roomsOf(s).length
                    const has = data.schoolHas.get(s.id)
                    const term = [s.academic_year && `ปี ${s.academic_year}`, s.term && `เทอม ${s.term}`].filter(Boolean).join(' / ')
                    return (
                      <tr key={s.id}>
                        <th scope="row">
                          {s.name}
                          {term && <span className="cell-sub">{term}</span>}
                        </th>
                        <td data-label="สำนักงาน">{(s.office_id && officeName.get(s.office_id)) || '—'}</td>
                        <td data-label="ชนิดหุ่น" className="rt-cell">
                          {typeCell(s)}
                        </td>
                        <td className="num" data-label="ห้อง">
                          {nRooms || <span className="n-zero">0</span>}
                        </td>
                        <td className={`num${s.student_count ? '' : ' kids-none'}`} data-label="เด็ก">
                          {s.student_count ? num(s.student_count) : <span className="nowrap">ไม่มีข้อมูลเด็ก</span>}
                        </td>
                        <td data-label="ของที่โรงเรียนมี" className={`small${has ? '' : ' muted'}`}>
                          {has || 'ยังไม่มี'}
                        </td>
                        <td className="r no-label">
                          <button
                            className="btn btn-sm btn-ghost rooms-btn"
                            type="button"
                            aria-label={`ดูห้อง ${s.name}`}
                            onClick={() => setDlg({ kind: 'rooms', school: s })}
                          >
                            ดูห้อง
                          </button>
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="no-label">
                      <div className="empty" style={{ padding: '24px 12px' }}>
                        <Icon name="search" />
                        <h3>ไม่พบโรงเรียนตามที่เลือก</h3>
                        <p>ลองเปลี่ยนคำค้นหรือตัวกรอง</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="card-foot small muted" role="status">
            แสดง {list.length} จาก {schools.length} โรงเรียน · จำนวนเด็กนับเฉพาะนักเรียนที่ยังเรียนอยู่ (จากระบบ edu) ·
            "ของที่โรงเรียนมี" มาจากการย้ายของแบบ "ให้โรงเรียน" แก้ในหน้านี้ไม่ได้
          </div>
        </div>
      )}
    </>
  )

  const officeRows = offices.map((o) => {
    const ss = schools.filter((s) => s.office_id === o.id)
    return {
      o,
      schools: ss.length,
      rooms: ss.reduce((a, s) => a + roomsOf(s).length, 0),
      kids: ss.reduce((a, s) => a + s.student_count, 0),
      stock: data?.officeStock.get(o.id) ?? 0,
      staff: data?.staffByOffice.get(o.id) ?? [],
    }
  })
  const sum = (k: 'schools' | 'rooms' | 'kids' | 'stock') => officeRows.reduce((a, r) => a + r[k], 0)

  const officesPanel = (
    <>
      {loading && (
        <div className="card" aria-busy="true">
          <div className="card-body">
            <div className="skel" />
            <div className="skel w-70" />
            <div className="skel" />
          </div>
        </div>
      )}
      {data && offices.length === 0 && (
        <div className="card">
          <div className="empty">
            <Icon name="building" />
            <h3>ยังไม่มีสำนักงาน</h3>
            <p>กด "ดึงข้อมูลล่าสุด" เพื่อดึงข้อมูลจากระบบ edu</p>
          </div>
        </div>
      )}
      {data && offices.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="t stack-sm">
              <caption className="sr-only">รายชื่อสำนักงาน</caption>
              <thead>
                <tr>
                  <th scope="col">สำนักงาน</th>
                  <th scope="col" className="num">
                    โรงเรียน
                  </th>
                  <th scope="col" className="num">
                    ห้อง
                  </th>
                  <th scope="col" className="num">
                    เด็กรวม
                  </th>
                  <th scope="col" className="num">
                    ของในสำนักงาน
                  </th>
                  <th scope="col">เจ้าหน้าที่ที่ดูแล</th>
                </tr>
              </thead>
              <tbody>
                {officeRows.map((r) => (
                  <tr key={r.o.id}>
                    <th scope="row">{r.o.name}</th>
                    <td className="num" data-label="โรงเรียน">
                      {num(r.schools)}
                    </td>
                    <td className="num" data-label="ห้อง">
                      {num(r.rooms)}
                    </td>
                    <td className="num" data-label="เด็กรวม">
                      {num(r.kids)}
                    </td>
                    <td className="num" data-label="ของในสำนักงาน">
                      {num(r.stock)}
                    </td>
                    <td data-label="เจ้าหน้าที่ที่ดูแล">{r.staff.length ? r.staff.join(', ') : <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">รวม</th>
                  <td className="num" data-label="โรงเรียน">
                    {num(sum('schools'))}
                  </td>
                  <td className="num" data-label="ห้อง">
                    {num(sum('rooms'))}
                  </td>
                  <td className="num" data-label="เด็กรวม">
                    {num(sum('kids'))}
                  </td>
                  <td className="num" data-label="ของในสำนักงาน">
                    {num(sum('stock'))}
                  </td>
                  <td data-label="" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </>
  )

  const dlgSchool = dlg ? (schools.find((s) => s.id === dlg.school.id) ?? dlg.school) : null

  return (
    <div className="directory-page">
      <title>โรงเรียน / สำนักงาน — คลังอุปกรณ์กลาง</title>
      <div className="page-head">
        <div>
          <h1>โรงเรียน / สำนักงาน</h1>
          <p className="desc">
            รายชื่อ จำนวนห้อง จำนวนเด็ก และชนิดหุ่น ดึงมาจากระบบ edu อัตโนมัติทุกวัน — แก้ได้ที่ระบบ edu เท่านั้น (ยกเว้น
            "รุ่นของหุ่น" ที่เลือกในหน้านี้)
          </p>
        </div>
      </div>

      {/* แถบดึงข้อมูล */}
      <div className="card card-body" style={{ marginBottom: 16 }}>
        <div className="sync">
          <div className="src">
            <span className="feed-icon b-info">
              <Icon name="refresh" />
            </span>
            <div>
              <strong>ข้อมูลจากระบบ edu</strong>
              <div className="small muted">
                {!data ? (
                  'กำลังโหลด…'
                ) : lastWhen ? (
                  <>
                    ดึงล่าสุด: <strong>{lastWhen}</strong> ({lastBy}) · {num(offices.length)} สำนักงาน · {num(schools.length)}{' '}
                    โรงเรียน · {num(roomCount)} ห้อง · เด็ก {num(kidsTotal)} คน
                  </>
                ) : (
                  'ยังไม่เคยดึงข้อมูลสำเร็จ'
                )}
              </div>
            </div>
          </div>
          {canSync && (
            <button className="btn btn-blue sync-btn" type="button" onClick={() => void doSync()} disabled={syncing}>
              {syncing ? (
                <>
                  <span className="spinner" aria-hidden="true" /> กำลังดึงข้อมูล… (ประมาณ 30–60 วินาที)
                </>
              ) : (
                <>
                  <Icon name="refresh" />
                  ดึงข้อมูลล่าสุด
                </>
              )}
            </button>
          )}
        </div>
        {syncNote?.kind === 'ok' && (
          <div className="alert alert-ok" role="status" style={{ marginTop: 12 }}>
            <Icon name="check" />
            <div>{syncNote.text}</div>
          </div>
        )}
        {syncNote?.kind === 'warn' && (
          <div className="alert alert-warn" role="status" style={{ marginTop: 12 }}>
            <Icon name="info" />
            <div>{syncNote.text}</div>
          </div>
        )}
        {syncNote?.kind === 'error' && (
          <div className="alert alert-danger" role="alert" style={{ marginTop: 12 }}>
            <Icon name="alert" />
            <div className="grow">
              <strong>ดึงข้อมูลจาก edu ไม่สำเร็จ</strong> {syncNote.text}
            </div>
          </div>
        )}
        {latestFailed && latest && (
          <div className="alert alert-danger" style={{ marginTop: 12 }}>
            <Icon name="alert" />
            <div className="grow">
              <strong>ดึงข้อมูลจาก edu ไม่สำเร็จ</strong> ({whenText(latest.started_at)}
              {latest.message ? ` — ${latest.message}` : ''}) — รายชื่อด้านล่างยังเป็นข้อมูลเดิม
              {lastWhen ? `จาก${lastWhen}` : ''} ลองใหม่อีกครั้งภายหลัง
            </div>
          </div>
        )}
        {latest?.status === 'running' && !syncing && (
          <p className="small muted" style={{ marginTop: 8 }}>
            กำลังดึงข้อมูลอยู่ (เริ่ม {whenText(latest.started_at)}) — เปิดหน้านี้ใหม่ภายหลังเพื่อดูข้อมูลล่าสุด
          </p>
        )}
      </div>

      {loadError}

      <div className="tabs" role="tablist" aria-label="ประเภทข้อมูล">
        {TABS.map((tb, i) => (
          <button
            key={tb.id}
            ref={(el) => {
              tabRefs.current[tb.id] = el
            }}
            role="tab"
            type="button"
            id={`t-${tb.id}`}
            aria-controls={`p-${tb.id}`}
            aria-selected={tab === tb.id}
            tabIndex={tab === tb.id ? 0 : -1}
            onClick={() => setTab(tb.id)}
            onKeyDown={(e) => onTabKey(e, i)}
          >
            <Icon name={tb.icon} />
            {tb.label} {data && <span className="count">{tb.id === 'sch' ? schools.length : offices.length}</span>}
          </button>
        ))}
      </div>

      <section id="p-sch" role="tabpanel" aria-labelledby="t-sch" hidden={tab !== 'sch'}>
        {schoolsPanel}
      </section>
      <section id="p-off" role="tabpanel" aria-labelledby="t-off" hidden={tab !== 'off'}>
        {officesPanel}
      </section>

      {dlg?.kind === 'var' && dlgSchool && data && (
        <VariantDialog
          school={dlgSchool}
          groups={variantGroups(dlgSchool)}
          people={data.people}
          onClosed={() => setDlg(null)}
          onSaved={(done) => {
            if (done) toast(`บันทึกรุ่นของ${dlgSchool.name}แล้ว`)
            void reload()
          }}
        />
      )}
      {dlg?.kind === 'rooms' && dlgSchool && <RoomsDialog school={dlgSchool} rooms={roomsOf(dlgSchool)} onClosed={() => setDlg(null)} />}
      {toastNode}
    </div>
  )
}
