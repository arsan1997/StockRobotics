import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/context'
import { supabase } from '../lib/supabase'
import { ROLE_LABEL } from '../auth/types'
import { Icon } from './Icon'
import { PageErrorBoundary } from './PageErrorBoundary'
import { NAV_ADMIN, NAV_MAIN, labelForPath, type NavItem } from './nav'

function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return items.map((i) => (
    <NavLink key={i.to} to={i.to} end={i.to === "/"} className="nav-link" onClick={onNavigate}>
      <Icon name={i.icon} />
      <span>{i.label}</span>
    </NavLink>
  ))
}

/** โครงหน้าหลังเข้าสู่ระบบ: เมนูข้าง (จอใหญ่), แถบบน, แถบล่าง + แผ่นเมนู (มือถือ) */
export function AppShell() {
  const { profile, isAdmin, officeIds, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const sheetRef = useRef<HTMLDialogElement>(null)

  // ชื่อสำนักงานที่เจ้าหน้าที่ดูแล (แสดงในบรรทัดสิทธิ์ เมื่อดูแล 1–2 แห่ง)
  const showOfficeNames = profile?.role === 'staff' && !profile.all_offices && officeIds.length > 0 && officeIds.length <= 2
  const officeKey = officeIds.join(',')
  const [officeNames, setOfficeNames] = useState<{ key: string; names: string[] } | null>(null)
  useEffect(() => {
    if (!showOfficeNames || !supabase) return
    let alive = true
    const ids = officeKey.split(',')
    void supabase
      .from('offices')
      .select('id, name')
      .in('id', ids)
      .then(({ data }) => {
        if (!alive || !data) return
        const byId = new Map((data as { id: string; name: string }[]).map((o) => [o.id, o.name]))
        setOfficeNames({ key: officeKey, names: ids.map((id) => byId.get(id) ?? id) })
      })
    return () => {
      alive = false
    }
  }, [showOfficeNames, officeKey])

  // ปิดแผ่นเมนู แล้วย้ายโฟกัสไปที่เนื้อหาหน้าใหม่ (ให้โปรแกรมอ่านหน้าจอรู้ว่าเปลี่ยนหน้า)
  const closeSheetToContent = () => {
    const sheet = sheetRef.current
    if (sheet?.open) {
      sheet.close()
      document.getElementById('main-content')?.focus()
    }
  }
  useEffect(closeSheetToContent, [location.pathname])

  // URL ที่มี / ท้าย (เช่น /count/) → เปลี่ยนเป็นแบบไม่มี / ให้เมนูไฮไลต์ถูก
  useEffect(() => {
    const p = location.pathname
    if (p.length > 1 && p.endsWith('/')) {
      navigate({ pathname: p.replace(/\/+$/, ''), search: location.search, hash: location.hash }, { replace: true })
    }
  }, [location.pathname, location.search, location.hash, navigate])

  if (!profile) return null

  const name = profile.display_name
  const initial = Array.from(name.trim())[0] ?? '?'
  const roleLabel = ROLE_LABEL[profile.role]
  const scope =
    profile.role !== 'staff' || profile.all_offices
      ? 'ทุกสำนักงาน'
      : showOfficeNames && officeNames?.key === officeKey
        ? officeNames.names.map((n) => n.replace(/^สำนักงาน\s*/, '')).join(', ')
        : officeIds.length > 0
        ? `ดูแล ${officeIds.length} สำนักงาน`
        : 'ยังไม่ได้กำหนดสำนักงาน'
  const roleLine = `${roleLabel} · ${scope}`

  const main4 = NAV_MAIN.slice(0, 4)
  const inMore = !main4.some((i) => location.pathname === i.to || (i.to !== '/' && location.pathname.startsWith(i.to + '/')))

  const handleSignOut = async () => {
    sheetRef.current?.close()
    await signOut()   // RequireAuth จะพาไป /login เอง (ไม่จำหน้าเดิม)
  }

  // คลิกพื้นหลังเพื่อปิด (สำหรับเบราว์เซอร์ที่ยังไม่รองรับ closedby)
  const onSheetClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) e.currentTarget.close()
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        ข้ามไปเนื้อหาหลัก
      </a>

      <aside className="sidebar">
        <div className="sidebar-logo">
          <img src="/school-robotics-logo.webp" alt="School Robotics" width={110} height={40} />
          <div className="app-name">คลังอุปกรณ์กลาง · StockRobotics</div>
        </div>
        <nav aria-label="เมนูหลัก">
          <div className="nav-group">
            <NavLinks items={NAV_MAIN} />
          </div>
          {isAdmin && (
            <div className="nav-group">
              <div className="nav-group-title">สำหรับแอดมิน</div>
              <NavLinks items={NAV_ADMIN} />
            </div>
          )}
        </nav>
        <div className="sidebar-foot">
          <div className="who">
            <span className="avatar" aria-hidden="true">
              {initial}
            </span>
            <div>
              <strong>{name}</strong>
              <br />
              <span className="role-line">{roleLine}</span>
            </div>
          </div>
          <div style={{ marginTop: 8 }}>
            <button type="button" className="link-btn" onClick={() => void handleSignOut()}>
              ออกจากระบบ
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <img className="mobile-logo" src="/school-robotics-logo.webp" alt="" />
          <div className="topbar-title">{labelForPath(location.pathname, isAdmin)}</div>
          <div className="topbar-right">
            <div className="user-chip">
              <span className="name-text" style={{ textAlign: 'right' }}>
                {name}
                <span className="role">{roleLine}</span>
              </span>
              <span className="avatar" title={`${name} (${roleLabel})`} aria-hidden="true">
                {initial}
              </span>
            </div>
          </div>
        </header>

        <main className="content" id="main-content" tabIndex={-1}>
          <PageErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </PageErrorBoundary>
        </main>
      </div>

      <nav className="bottomnav" aria-label="เมนูหลัก (มือถือ)">
        {main4.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/"}>
            <Icon name={i.icon} />
            <span>{i.label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-controls="more-sheet"
          aria-current={inMore ? 'page' : undefined}
          onClick={() => sheetRef.current?.showModal()}
        >
          <Icon name="menu" />
          <span>เมนูอื่น</span>
        </button>
      </nav>

      <dialog
        ref={sheetRef}
        id="more-sheet"
        className="sheet"
        aria-label="เมนูทั้งหมด"
        onClick={onSheetClick}
        {...{ closedby: 'any' }}
      >
        <div className="sheet-grip" />
        <div className="sheet-who">
          <span className="avatar" aria-hidden="true">
            {initial}
          </span>
          <div>
            <strong>{name}</strong>
            <div className="xs muted">{roleLine}</div>
          </div>
          <form method="dialog">
            <button className="btn btn-ghost icon-btn" aria-label="ปิดเมนู" autoFocus>
              <Icon name="x" />
            </button>
          </form>
        </div>
        <nav aria-label="เมนูทั้งหมด">
          <div className="nav-group-title">เมนูหลัก</div>
          <NavLinks items={NAV_MAIN} onNavigate={closeSheetToContent} />
          {isAdmin && (
            <>
              <div className="nav-group-title">สำหรับแอดมิน</div>
              <NavLinks items={NAV_ADMIN} onNavigate={closeSheetToContent} />
            </>
          )}
          <div className="sheet-foot">
            <button type="button" className="nav-link" onClick={() => void handleSignOut()}>
              <Icon name="logout" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </nav>
      </dialog>
    </div>
  )
}
