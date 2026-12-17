// โครงหน้าจอ: หัว (โลโก้/ชื่อ/ปุ่มกลับ + เลือกสำนักงาน) · แถบไม่มีเน็ต · เนื้อหา · เมนู 5 ปุ่ม
import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/context'
import { isFormPath, useData } from '../state/data'
import { useUi } from '../state/ui'
import { PageErrorBoundary } from './PageErrorBoundary'
import { Svg } from './Icon'
import { errMsg } from '../lib/errors'
import { SHOW_TRIPS } from '../lib/features'
import { hhmm, shortOffice } from '../lib/format'

const TABS = [
  { key: 'stock', label: 'สต็อก', icon: 'stock', to: '/' },
  { key: 'schools', label: 'โรงเรียน', icon: 'school', to: '/schools' },
  { key: 'test', label: 'ทดสอบ', icon: 'test', to: '/test' },
  { key: 'history', label: 'ประวัติ', icon: 'history', to: '/history' },
  { key: 'settings', label: 'ตั้งค่า', icon: 'settings', to: '/settings' },
] as const

function tabOf(path: string) {
  if (/^\/(test|tripedit|back)/.test(path)) return 'test'
  if (/^\/school/.test(path)) return 'schools'
  if (path.startsWith('/history')) return 'history'
  if (path.startsWith('/settings')) return 'settings'
  return 'stock'
}

function OfficeSelect() {
  const { head, confirmLeave } = useUi()
  const { office, setOffice, activeOffices } = useData()
  const { canEditOffice, role, officeIds } = useAuth()
  const mode = head.offices ?? 'none'
  const editable = activeOffices.filter((o) => canEditOffice(o.id))

  // หน้าที่ต้องบันทึก: ถ้าสำนักงานที่เลือกอยู่บันทึกไม่ได้ ให้เลือกแห่งที่บันทึกได้แทน
  useEffect(() => {
    if (mode === 'edit' && editable.length && !editable.some((o) => o.id === office)) setOffice(editable[0].id)
  }, [mode, editable, office, setOffice])

  if (mode === 'none') return null
  const list = mode === 'edit' ? editable : [{ id: 'all', name: 'ทุกสำนักงาน', active: true }, ...activeOffices]
  if (!list.length) return null
  const mine = (id: string) => role === 'staff' && officeIds.includes(id)
  const label = (o: { id: string; name: string }) => `${mine(o.id) ? '★ ' : ''}${o.id === 'all' ? o.name : shortOffice(o.name)}`
  return (
    <div className="chips">
      {list.length === 1 ? (
        <div className="osel one">
          <span>สำนักงาน</span>
          <b>{label(list[0])}</b>
        </div>
      ) : (
        <label className="osel">
          <span>สำนักงาน</span>
          <select aria-label="เลือกสำนักงาน" value={list.some((o) => o.id === office) ? office : list[0].id} onChange={(e) => {
            if (confirmLeave()) setOffice(e.target.value)
          }}>
            {list.map((o) => (
              <option key={o.id} value={o.id}>
                {label(o)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

/** ดึงข้อมูลล่าสุดทันที (ไม่แสดงในหน้ากรอกข้อมูลและตั้งค่า) */
function RefreshButton() {
  const { latest } = useData()
  const { toast } = useUi()
  const [busy, setBusy] = useState(false)
  const refresh = async () => {
    if (busy) return
    setBusy(true)
    try {
      const { raw, fresh } = await latest()
      if (isFormPath(window.location.pathname)) return // เข้าหน้ากรอกไปแล้ว: ข้อมูลชุดนี้ไม่ได้ใช้
      toast(fresh ? `ข้อมูลล่าสุดแล้ว · ${hhmm(new Date(raw.loadedAt))} น.` : `ดึงไม่ได้ ตรวจสอบอินเทอร์เน็ต · ยังเป็นข้อมูลเมื่อ ${hhmm(new Date(raw.loadedAt))} น.`)
    } catch (e) {
      toast(errMsg(e, 'ดึงข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button className={`refresh${busy ? ' busy' : ''}`} type="button" aria-label="ดึงข้อมูลล่าสุด" title="ดึงข้อมูลล่าสุด" aria-busy={busy} onClick={() => void refresh()}>
      <Svg name="sync" />
    </button>
  )
}

export function Shell() {
  const { head, online, confirmLeave } = useUi()
  const data = useData()
  const loc = useLocation()
  const nav = useNavigate()
  const tab = tabOf(loc.pathname)

  const goBack = () => {
    if (!confirmLeave()) return
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) nav(-1)
    else nav(TABS.find((t) => t.key === tab)?.to ?? '/')
  }

  return (
    <div className="app">
      <header id="hdr" className={head.back ? 'sub' : ''}>
        <div className="wrap">
          <div className="bar">
            <button className="back" type="button" aria-label="กลับ" onClick={goBack}>
              ‹
            </button>
            <img src="/school-robotics-logo.webp" alt="" />
            <h1>{head.title}</h1>
            {data.status === 'ready' && tab !== 'settings' && !isFormPath(loc.pathname) && <RefreshButton />}
          </div>
          <OfficeSelect />
        </div>
        {!online && (
          <div className="offline-bar" role="status" style={{ display: 'block' }}>
            <div className="wrap">
              <Svg name="offline" />
              <div>
                ไม่มีอินเทอร์เน็ต <span>· ดูข้อมูลล่าสุดได้ แต่บันทึกไม่ได้จนกว่าจะต่อเน็ต</span>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="wrap" id="view">
        <PageErrorBoundary resetKey={loc.pathname}>
          {data.status === 'loading' ? (
            <p className="loading" role="status">
              <span className="spinner" aria-hidden="true" /> กำลังโหลดข้อมูล…
            </p>
          ) : data.status === 'error' ? (
            <div className="page-error" role="alert">
              <b>โหลดข้อมูลไม่สำเร็จ</b>
              <p>{data.error}</p>
              <button className="btn main" type="button" onClick={() => void data.reload()}>
                ลองใหม่
              </button>
            </div>
          ) : (
            <Outlet />
          )}
        </PageErrorBoundary>
      </main>

      <nav aria-label="เมนูหลัก">
        <div className="wrap">
          <div className="brand">
            <img src="/school-robotics-logo.webp" alt="School Robotics" />
            <span>สต็อกหุ่นยนต์</span>
          </div>
          {TABS.filter((t) => SHOW_TRIPS || t.key !== 'test').map((t) => (
            <button
              key={t.key}
              type="button"
              className={tab === t.key ? 'on' : ''}
              aria-current={tab === t.key ? 'page' : undefined}
              onClick={() => {
                if (confirmLeave()) nav(t.to)
              }}
            >
              <Svg name={t.icon} />
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}
