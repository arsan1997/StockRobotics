// หน้าแรก: หุ่นที่อยู่ที่สำนักงาน + การ์ดหุ่น 4 ชนิด + ปุ่มอัปเดตสต็อก / โอนของ
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/context'
import { useData } from '../state/data'
import { usePageHead } from '../state/ui'
import { fmt } from '../lib/format'
import { groupItems, kitRows, variantLabel } from '../lib/kit'
import { Ico, RobotImg, Svg } from '../components/Icon'

export const officeTitle = (office: string, name: (id: string) => string) => (office === 'all' ? 'ทุกสำนักงาน' : name(office))

function ReadOnlyNote() {
  const { role, officeIds } = useAuth()
  const { setOffice, officeName } = useData()
  return (
    <div className="ro">
      <b>{role === 'viewer' ? 'บัญชีนี้ดูได้อย่างเดียว' : 'คุณดูได้อย่างเดียวที่สำนักงานนี้'}</b>
      <span>{role === 'viewer' ? 'ถ้าต้องบันทึกของ ติดต่อแอดมิน' : 'บันทึกได้เฉพาะสำนักงานที่ดูแล'}</span>
      {role === 'staff' && officeIds[0] && (
        <button className="link" type="button" onClick={() => setOffice(officeIds[0])}>
          ไปที่ {officeName(officeIds[0])} ›
        </button>
      )}
    </div>
  )
}

function ActionButtons({ group }: { group?: string }) {
  const nav = useNavigate()
  const q = group ? `/${group}` : ''
  return (
    <div className="twin2">
      <button type="button" onClick={() => nav(`/count${q}`)}>
        <span className="hico" style={{ background: '#F1F2F4', color: '#1F2328' }}>
          <Svg name="edit" />
        </span>
        <div>
          <b>อัปเดตสต็อก</b>
          <small>ได้ของใหม่ · หาย · เสีย · นับใหม่</small>
        </div>
      </button>
      <button type="button" onClick={() => nav(`/move${q}`)}>
        <span className="hico" style={{ background: '#EEF1FA', color: '#3F5AA8' }}>
          <Svg name="move" />
        </span>
        <div>
          <b>โอนของ</b>
          <small>ส่งให้สำนักงานอื่น</small>
        </div>
      </button>
    </div>
  )
}

export default function StockPage() {
  usePageHead('สต็อกหุ่นยนต์', { offices: 'all' })
  const d = useData()
  const { role, canEditOffice } = useAuth()
  const nav = useNavigate()
  const office = d.office
  const groups = d.groups.map((g) => {
    const { robots } = groupItems(d.items, d.lines, g.key)
    return {
      g,
      robots,
      n: robots.reduce((a, r) => a + d.officeQty(office, r.id), 0),
      out: robots.reduce((a, r) => a + d.officeOut(office, r.id), 0),
    }
  })
  const total = groups.reduce((a, x) => a + x.n, 0)
  const outTotal = groups.reduce((a, x) => a + x.out, 0)
  const schools = d.schools.filter((s) => s.active && (office === 'all' || s.office_id === office))
  const canAct = role !== 'viewer' && (office === 'all' || canEditOffice(office))

  return (
    <>
      <section className="hero">
        <div className="label">หุ่นที่อยู่ที่{officeTitle(office, d.officeName)}</div>
        <div className="big">
          {fmt(total)}
          <small>ตัว</small>
        </div>
        {outTotal > 0 && (
          <button className="outnote" type="button" onClick={() => nav('/test')}>
            + ไปทดสอบอยู่ {fmt(outTotal)} ตัว ›
          </button>
        )}
      </section>
      <section className="grid">
        {groups.map(({ g, robots, n, out }) => {
          const inner = (
            <>
              <div className="top">
                <RobotImg img={g.img} />
                <i>›</i>
              </div>
              <div className="name">{g.name}</div>
              <div className="num">
                {fmt(n)}
                <small>ตัว</small>
              </div>
              {robots.length > 1 && (
                <div className="split">
                  {robots.map((r) => (
                    <div key={r.id}>
                      <span>{r.name.replace(/^หุ่น(แบบ)?/, '')}</span>
                      <b>{fmt(d.officeQty(office, r.id))}</b>
                    </div>
                  ))}
                </div>
              )}
              {out > 0 && <div className="outc">ไปทดสอบ {fmt(out)}</div>}
            </>
          )
          return (
            <button key={g.key} type="button" className={`card${n ? '' : ' zero'}`} onClick={() => nav(`/office/${g.key}`)}>
              {inner}
            </button>
          )
        })}
      </section>
      <div className="lower">
        <div className="colB">
          {office !== 'all' && !canEditOffice(office) && <ReadOnlyNote />}
          {role === 'viewer' && office === 'all' && <ReadOnlyNote />}
          {canAct && <ActionButtons />}
        </div>
        <div className="colA">
          <button className="go" type="button" style={{ marginTop: 12 }} onClick={() => nav('/schools')}>
            <div>
              <b>ดูโรงเรียน</b>
              <span>
                {officeTitle(office, d.officeName)} · {fmt(schools.length)} โรงเรียน
              </span>
            </div>
            <i>›</i>
          </button>
        </div>
      </div>
    </>
  )
}

/** หุ่น 1 ชนิดของสำนักงาน + อุปกรณ์ */
export function OfficeGroupPage() {
  const { group = '' } = useParams()
  const d = useData()
  const { role, canEditOffice } = useAuth()
  const g = d.groupByKey.get(group)
  usePageHead(g?.name ?? 'สต็อก', { back: true, offices: 'all' })
  if (!g) return <div className="empty">ไม่พบชนิดหุ่นนี้</div>
  const office = d.office
  return (
    <>
      <GroupDetail
        group={g.key}
        title={officeTitle(office, d.officeName)}
        qty={(id) => d.officeQty(office, id)}
        out={(id) => d.officeOut(office, id)}
      />
      {office !== 'all' && role !== 'viewer' && canEditOffice(office) && <ActionButtons group={g.key} />}
    </>
  )
}

/** รายละเอียดหุ่น 1 ชนิด (ใช้ทั้งสำนักงานและโรงเรียน) */
export function GroupDetail({
  group, title, qty, out,
}: {
  group: string
  title: string
  qty: (itemId: string) => number
  out?: (itemId: string) => number
}) {
  const d = useData()
  const g = d.groupByKey.get(group)!
  const { robots } = groupItems(d.items, d.lines, group)
  const rows = kitRows(d.items, d.lines, group)
  const n = robots.reduce((a, r) => a + qty(r.id), 0)
  const q = (v: number, unit: string) => (
    <div className={`q${v ? '' : ' nil'}`}>
      {fmt(v)}
      <small>{unit}</small>
    </div>
  )
  return (
    <>
      <section className="robot-h">
        <RobotImg img={g.img} />
        <div>
          <h2>{g.name}</h2>
          <p>{title}</p>
        </div>
      </section>
      <div className="group">หุ่น · รวม {fmt(n)} ตัว</div>
      <section>
        {robots.map((r) => (
          <div className="line" key={r.id}>
            <Ico name="robot" />
            <div className="nm">
              {r.name}
              {out && out(r.id) > 0 && <span>ไปทดสอบอยู่ {fmt(out(r.id))}</span>}
            </div>
            {q(qty(r.id), 'ตัว')}
          </div>
        ))}
      </section>
      <div className="group">อุปกรณ์ที่มากับหุ่น</div>
      <section>
        {rows.map(({ line, items }) => {
          const tot = items.reduce((a, i) => a + qty(i.id), 0)
          const forRobot = line.for_code ? d.items.find((i) => i.code === line.for_code) : null
          return (
            <div className="line" key={line.id}>
              <Ico name={line.icon} />
              <div className="nm">
                {line.name}
                {items.length > 1 ? (
                  <span>{items.map((i) => `${variantLabel(i, line)} ${fmt(qty(i.id))}`).join(' · ')}</span>
                ) : forRobot ? (
                  <span>สำหรับ{forRobot.name.replace(/^หุ่น/, '')}</span>
                ) : null}
              </div>
              {q(tot, line.unit)}
            </div>
          )
        })}
        {!rows.length && <p className="hint">ยังไม่มีอุปกรณ์ในชุดนี้</p>}
      </section>
    </>
  )
}
