import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/context'
import { Icon, type IconName } from '../../components/Icon'
import { RobotFilterChips, robotMatcher, useRobotFilter } from '../../components/RobotFilterChips'
import { loadRobotCatalog } from '../../lib/robotCatalog'
import { buildRobotGroups } from '../../lib/robotGroups'
import { SchoolStockView } from './SchoolStockView'
import {
  describeMovement,
  isoDay,
  overdueDays,
  shortOffice,
  TYPE_INFO,
  typeKeyOf,
  type MoveRow,
  type TypeKey,
} from '../../lib/history'
import { errorText, loadOverview, loadRecent, loadSchoolsView, type Item, type OverviewData, type SchoolsView, type Stock } from './data'

const OFFICE_KEY = 'stockhub.overviewOffice'
const ZERO: Stock = { good: 0, broken: 0, testing: 0 }
const num = (n: number) => n.toLocaleString('th-TH')
const safe = <T,>(fn: () => T, fallback: T): T => {
  try {
    return fn()
  } catch {
    return fallback
  }
}
const dayText = (iso: string) =>
  new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
const timeText = (d: Date) => d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })

/** "วันนี้ 09:12" / "เมื่อวาน 16:40" / "6 ธ.ค. 11:20" */
function whenText(iso: string): string {
  const d = new Date(iso)
  const today = isoDay(new Date())
  const day = isoDay(d)
  const yest = isoDay(new Date(Date.now() - 86400000))
  const head = day === today ? 'วันนี้' : day === yest ? 'เมื่อวาน' : dayText(iso)
  return `${head} ${timeText(d)}`
}

const FEED_ICON: Record<TypeKey, IconName> = {
  transfer: 'swap',
  give_school: 'gift',
  replace_broken: 'wrench',
  test_out: 'truck',
  test_return_ok: 'check',
  test_return_bad: 'alert',
  count: 'clipboard',
  count_school: 'clipboard',
  receive: 'box',
  adjust: 'edit',
}

function ItemName({ item }: { item: Item }) {
  return (
    <span className="item-name-cell">
      {item.icon && <img src={`/robots/${item.icon}.svg`} alt="" width={22} height={22} />}
      <span>
        {item.name} <span className="muted xs">({item.unit})</span>
      </span>
    </span>
  )
}

/** ช่องตัวเลข: ใหญ่ = ทั้งหมด (ดี + เสีย) / ย่อย = เสีย · ทดสอบ */
function StockCell({ s, label }: { s: Stock; label: string }) {
  const total = s.good + s.broken
  const sub = [
    s.broken ? (
      <span className="n-danger" key="b">
        เสีย {num(s.broken)}
      </span>
    ) : null,
    s.testing ? (
      <span className="n-warn" key="t">
        ทดสอบ {num(s.testing)}
      </span>
    ) : null,
  ].filter(Boolean)
  if (!total && !s.testing)
    return (
      <td className="num n-zero" data-label={label}>
        <span aria-label="ไม่มี">–</span>
      </td>
    )
  return (
    <td className="num" data-label={label}>
      <span>
        <strong>{num(total)}</strong>
        {sub.length > 0 && (
          <span className="cell-sub">
            {sub.map((x, n) => (
              <span key={n}>
                {n > 0 && ' · '}
                {x}
              </span>
            ))}
          </span>
        )}
      </span>
    </td>
  )
}

export default function OverviewPage() {
  const { isAdmin, canEditOffice } = useAuth()
  const [data, setData] = useState<OverviewData | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [office, setOffice] = useState(() => safe(() => localStorage.getItem(OFFICE_KEY) ?? '', ''))
  const [recent, setRecent] = useState<MoveRow[] | null>(null)
  const [recentErr, setRecentErr] = useState(false)
  const recentReq = useRef(0)
  // โหมด: สต็อกสำนักงาน / ของที่โรงเรียน (?mode=school)
  const [params, setParams] = useSearchParams()
  const mode = params.get('mode') === 'school' ? 'school' : 'office'
  const setMode = (m: 'office' | 'school') => setParams(m === 'school' ? { mode: 'school' } : {}, { replace: true })
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof loadRobotCatalog>> | null>(null)
  const [group, setGroup] = useRobotFilter('overview')
  const [schoolsView, setSchoolsView] = useState<SchoolsView | null>(null)
  const [schoolsErr, setSchoolsErr] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    loadRobotCatalog()
      .then((c) => alive && setCatalog(c))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const load = useCallback(async () => {
    setBusy(true)
    setErr(null)
    try {
      setData(await loadOverview())
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  // สำนักงานที่จำไว้ถูกปิดไปแล้ว → กลับไปทุกสำนักงาน
  const officeId = data && office && !data.offices.some((o) => o.id === office) ? '' : office

  const loadFeed = useCallback(async (id: string) => {
    const r = ++recentReq.current
    setRecentErr(false)
    try {
      const rows = await loadRecent(id)
      if (r === recentReq.current) setRecent(rows)
    } catch {
      if (r === recentReq.current) setRecentErr(true)
    }
  }, [])
  useEffect(() => {
    if (data) void loadFeed(officeId)
  }, [data, officeId, loadFeed])

  // ของที่โรงเรียน: โหลดเมื่อเปิดโหมดนี้ (และโหลดใหม่พร้อมปุ่ม "โหลดใหม่")
  const loadSchools = useCallback(async (people: Map<string, string>) => {
    setSchoolsErr(null)
    try {
      setSchoolsView(await loadSchoolsView(people))
    } catch (e) {
      setSchoolsErr(errorText(e))
    }
  }, [])
  useEffect(() => {
    if (mode === 'school' && data) void loadSchools(data.names.people)
  }, [mode, data, loadSchools])

  const chooseOffice = (id: string) => {
    setOffice(id)
    safe(() => localStorage.setItem(OFFICE_KEY, id), undefined)
  }

  const view = useMemo(() => {
    if (!data) return null
    const keys = officeId ? [officeId] : data.offices.map((o) => o.id)
    const get = (o: string, i: string) => data.stock.get(o)?.get(i) ?? ZERO
    const sumOf = (i: string): Stock =>
      keys.reduce(
        (a, o) => {
          const s = get(o, i)
          return { good: a.good + s.good, broken: a.broken + s.broken, testing: a.testing + s.testing }
        },
        { ...ZERO },
      )
    const sums = new Map(data.items.map((it) => [it.id, sumOf(it.id)]))
    let total = 0
    let broken = 0
    let testing = 0
    for (const s of sums.values()) {
      total += s.good + s.broken
      broken += s.broken
      testing += s.testing
    }
    // มีของในระบบเลยไหม (ทุกสำนักงาน) — ไม่มีเลย = แสดงหน้าว่างแบบเริ่มต้น
    let anyStock = false
    for (const m of data.stock.values()) for (const s of m.values()) if (s.good || s.broken || s.testing) anyStock = true

    const today = isoDay(new Date())
    const trips = data.trips
      .filter((t) => !officeId || t.office_id === officeId)
      .map((t) => ({ ...t, late: overdueDays(t.expected_return_date, today) }))
      .sort((a, b) => b.late - a.late || (a.expected_return_date ?? '9').localeCompare(b.expected_return_date ?? '9'))
    const schools = data.schools
      .filter((s) => !officeId || s.office_id === officeId)
      .map((s) => ({ ...s, total: s.items.reduce((a, x) => a + x.qty, 0) }))
      .sort((a, b) => b.total - a.total || a.school_name.localeCompare(b.school_name, 'th'))
    return {
      keys,
      get,
      sums,
      total,
      broken,
      testing,
      anyStock,
      trips,
      late: trips.filter((t) => t.late > 0).length,
      schools,
      held: schools.reduce((a, s) => a + s.total, 0),
    }
  }, [data, officeId])

  const groups = catalog ? buildRobotGroups(catalog.types, catalog.rules) : null
  const itemIds = (data?.items ?? []).map((i) => i.id)
  const match = groups ? robotMatcher(groups, itemIds, group) : () => true
  const shownItems = (data?.items ?? []).filter((i) => match(i.id))
  const canEditAny = isAdmin || (data?.offices.some((o) => canEditOffice(o.id)) ?? false)
  const officeName = (id: string) => shortOffice(data?.names.offices.get(id) ?? id)
  const itemName = (id: string) => data?.names.items.get(id)?.name ?? 'รายการที่ถูกลบ'
  const empty = !!data && !!view && (data.items.length === 0 || !view.anyStock)

  return (
    <div className="overview-page">
      <title>ภาพรวม — StockRobotics</title>
      <div className="page-head">
        <div>
          <h1>ภาพรวม</h1>
          <p className="desc">
            {data ? (
              <>
                ข้อมูล ณ {isoDay(data.loadedAt) === isoDay(new Date()) ? 'วันนี้ ' : ''}
                {data.loadedAt.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} · {timeText(data.loadedAt)} น.
              </>
            ) : (
              'ของในทุกสำนักงาน'
            )}
          </p>
        </div>
        {canEditAny && (
          <div className="actions">
            <Link className="btn" to="/move">
              <Icon name="swap" /> โอนของ
            </Link>
            <Link className="btn btn-primary" to="/testing/new">
              <Icon name="plus" /> นัดไปทดสอบ
            </Link>
          </div>
        )}
      </div>

      <div className="filters mode-row">
        <div className="field">
          <span className="label" id="ov-mode-lbl">
            ดูข้อมูล
          </span>
          <span className="seg" role="group" aria-labelledby="ov-mode-lbl">
            <button type="button" aria-pressed={mode === 'office'} onClick={() => setMode('office')}>
              สต็อกสำนักงาน
            </button>
            <button type="button" aria-pressed={mode === 'school'} onClick={() => setMode('school')}>
              ของที่โรงเรียน
            </button>
          </span>
        </div>
        <div className="field">
          <label htmlFor="ov-office">สำนักงาน</label>
          <select
            className="input"
            id="ov-office"
            name="office"
            value={officeId}
            onChange={(e) => chooseOffice(e.target.value)}
            disabled={!data}
          >
            <option value="">ทุกสำนักงาน ({data ? num(data.offices.length) : '…'})</option>
            {data?.offices.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        {data && (
          <button
            className="btn btn-sm ov-refresh"
            type="button"
            onClick={() => {
              void load()
              if (mode === 'school') setSchoolsView(null)
            }}
            disabled={busy}
          >
            {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="refresh" />} โหลดใหม่
          </button>
        )}
      </div>

      {err !== null && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>โหลดข้อมูลไม่สำเร็จ</strong>
            <br />
            {data ? 'อาจเป็นเพราะอินเทอร์เน็ตหลุด ตัวเลขด้านล่างอาจไม่ใช่ล่าสุด' : 'อาจเป็นเพราะอินเทอร์เน็ตหลุด'} {err}
          </div>
          <button className="btn btn-sm" type="button" onClick={() => void load()} disabled={busy}>
            <Icon name="refresh" /> ลองอีกครั้ง
          </button>
        </div>
      )}

      {!data && busy && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            กำลังโหลด…
          </span>
          <div className="stats">
            {[0, 1, 2, 3].map((k) => (
              <div className="stat" key={k}>
                <div className="skel w-50" />
                <div className="skel h-lg w-30" />
              </div>
            ))}
          </div>
          <div className="card card-body">
            <div className="skel w-30" />
            <div className="skel" />
            <div className="skel w-70" />
            <div className="skel" />
            <div className="skel w-50" />
          </div>
        </div>
      )}

      {mode === 'school' && data && (
        <>
          {schoolsErr !== null && (
            <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
              <Icon name="alert" />
              <div className="grow">
                <strong>โหลดข้อมูลของที่โรงเรียนไม่สำเร็จ</strong> {schoolsErr}
              </div>
              <button className="btn btn-sm" type="button" onClick={() => void loadSchools(data.names.people)}>
                <Icon name="refresh" /> ลองอีกครั้ง
              </button>
            </div>
          )}
          {!schoolsView && schoolsErr === null && (
            <div aria-busy="true">
              <span className="sr-only" role="status">
                กำลังโหลด…
              </span>
              <div className="stats">
                {[0, 1, 2, 3].map((k) => (
                  <div className="stat" key={k}>
                    <div className="skel w-50" />
                    <div className="skel h-lg w-30" />
                  </div>
                ))}
              </div>
              <div className="card card-body">
                <div className="skel w-30" />
                <div className="skel" />
                <div className="skel w-70" />
              </div>
            </div>
          )}
          {schoolsView && (
            <SchoolStockView
              view={schoolsView}
              items={data.items}
              types={catalog?.types ?? []}
              officeId={officeId}
              officeName={(id) => data.names.offices.get(id) ?? id}
              canEditOffice={canEditOffice}
            />
          )}
        </>
      )}

      {mode === 'office' && data && empty && (
        <div className="card">
          <div className="empty">
            <Icon name="box" />
            {data.items.length === 0 ? (
              <>
                <h3>ยังไม่มีอุปกรณ์ในระบบ</h3>
                <p>เริ่มจากเพิ่มรายการอุปกรณ์ (เช่น หุ่นยนต์ สนาม แบตเตอรี่) แล้วตรวจนับของในแต่ละสำนักงาน</p>
              </>
            ) : (
              <>
                <h3>ยังไม่มีของในสำนักงาน</h3>
                <p>ตรวจนับของในแต่ละสำนักงานก่อน แล้วตัวเลขจะขึ้นที่หน้านี้</p>
              </>
            )}
            <div className="ov-empty-actions">
              {isAdmin && data.items.length === 0 && (
                <Link className="btn btn-primary" to="/admin/items">
                  <Icon name="plus" /> เพิ่มรายการอุปกรณ์
                </Link>
              )}
              {canEditAny && (
                <Link className="btn" to="/count">
                  ไปหน้าตรวจนับ
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {mode === 'office' && data && view && !empty && (
        <div aria-busy={busy || undefined}>
          <div className="stats">
            <div className="stat is-blue">
              <div className="label">ของในสำนักงานทั้งหมด</div>
              <div className="value">{num(view.total)}</div>
              <div className="sub">{num(data.items.length)} รายการ</div>
            </div>
            <div className="stat is-danger">
              <div className="label">เสีย / รอซ่อม</div>
              <div className="value">{num(view.broken)}</div>
              <div className="sub">ยังนับรวมในทั้งหมด</div>
            </div>
            <div className="stat is-warn">
              <div className="label">ไปทดสอบอยู่</div>
              <div className="value">{num(view.testing)}</div>
              <div className="sub">
                {num(view.trips.length)} นัด{view.late ? ` · เกินกำหนด ${num(view.late)}` : ''}
              </div>
            </div>
            <div className="stat is-orange">
              <div className="label">ของที่โรงเรียน</div>
              <div className="value">{num(view.held)}</div>
              <div className="sub">
                มีข้อมูล {num(view.schools.length)} โรงเรียน ·{' '}
                <button type="button" className="link-btn" onClick={() => setMode('school')}>
                  ดู
                </button>
              </div>
            </div>
          </div>

          <section className="card" style={{ marginBottom: 16 }} aria-labelledby="ov-stock-title">
            <div className="card-head">
              <h2 id="ov-stock-title">
                {officeId ? `จำนวนของแต่ละรายการ — ${data.names.offices.get(officeId) ?? ''}` : 'จำนวนของแต่ละรายการ แยกตามสำนักงาน'}
              </h2>
              {!officeId && (
                <span className="right small muted hide-sm">
                  ตัวเลขใหญ่ = ทั้งหมด · <span className="n-danger">เสีย</span> · <span className="n-warn">ไปทดสอบอยู่</span>
                </span>
              )}
            </div>
            {!officeId && (
              <p className="small muted ov-legend-sm show-sm">
                ตัวเลขใหญ่ = ทั้งหมด (รวมเสีย ไม่รวมที่ไปทดสอบ) · <span className="n-danger">เสีย</span> ·{' '}
                <span className="n-warn">ไปทดสอบอยู่</span>
              </p>
            )}
            {groups && (
              <div className="ov-chips-row">
                <RobotFilterChips groups={groups} itemIds={itemIds} value={group} onChange={setGroup} />
              </div>
            )}
            <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="ov-stock-title">
              {officeId ? (
                <table className="t stack-sm">
                  <thead>
                    <tr>
                      <th scope="col">รายการ</th>
                      <th scope="col" className="num">
                        ทั้งหมด
                      </th>
                      <th scope="col" className="num">
                        พร้อมใช้
                      </th>
                      <th scope="col" className="num">
                        เสีย
                      </th>
                      <th scope="col" className="num">
                        ไปทดสอบอยู่
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownItems.map((it) => {
                      const s = view.get(officeId, it.id)
                      const total = s.good + s.broken
                      return (
                        <tr key={it.id}>
                          <th scope="row">
                            <ItemName item={it} />
                          </th>
                          <td className="num" data-label="ทั้งหมด">
                            <strong>{num(total)}</strong>
                          </td>
                          <td className={`num ${!total ? 'n-zero' : s.good <= 5 ? 'n-warn' : ''}`} data-label="พร้อมใช้">
                            {num(s.good)}
                          </td>
                          <td className={`num ${s.broken ? 'n-danger' : 'n-zero'}`} data-label="เสีย">
                            {s.broken ? num(s.broken) : '–'}
                          </td>
                          <td className={`num ${s.testing ? 'n-warn' : 'n-zero'}`} data-label="ไปทดสอบอยู่">
                            {s.testing ? num(s.testing) : '–'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="t stack-sm">
                  <thead>
                    <tr>
                      <th scope="col">รายการ</th>
                      {view.keys.map((k) => (
                        <th scope="col" className="num" key={k}>
                          {officeName(k)}
                        </th>
                      ))}
                      <th scope="col" className="num">
                        รวม
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownItems.map((it) => (
                      <tr key={it.id}>
                        <th scope="row">
                          <ItemName item={it} />
                          {it.kind === 'give' && (
                            <span className="cell-sub" style={{ marginTop: 3 }}>
                              <span className="badge b-outline">ให้แล้วไม่กลับ</span>
                            </span>
                          )}
                        </th>
                        {view.keys.map((k) => (
                          <StockCell key={k} s={view.get(k, it.id)} label={officeName(k)} />
                        ))}
                        <StockCell s={view.sums.get(it.id) ?? ZERO} label="รวม" />
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <div className="grid grid-2">
            <section className="card" aria-labelledby="ov-trips-title">
              <div className="card-head">
                <h2 id="ov-trips-title">ไปทดสอบ ยังไม่กลับ</h2>
                <span className={`badge ${view.late ? 'b-danger' : 'b-warn'}`}>{num(view.trips.length)}</span>
                <Link className="right small" to="/testing">
                  ดูทั้งหมด
                </Link>
              </div>
              {view.trips.length === 0 ? (
                <p className="ov-none muted small">ไม่มีของที่ไปทดสอบอยู่ตอนนี้</p>
              ) : (
                <ul className="list">
                  {view.trips.slice(0, 8).map((t) => (
                    <li key={t.id} className={t.late ? 'row-danger' : undefined}>
                      <div className="grow">
                        <div className="title">
                          {t.school_name} {t.late > 0 && <span className="badge b-danger">เกินกำหนด {num(t.late)} วัน</span>}
                        </div>
                        <div className="meta">
                          {[
                            data.names.offices.get(t.office_id) ?? t.office_id,
                            t.out_at ? `ออกไป ${dayText(t.out_at)}` : '',
                            t.expected_return_date ? `ควรกลับ ${dayText(t.expected_return_date)}` : '',
                            t.by,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {t.items.length > 0 && (
                          <ul className="ov-chips" aria-label="ของที่พาไป">
                            {t.items.map((x) => (
                              <li className="chip" key={x.item_id}>
                                {itemName(x.item_id)} <b>{num(x.taken)}</b>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {view.trips.length > 8 && (
                <div className="card-foot">
                  <Link className="small" to="/testing">
                    ดูอีก {num(view.trips.length - 8)} นัด
                  </Link>
                </div>
              )}
            </section>

            <section className="card" aria-labelledby="ov-feed-title">
              <div className="card-head">
                <h2 id="ov-feed-title">กิจกรรมล่าสุด</h2>
                <Link className="right small" to="/history">
                  ดูประวัติทั้งหมด
                </Link>
              </div>
              {recentErr ? (
                <div className="ov-none">
                  <span className="small n-danger">โหลดกิจกรรมล่าสุดไม่สำเร็จ </span>
                  <button className="btn btn-sm" type="button" onClick={() => void loadFeed(officeId)}>
                    ลองอีกครั้ง
                  </button>
                </div>
              ) : !recent ? (
                <div className="card-body">
                  <div className="skel" />
                  <div className="skel w-70" />
                </div>
              ) : recent.length === 0 ? (
                <p className="ov-none muted small">ยังไม่มีการบันทึก</p>
              ) : (
                <ul className="list">
                  {recent.map((m) => {
                    const k = typeKeyOf(m)
                    const t = TYPE_INFO[k]
                    const office = m.from_office_id ?? m.to_office_id
                    return (
                      <li key={m.id}>
                        <span className={`feed-icon ${t.tone}`}>
                          <Icon name={FEED_ICON[k]} />
                        </span>
                        <div className="grow">
                          <div>
                            <strong>{data.names.people.get(m.created_by) ?? 'ไม่ทราบชื่อ'}</strong> บันทึก <strong>{t.label}</strong>
                            {' — '}
                            {m.school_name && m.kind !== 'give_school' && k !== 'count_school' ? `${m.school_name} · ` : ''}
                            {describeMovement(m, data.names)}
                          </div>
                          <div className="meta">
                            <time dateTime={m.created_at}>{whenText(m.created_at)}</time>
                            {office && m.kind !== 'transfer' ? ` · ${data.names.offices.get(office) ?? office}` : ''}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
