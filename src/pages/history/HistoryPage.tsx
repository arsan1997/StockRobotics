import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/Toast'
import {
  addDays,
  csvFileName,
  csvRows,
  describeMovement,
  isTypeKey,
  isoDay,
  routeText,
  toCsv,
  TYPE_INFO,
  TYPE_OPTIONS,
  typeKeyOf,
  type MoveRow,
} from '../../lib/history'
import { errorText, loadAll, loadLookups, loadPage, PAGE_SIZE, type Filters, type Lookups } from './data'

const num = (n: number) => n.toLocaleString('th-TH')
const defaults = (): Filters => {
  const today = isoDay(new Date())
  return { from: addDays(today, -30), to: today, office: '', type: '', q: '' }
}
const dateText = (iso: string) => new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
const timeText = (iso: string) => new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export default function HistoryPage() {
  const [lk, setLk] = useState<Lookups | null>(null)
  const [lkErr, setLkErr] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>(defaults)
  const [qInput, setQInput] = useState('')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<{ rows: MoveRow[]; total: number } | null>(null)
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [exporting, setExporting] = useState<number | null>(null)
  const [exportErr, setExportErr] = useState<string | null>(null)
  const [toast, toastNode] = useToast()
  const req = useRef(0)
  const tableRef = useRef<HTMLDivElement>(null)

  const badRange = filters.from && filters.to ? filters.from > filters.to : true

  const loadLk = useCallback(async () => {
    setLkErr(null)
    try {
      setLk(await loadLookups())
    } catch (e) {
      setLkErr(errorText(e))
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    void loadLk()
  }, [loadLk])

  const load = useCallback(async () => {
    if (!lk || badRange) return
    const id = ++req.current
    setBusy(true)
    setErr(null)
    try {
      const d = await loadPage(filters, lk, page)
      if (id !== req.current) return
      // หน้าเกินจำนวน (เช่น มีคนลบตัวกรอง) → กลับไปหน้าสุดท้าย
      if (!d.rows.length && page > 0 && d.total > 0) {
        setPage(Math.max(0, Math.ceil(d.total / PAGE_SIZE) - 1))
        return
      }
      setData(d)
    } catch (e) {
      if (id !== req.current) return
      setErr(errorText(e))
    } finally {
      if (id === req.current) setBusy(false)
    }
  }, [lk, filters, page, badRange])
  useEffect(() => {
    void load()
  }, [load])

  // ค้นหา: รอพิมพ์เสร็จ 400 มิลลิวินาทีก่อนค้น
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.q === qInput ? f : { ...f, q: qInput }))
      setPage(0)
    }, 400)
    return () => clearTimeout(t)
  }, [qInput])

  const setF = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(0)
  }
  const reset = () => {
    setFilters(defaults())
    setQInput('')
    setPage(0)
  }
  const goPage = (p: number) => {
    setPage(p)
    tableRef.current?.scrollIntoView({ block: 'nearest' })
  }

  const doExport = async () => {
    if (!lk || badRange || exporting !== null) return
    setExportErr(null)
    setExporting(0)
    try {
      const rows = await loadAll(filters, lk, (n) => setExporting(n))
      if (!rows.length) {
        toast('ไม่มีรายการตามตัวกรองนี้ ไม่ได้สร้างไฟล์')
        return
      }
      download(toCsv(csvRows(rows, lk.names)), csvFileName(new Date()))
      toast(`ดาวน์โหลดแล้ว ${num(rows.length)} รายการ`)
    } catch (e) {
      setExportErr(errorText(e))
    } finally {
      setExporting(null)
    }
  }

  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const filtered =
    JSON.stringify({ ...filters, q: filters.q.trim() }) !== JSON.stringify(defaults()) || qInput.trim() !== ''
  const firstLoad = !data && busy && !err && !lkErr
  const offices = lk?.offices ?? []

  return (
    <div className="history-page">
      <title>ประวัติ — StockRobotics</title>
      {toastNode}

      <div className="page-head">
        <div>
          <h1>ประวัติ</h1>
          <p className="desc">ทุกการบันทึกในระบบ พร้อมชื่อคนบันทึก — แก้ไขหรือลบไม่ได้</p>
        </div>
        <div className="actions">
          <button className="btn" type="button" onClick={() => void doExport()} disabled={!lk || badRange || exporting !== null}>
            {exporting !== null ? <span className="spinner" aria-hidden="true" /> : <Icon name="download" />}
            {exporting !== null ? `กำลังเตรียมไฟล์…${exporting ? ` (${num(exporting)})` : ''}` : 'ดาวน์โหลด Excel'}
          </button>
        </div>
      </div>

      {exportErr !== null && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>สร้างไฟล์ไม่สำเร็จ</strong> ลองใหม่อีกครั้ง {exportErr}
          </div>
          <button className="btn btn-sm" type="button" onClick={() => void doExport()}>
            <Icon name="refresh" /> ลองอีกครั้ง
          </button>
        </div>
      )}

      <form className="card card-body" style={{ marginBottom: 16 }} role="search" aria-label="ตัวกรองประวัติ" onSubmit={(e) => e.preventDefault()}>
        <div className="filters" style={{ margin: 0 }}>
          <div className="field">
            <label htmlFor="h-from">ตั้งแต่วันที่</label>
            <input
              className="input"
              type="date"
              id="h-from"
              name="from"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => setF({ from: e.target.value })}
              aria-invalid={badRange || undefined}
              aria-describedby={badRange ? 'h-range-err' : undefined}
            />
          </div>
          <div className="field">
            <label htmlFor="h-to">ถึงวันที่</label>
            <input
              className="input"
              type="date"
              id="h-to"
              name="to"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) => setF({ to: e.target.value })}
              aria-invalid={badRange || undefined}
              aria-describedby={badRange ? 'h-range-err' : undefined}
            />
          </div>
          <div className="field">
            <label htmlFor="h-office">สำนักงาน</label>
            <select className="input" id="h-office" name="office" value={filters.office} onChange={(e) => setF({ office: e.target.value })}>
              <option value="">ทุกสำนักงาน</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                  {o.active ? '' : ' (ปิดแล้ว)'}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="h-type">ประเภท</label>
            <select
              className="input"
              id="h-type"
              name="type"
              value={filters.type}
              onChange={(e) => setF({ type: isTypeKey(e.target.value) ? e.target.value : '' })}
            >
              <option value="">ทุกประเภท</option>
              {TYPE_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {TYPE_INFO[k].label}
                </option>
              ))}
            </select>
          </div>
          <div className="field grow">
            <label htmlFor="h-q">ค้นหา</label>
            <div className="input-with-icon">
              <Icon name="search" />
              <input
                className="input"
                id="h-q"
                name="q"
                type="search"
                autoComplete="off"
                maxLength={60}
                placeholder="ชื่อโรงเรียน, อุปกรณ์, หมายเหตุ, คนบันทึก"
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
              />
            </div>
          </div>
        </div>
        {badRange && (
          <p className="small n-danger" id="h-range-err" role="alert" style={{ marginTop: 8 }}>
            {filters.from && filters.to ? '"ตั้งแต่วันที่" ต้องไม่หลัง "ถึงวันที่"' : 'เลือกวันที่ให้ครบทั้ง 2 ช่อง'}
          </p>
        )}
      </form>

      {(lkErr !== null || err !== null) && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>โหลดประวัติไม่สำเร็จ</strong> ลองใหม่อีกครั้ง {lkErr ?? err}
          </div>
          <button className="btn btn-sm" type="button" onClick={() => void (lkErr !== null ? loadLk() : load())}>
            <Icon name="refresh" /> ลองอีกครั้ง
          </button>
        </div>
      )}

      {firstLoad && (
        <div className="card" aria-busy="true">
          <span className="sr-only" role="status">
            กำลังโหลด…
          </span>
          <div className="card-body">
            <div className="skel" />
            <div className="skel" />
            <div className="skel w-70" />
            <div className="skel" />
            <div className="skel w-50" />
          </div>
        </div>
      )}

      {data && !badRange && rows.length === 0 && !busy && (
        <div className="card">
          <div className="empty">
            <Icon name="history" />
            <h3>ไม่พบรายการในช่วงที่เลือก</h3>
            <p>ลองขยายช่วงวันที่ หรือเปลี่ยนตัวกรอง</p>
            {filtered && (
              <button className="btn" type="button" onClick={reset}>
                ล้างตัวกรอง
              </button>
            )}
          </div>
        </div>
      )}

      {data && !badRange && rows.length > 0 && lk && (
        <div className="card" ref={tableRef}>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="ตารางประวัติ" aria-busy={busy || undefined}>
            <table className={`t stack-sm${busy ? ' is-busy' : ''}`}>
              <caption className="sr-only">
                ประวัติการบันทึก หน้า {page + 1} จาก {pages}
              </caption>
              <thead>
                <tr>
                  <th scope="col">วันเวลา</th>
                  <th scope="col">ประเภท</th>
                  <th scope="col">รายละเอียด</th>
                  <th scope="col">สำนักงาน / ปลายทาง</th>
                  <th scope="col">ใครบันทึก</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => {
                  const t = TYPE_INFO[typeKeyOf(m)]
                  return (
                    <tr key={m.id}>
                      <td className="nowrap" data-label="วันเวลา">
                        <time dateTime={m.created_at}>
                          {dateText(m.created_at)}
                          <span className="cell-sub">{timeText(m.created_at)} น.</span>
                        </time>
                      </td>
                      <td data-label="ประเภท">
                        <span className={`badge ${t.tone}`}>{t.label}</span>
                      </td>
                      <td data-label="รายละเอียด" className="h-detail">
                        {describeMovement(m, lk.names)}
                        {m.note && <span className="cell-sub">หมายเหตุ: {m.note}</span>}
                      </td>
                      <td data-label="สำนักงาน / ปลายทาง">{routeText(m, lk.names)}</td>
                      <td data-label="ใครบันทึก">
                        <strong>{lk.names.people.get(m.created_by) ?? 'ไม่ทราบชื่อ'}</strong>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <nav className="card-foot" aria-label="เปลี่ยนหน้าประวัติ">
            <span className="small muted" role="status">
              แสดง {num(page * PAGE_SIZE + 1)}–{num(page * PAGE_SIZE + rows.length)} จาก {num(total)} รายการ
            </span>
            <div className="h-pager">
              <button className="btn btn-sm" type="button" disabled={page === 0 || busy} onClick={() => goPage(page - 1)}>
                ก่อนหน้า
              </button>
              <button className="btn btn-sm" type="button" disabled={page + 1 >= pages || busy} onClick={() => goPage(page + 1)}>
                ถัดไป
              </button>
            </div>
          </nav>
        </div>
      )}
    </div>
  )
}
