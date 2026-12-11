import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../../auth/context'
import { ROLE_LABEL } from '../../../auth/types'
import { ConfirmDialog, type ConfirmSpec } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { useToast } from '../../../components/Toast'
import { lastSeenText, type Role } from '../../../lib/userForm'
import { adminUsers, loadUsers, NOT_READY, type Office, type UserRow } from './data'
import { ResetDialog, UserDialog } from './UserDialogs'

const ROLE_BADGE: Record<Role, string> = { admin: 'b-orange', staff: 'b-info', viewer: 'b-muted' }
type Dlg = { kind: 'user'; user: UserRow | null } | { kind: 'reset'; user: UserRow } | null

export default function UsersPage() {
  const { profile } = useAuth()
  const me = profile?.id
  const [users, setUsers] = useState<UserRow[] | null>(null)
  const [offices, setOffices] = useState<Office[]>([])
  const [lastSignIn, setLastSignIn] = useState<Record<string, string | null> | null>(null)
  const [fnErr, setFnErr] = useState<string | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [actionErr, setActionErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [fRole, setFRole] = useState<'' | Role>('')
  const [showOff, setShowOff] = useState(true)
  const [dlg, setDlg] = useState<Dlg>(null)
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null)
  const [toast, toastNode] = useToast()

  const load = useCallback(async () => {
    try {
      const d = await loadUsers()
      setUsers(d.users)
      setOffices(d.offices)
      setLoadErr(null)
    } catch (e) {
      setLoadErr((e as Error).message || 'โหลดรายชื่อผู้ใช้ไม่สำเร็จ')
    }
    // เวลาเข้าใช้ล่าสุดมาจาก Edge Function (ถ้ายังไม่ติดตั้ง รายชื่อยังแสดงได้)
    const r = await adminUsers<{ lastSignIn: Record<string, string | null> }>({ action: 'list' })
    if (r.ok) {
      setLastSignIn(r.data.lastSignIn ?? {})
      setFnErr(null)
    } else {
      setLastSignIn(null)
      setFnErr(r.message)
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const officeName = new Map(offices.map((o) => [o.id, o.name]))
  const ql = q.trim().toLocaleLowerCase()
  const list = (users ?? [])
    .filter((u) => (showOff || u.active) && (!fRole || u.role === fRole) && (!ql || u.display_name.toLocaleLowerCase().includes(ql) || u.username.includes(ql)))
    // บัญชีตัวเองขึ้นก่อน แล้วเรียงตามชื่อ
    .sort((a, b) => Number(b.id === me) - Number(a.id === me) || Number(b.active) - Number(a.active) || a.display_name.localeCompare(b.display_name, 'th'))

  const officeText = (u: UserRow) => {
    if (u.role !== 'staff' || u.all_offices) return 'ทุกสำนักงาน'
    if (!u.officeIds.length) return <span className="n-warn">ยังไม่ได้กำหนด</span>
    return u.officeIds.map((id) => officeName.get(id) ?? id).join(', ')
  }

  const toggle = (u: UserRow) =>
    setConfirm({
      title: u.active ? 'ปิดใช้งานบัญชี?' : 'เปิดใช้งานบัญชี?',
      ok: u.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน',
      okClass: u.active ? 'btn-danger' : 'btn-primary',
      body: u.active ? (
        <p>
          <strong>{u.display_name}</strong> จะล็อกอินไม่ได้ทันที · ประวัติที่เคยบันทึกยังอยู่ครบ และเปิดใช้งานใหม่ได้ภายหลัง
        </p>
      ) : (
        <p>
          <strong>{u.display_name}</strong> จะกลับมาล็อกอินได้ด้วยรหัสเดิม
        </p>
      ),
      fallbackFocus: () => document.getElementById('add-user'),
      onConfirm: async () => {
        setActionErr(null)
        const r = await adminUsers({ action: 'set_active', user_id: u.id, active: !u.active })
        if (!r.ok) return setActionErr(r.message)
        toast(u.active ? 'ปิดใช้งานแล้ว' : 'เปิดใช้งานแล้ว')
        void load()
      },
    })

  return (
    <div className="users-page">
      <title>จัดการผู้ใช้ — StockRobotics</title>
      <div className="page-head">
        <div>
          <h1>จัดการผู้ใช้</h1>
          <p className="desc">สร้างบัญชีให้ทีมงาน กำหนดสิทธิ์และสำนักงานที่ดูแล — ไม่มีการสมัครเอง</p>
        </div>
        <div className="actions">
          <button className="btn btn-primary" type="button" id="add-user" disabled={!users} onClick={() => setDlg({ kind: 'user', user: null })}>
            <Icon name="plus" />
            สร้างบัญชี
          </button>
        </div>
      </div>

      <div className="filters">
        <div className="field grow">
          <label htmlFor="q">ค้นหา</label>
          <div className="input-with-icon">
            <Icon name="search" />
            <input className="input" id="q" type="search" placeholder="ชื่อที่แสดง หรือ ไอดี" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="fr">สิทธิ์</label>
          <select className="input" id="fr" value={fRole} onChange={(e) => setFRole(e.target.value as '' | Role)}>
            <option value="">ทุกระดับ</option>
            <option value="admin">แอดมิน</option>
            <option value="staff">เจ้าหน้าที่</option>
            <option value="viewer">ดูอย่างเดียว</option>
          </select>
        </div>
        <label className="check" style={{ paddingBottom: 4 }}>
          <input type="checkbox" id="show-off" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> แสดงบัญชีที่ปิดใช้งาน
        </label>
      </div>

      {fnErr && (
        <div className="alert alert-warn" role="status" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            {fnErr === NOT_READY ? (
              <>
                <strong>{NOT_READY}</strong> — ดูรายชื่อได้ แต่สร้างบัญชี / แก้สิทธิ์ / รีเซ็ตรหัสผ่าน / ปิดใช้งาน และเวลาเข้าใช้ล่าสุด ยังใช้ไม่ได้
              </>
            ) : (
              <>โหลดเวลาเข้าใช้ล่าสุดไม่สำเร็จ — {fnErr}</>
            )}
          </div>
        </div>
      )}
      {actionErr && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>บันทึกไม่สำเร็จ</strong> — {actionErr}
          </div>
        </div>
      )}
      {loadErr && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" />
          <div className="grow">
            <strong>โหลดรายชื่อผู้ใช้ไม่สำเร็จ</strong> — {loadErr}
          </div>
          <button className="btn btn-sm" type="button" onClick={() => void load()}>
            ลองใหม่
          </button>
        </div>
      )}

      {!users && !loadErr && (
        <div className="card" aria-busy="true">
          <div className="card-body">
            <span className="sr-only" role="status">
              กำลังโหลด…
            </span>
            <div className="skel" />
            <div className="skel w-70" />
            <div className="skel" />
          </div>
        </div>
      )}

      {users && (
        <div className="card">
          <div className="table-wrap">
            <table className="t stack-sm">
              <caption className="sr-only">บัญชีผู้ใช้ทั้งหมด</caption>
              <thead>
                <tr>
                  <th scope="col">ชื่อที่แสดง / ไอดี</th>
                  <th scope="col">สิทธิ์</th>
                  <th scope="col">สำนักงานที่ดูแล</th>
                  <th scope="col">เข้าใช้ล่าสุด</th>
                  <th scope="col">สถานะ</th>
                  <th scope="col">
                    <span className="sr-only">จัดการ</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <tr>
                    <td colSpan={6} className="no-label">
                      <div className="empty" style={{ padding: '24px 12px' }}>
                        <Icon name="users" />
                        <h3>{users.length ? 'ไม่พบบัญชีตามที่เลือก' : 'ยังไม่มีบัญชีผู้ใช้'}</h3>
                        <p>{users.length ? 'ลองเปลี่ยนคำค้นหรือตัวกรอง' : 'กด "สร้างบัญชี" เพื่อเพิ่มทีมงาน'}</p>
                      </div>
                    </td>
                  </tr>
                )}
                {list.map((u) => {
                  const self = u.id === me
                  const seen = lastSignIn ? lastSeenText(lastSignIn[u.id]) : '—'
                  return (
                    <tr key={u.id} className={u.active ? undefined : 'is-hidden-item'}>
                      <th scope="row">
                        <div className="user-cell">
                          <span className="avatar" aria-hidden="true" style={u.active ? undefined : { background: '#A0A7B2' }}>
                            {Array.from(u.display_name.trim())[0] ?? '?'}
                          </span>
                          <div>
                            {u.display_name}
                            {self && <span className="xs muted"> (คุณ)</span>}
                            <span className="cell-sub">{u.username}</span>
                          </div>
                        </div>
                      </th>
                      <td data-label="สิทธิ์">
                        <span className={`badge ${ROLE_BADGE[u.role]}`}>{ROLE_LABEL[u.role]}</span>
                      </td>
                      <td data-label="สำนักงานที่ดูแล">{officeText(u)}</td>
                      <td data-label="เข้าใช้ล่าสุด" className="small muted">
                        {seen}
                      </td>
                      <td data-label="สถานะ">{u.active ? <span className="badge b-ok">ใช้งาน</span> : <span className="badge b-muted">ปิดใช้งาน</span>}</td>
                      <td className="r no-label row-actions">
                        <button className="btn btn-sm btn-ghost" type="button" aria-label={`แก้ไข ${u.display_name}`} onClick={() => setDlg({ kind: 'user', user: u })}>
                          <Icon name="edit" />
                          แก้ไข
                        </button>
                        <button
                          className="btn btn-sm btn-ghost"
                          type="button"
                          aria-label={`รีเซ็ตรหัส ${u.display_name}`}
                          disabled={!u.active}
                          onClick={() => setDlg({ kind: 'reset', user: u })}
                        >
                          <Icon name="key" />
                          รีเซ็ตรหัส
                        </button>
                        {!self && (
                          <button
                            className={`btn btn-sm ${u.active ? 'btn-danger' : 'btn-ghost'}`}
                            type="button"
                            aria-label={`${u.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'} ${u.display_name}`}
                            onClick={() => toggle(u)}
                          >
                            {u.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid grid-3" style={{ marginTop: 16 }}>
        <div className="card card-body small">
          <span className="badge b-orange">แอดมิน</span>
          <p style={{ marginTop: 6 }}>ทำได้ทุกอย่าง ทุกสำนักงาน รวมถึงจัดการอุปกรณ์และผู้ใช้</p>
        </div>
        <div className="card card-body small">
          <span className="badge b-info">เจ้าหน้าที่</span>
          <p style={{ marginTop: 6 }}>โอนของ / ไปทดสอบ / ตรวจนับ ได้เฉพาะสำนักงานที่ดูแล · ดูภาพรวมได้ทุกสำนักงาน</p>
        </div>
        <div className="card card-body small">
          <span className="badge b-muted">ดูอย่างเดียว</span>
          <p style={{ marginTop: 6 }}>ดูตัวเลขและประวัติได้ แต่บันทึกอะไรไม่ได้</p>
        </div>
      </div>

      {dlg?.kind === 'user' && (
        <UserDialog
          user={dlg.user}
          isSelf={!!dlg.user && dlg.user.id === me}
          offices={offices}
          onClosed={() => setDlg(null)}
          onSaved={(created) => {
            toast(created ? 'สร้างบัญชีแล้ว' : 'บันทึกบัญชีแล้ว')
            void load()
          }}
        />
      )}
      {dlg?.kind === 'reset' && (
        <ResetDialog user={dlg.user} onClosed={() => setDlg(null)} onDone={() => toast('ตั้งรหัสผ่านใหม่แล้ว')} onCopied={() => toast('คัดลอกรหัสแล้ว')} />
      )}
      {confirm && <ConfirmDialog spec={confirm} onClosed={() => setConfirm(null)} />}
      {toastNode}
    </div>
  )
}
