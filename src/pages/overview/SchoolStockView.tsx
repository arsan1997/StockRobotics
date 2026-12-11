import { useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { RobotChips } from '../../components/RobotChips'
import { isoDay, overdueDays } from '../../lib/history'
import type { GroupType } from '../../lib/robotGroups'
import type { Item, SchoolsView } from './data'

const num = (n: number) => n.toLocaleString('th-TH')
const dayText = (iso: string, year = false) =>
  new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) })

type Sort = 'name' | 'most' | 'nodata'

/** โหมด "ของที่โรงเรียน" ในหน้าภาพรวม */
export function SchoolStockView({
  view,
  items,
  types,
  officeId,
  officeName,
  canEditOffice,
}: {
  view: SchoolsView
  items: Item[]
  types: GroupType[]
  officeId: string
  officeName: (id: string) => string
  canEditOffice: (id: string) => boolean
}) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('name')
  const [onlyData, setOnlyData] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())

  const itemMap = new Map(items.map((i) => [i.id, i]))
  const order = new Map(items.map((i, n) => [i.id, n]))
  const stockOf = (id: string) =>
    (view.stock.get(id) ?? []).filter((x) => itemMap.has(x.item_id)).sort((a, b) => (order.get(a.item_id) ?? 0) - (order.get(b.item_id) ?? 0))
  const sumOf = (id: string) => stockOf(id).reduce((a, x) => a + x.qty, 0)

  const inOffice = view.schools.filter((s) => !officeId || s.office_id === officeId)
  const withData = inOffice.filter((s) => stockOf(s.id).length > 0)
  const pieces = withData.reduce((a, s) => a + sumOf(s.id), 0)
  const broken = withData.reduce((a, s) => a + stockOf(s.id).reduce((x, r) => x + r.broken, 0), 0)
  const robots = withData.reduce(
    (a, s) => a + stockOf(s.id).filter((r) => { const ic = itemMap.get(r.item_id)?.icon; return ic && ic !== 'botley-remote' }).reduce((x, r) => x + r.qty, 0),
    0,
  )
  const noData = inOffice.length - withData.length
  const today = isoDay(new Date())

  const ql = q.trim().toLocaleLowerCase()
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'th')
  const list = inOffice
    .filter((s) => (!ql || s.name.toLocaleLowerCase().includes(ql)) && (!onlyData || stockOf(s.id).length > 0))
    .sort(
      sort === 'most'
        ? (a, b) => sumOf(b.id) - sumOf(a.id) || byName(a, b)
        : sort === 'nodata'
          ? (a, b) => Number(stockOf(a.id).length > 0) - Number(stockOf(b.id).length > 0) || byName(a, b)
          : byName,
    )

  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  if (view.schools.length === 0) {
    return (
      <div className="card">
        <div className="empty">
          <Icon name="school" />
          <h3>ยังไม่มีรายชื่อโรงเรียน</h3>
          <p>รายชื่อโรงเรียนมาจากระบบ edu — ดูที่หน้า "โรงเรียน / สำนักงาน"</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="stats">
        <div className="stat is-blue">
          <div className="label">โรงเรียน{officeId ? `ใน${officeName(officeId)}` : 'ทั้งหมด'}</div>
          <div className="value">{num(inOffice.length)}</div>
          <div className="sub">มีข้อมูลของ {num(withData.length)} แห่ง</div>
        </div>
        <div className="stat is-orange">
          <div className="label">ของที่โรงเรียนรวม</div>
          <div className="value">{num(pieces)}</div>
          <div className="sub">ชิ้น · หุ่น {num(robots)} ตัว</div>
        </div>
        <div className="stat is-danger">
          <div className="label">เสียที่โรงเรียน</div>
          <div className="value">{num(broken)}</div>
          <div className="sub">นับรวมในของที่โรงเรียนแล้ว</div>
        </div>
        <div className="stat is-warn">
          <div className="label">ยังไม่มีข้อมูล</div>
          <div className="value">{num(noData)}</div>
          <div className="sub">โรงเรียน</div>
        </div>
      </div>

      {withData.length === 0 ? (
        <div className="card" style={{ marginBottom: 12 }}>
          <div className="empty">
            <Icon name="school" />
            <h3>ยังไม่มีข้อมูลของที่โรงเรียน</h3>
            <p>
              ข้อมูลของที่โรงเรียนจากระบบเดิม (edu) ยังไม่ได้ย้ายมา — ข้อมูลจะเพิ่มเมื่อ <strong>โอนของให้โรงเรียน</strong> หรือ{' '}
              <strong>ตรวจนับโรงเรียน</strong>
            </p>
            <div className="ov-empty-actions">
              <Link className="btn" to="/move">
                โอนของให้โรงเรียน
              </Link>
              <Link className="btn btn-primary" to="/count?mode=school">
                ตรวจนับโรงเรียน
              </Link>
            </div>
          </div>
        </div>
      ) : (
        noData > 0 && (
          <div className="alert alert-info" style={{ marginBottom: 12 }}>
            <Icon name="info" />
            <div className="grow">
              <strong>{num(noData)} โรงเรียนยังไม่มีข้อมูลของ</strong> — ข้อมูลเดิมจากระบบ edu ยังไม่ได้ย้ายมา ตัวเลขจะเพิ่มเมื่อ "โอนของให้โรงเรียน"
              หรือ "ตรวจนับโรงเรียน"
            </div>
          </div>
        )
      )}

      <div className="filters">
        <div className="field grow">
          <label htmlFor="sq">ค้นหาโรงเรียน</label>
          <div className="input-with-icon">
            <Icon name="search" />
            <input className="input" id="sq" type="search" placeholder="ชื่อโรงเรียน" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="sort">เรียงตาม</label>
          <select className="input" id="sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="name">ชื่อโรงเรียน</option>
            <option value="most">ของมากที่สุด</option>
            <option value="nodata">ยังไม่มีข้อมูลก่อน</option>
          </select>
        </div>
        <label className="check" style={{ paddingBottom: 4 }}>
          <input type="checkbox" id="only-data" checked={onlyData} onChange={(e) => setOnlyData(e.target.checked)} /> <span>เฉพาะที่มีข้อมูลของ</span>
        </label>
      </div>

      <section className="card" aria-labelledby="sch-title">
        <div className="card-head">
          <h2 id="sch-title">
            ของที่โรงเรียน{officeId ? ` — ${officeName(officeId)}` : ' — ทุกสำนักงาน'} ({num(list.length)})
          </h2>
          <span className="right small muted hide-sm">
            <span className="n-danger">เสีย</span> นับรวมในจำนวนแล้ว
          </span>
        </div>
        <ul className="sch-list" aria-labelledby="sch-title">
          {list.length === 0 && (
            <li className="empty" style={{ padding: 24 }}>
              <Icon name="search" />
              <h3>{ql ? 'ไม่พบโรงเรียนตามที่ค้นหา' : onlyData ? 'ยังไม่มีโรงเรียนที่มีข้อมูลของ' : 'ไม่มีโรงเรียนในสำนักงานนี้'}</h3>
            </li>
          )}
          {list.map((s) => {
            const st = stockOf(s.id)
            const has = st.length > 0
            const isOpen = open.has(s.id)
            const last = view.lastCount.get(s.id)
            const trip = view.tripOut.get(s.id)
            const late = trip ? overdueDays(trip.expected_return_date, today) : 0
            const detailId = `sd-${s.id}`
            const total = sumOf(s.id)
            return (
              <li className={`sch${has ? '' : ' no-data'}`} key={s.id}>
                <div className="sch-row">
                  <div>
                    <div className="nm">{s.name}</div>
                    <div className="sub">
                      {!officeId && s.office_id ? `${officeName(s.office_id)} · ` : ''}
                      {s.student_count ? `เด็ก ${num(s.student_count)} คน` : 'ไม่มีข้อมูลเด็ก'}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <RobotChips eduNames={s.robot_types} types={types} variants={view.variants.get(s.id) ?? new Map()} size={18} />
                    </div>
                  </div>
                  <div className="chips">
                    {has ? (
                      st.map((r) => (
                        <span className="chip" key={r.item_id}>
                          {itemMap.get(r.item_id)?.name} <b>{num(r.qty)}</b>
                          {r.broken > 0 && <span className="bk"> เสีย {num(r.broken)}</span>}
                        </span>
                      ))
                    ) : (
                      <span className="small muted">ยังไม่มีข้อมูล</span>
                    )}
                  </div>
                  <div className="tot">
                    {has ? (
                      <>
                        <strong>{num(total)}</strong>
                        <span className="xs muted">ชิ้น</span>
                      </>
                    ) : (
                      <span className="n-zero">–</span>
                    )}
                  </div>
                  <div className="exp">
                    {has ? (
                      <button className="btn btn-sm btn-ghost" type="button" aria-expanded={isOpen} aria-controls={detailId} onClick={() => toggle(s.id)}>
                        {isOpen ? 'ซ่อน' : 'ดูทั้งหมด'}
                      </button>
                    ) : (
                      s.office_id &&
                      canEditOffice(s.office_id) && (
                        <Link className="btn btn-sm btn-ghost" to={`/count?mode=school&school=${encodeURIComponent(s.id)}`}>
                          ตรวจนับ
                        </Link>
                      )
                    )}
                  </div>
                  <div className="meta">
                    <span>
                      {last ? (
                        <>
                          <Icon name="clipboard" className="meta-ic" /> ตรวจนับล่าสุด {dayText(last.at, true)} โดย {last.by}
                        </>
                      ) : has ? (
                        'ยังไม่เคยตรวจนับ (ตัวเลขจากการโอนของ)'
                      ) : (
                        ''
                      )}
                    </span>
                    {trip && (
                      <span className={`badge ${late ? 'b-danger' : 'b-warn'}`}>
                        มีนัดไปทดสอบอยู่
                        {trip.out_at ? ` · ออกไป ${dayText(trip.out_at)}` : ''}
                        {trip.expected_return_date ? ` · ควรกลับ ${dayText(trip.expected_return_date)}` : ''}
                        {late ? ` · เกินกำหนด ${num(late)} วัน` : ''}
                      </span>
                    )}
                  </div>
                </div>
                {has && (
                  <div className="sch-detail" id={detailId} hidden={!isOpen}>
                    <table className="t">
                      <caption className="sr-only">ของที่{s.name}</caption>
                      <thead>
                        <tr>
                          <th scope="col">รายการ</th>
                          <th scope="col" className="num">
                            ทั้งหมด
                          </th>
                          <th scope="col" className="num">
                            เสีย
                          </th>
                          <th scope="col" className="num">
                            ใช้ได้
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {st.map((r) => {
                          const it = itemMap.get(r.item_id)
                          return (
                            <tr key={r.item_id}>
                              <th scope="row">
                                <span className="item-name-cell">
                                  {it?.icon && <img src={`/robots/${it.icon}.svg`} alt="" width={22} height={22} />}
                                  <span>
                                    {it?.name} <span className="muted xs">({it?.unit})</span>
                                  </span>
                                </span>
                              </th>
                              <td className="num">
                                <strong>{num(r.qty)}</strong>
                              </td>
                              <td className={`num ${r.broken ? 'n-danger' : 'n-zero'}`}>{r.broken ? num(r.broken) : '–'}</td>
                              <td className="num">{num(r.qty - r.broken)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th scope="row">รวม</th>
                          <td className="num">{num(total)}</td>
                          <td className="num">{num(st.reduce((a, r) => a + r.broken, 0))}</td>
                          <td className="num">{num(st.reduce((a, r) => a + r.qty - r.broken, 0))}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <div className="card-foot xs muted">ตัวเลขมาจาก "โอนของให้โรงเรียน" และ "ตรวจนับโรงเรียน" · ไม่รวมของที่สำนักงานพาไปทดสอบ</div>
      </section>
    </div>
  )
}
