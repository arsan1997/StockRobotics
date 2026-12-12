// ผู้ใช้และรหัสผ่าน (เฉพาะแอดมินสูงสุด) — สร้าง/แก้บัญชีผ่าน Edge Function admin-users เท่านั้น
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/context'
import { ROLE_DESC, ROLE_LABEL, type Role } from '../auth/types'
import { useData } from '../state/data'
import { useOnline, usePageHead, useToast } from '../state/ui'
import { supabase } from '../lib/supabase'
import { errMsg } from '../lib/errors'
import { shortOffice } from '../lib/format'
import { Sheet } from '../components/Sheet'
import { Loading } from '../components/parts'

interface UserRow {
  id: string
  username: string
  display_name: string
  role: Role
  all_offices: boolean
  active: boolean
  offices: string[]
}

const ROLES: Role[] = ['super', 'admin', 'staff', 'viewer']
const ID_RE = /^[a-z0-9._-]{3,32}$/

async function callAdmin(body: Record<string, unknown>): Promise<void> {
  if (!supabase) throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
  const { error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    let msg = 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง'
    try {
      const b = await (error as { context?: Response }).context?.json()
      if (b?.error) msg = b.error
    } catch {
      msg = errMsg(error)
    }
    throw new Error(msg)
  }
}

export default function UsersPage() {
  usePageHead('ผู้ใช้และรหัสผ่าน', { back: true })
  const { isSuper } = useAuth()
  const d = useData()
  const [users, setUsers] = useState<UserRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [edit, setEdit] = useState<UserRow | 'new' | null>(null)

  const load = useCallback(async () => {
    if (!supabase) return
    const [p, po] = await Promise.all([
      supabase.from('profiles').select('id, username, display_name, role, all_offices, active').order('display_name'),
      supabase.from('profile_offices').select('user_id, office_id'),
    ])
    if (p.error || po.error) {
      setErr(errMsg(p.error ?? po.error, 'โหลดรายชื่อผู้ใช้ไม่สำเร็จ'))
      return
    }
    const offs = (po.data ?? []) as { user_id: string; office_id: string }[]
    setUsers(
      ((p.data ?? []) as Omit<UserRow, 'offices'>[]).map((u) => ({
        ...u,
        offices: offs.filter((o) => o.user_id === u.id).map((o) => o.office_id),
      })),
    )
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  if (!isSuper) return <div className="empty">เฉพาะแอดมินสูงสุด</div>
  return (
    <>
      <button className="add" type="button" style={{ marginTop: 8 }} onClick={() => setEdit('new')}>
        ＋ เพิ่มผู้ใช้
      </button>
      {err && <div className="errline" role="alert">{err}</div>}
      {!users ? (
        !err && <Loading />
      ) : (
        <>
          <div className="count-line">{users.length} บัญชี</div>
          <section>
            {users.map((u) => (
              <button key={u.id} className={`line tap${u.active ? '' : ' off'}`} type="button" onClick={() => setEdit(u)}>
                <div className="avatar">{u.display_name.slice(0, 1)}</div>
                <div className="nm">
                  {u.display_name}
                  <span>
                    ไอดี {u.username}
                    {u.role === 'staff'
                      ? ` · ดูแล ${u.all_offices ? 'ทุกสำนักงาน' : u.offices.map((o) => shortOffice(d.officeName(o))).join(', ') || '—'}`
                      : ''}
                    {u.active ? '' : ' · ปิดใช้งาน'}
                  </span>
                </div>
                <span className={`tag ${u.role}`}>{ROLE_LABEL[u.role]}</span>
              </button>
            ))}
          </section>
        </>
      )}
      <UserSheet
        user={edit}
        onClose={() => setEdit(null)}
        onSaved={async () => {
          setEdit(null)
          await Promise.all([load(), d.reload()])
        }}
      />
    </>
  )
}

function UserSheet({ user, onClose, onSaved }: { user: UserRow | 'new' | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const d = useData()
  const { user: me } = useAuth()
  const toast = useToast()
  const online = useOnline()
  const isNew = user === 'new'
  const u = user && user !== 'new' ? user : null
  const [name, setName] = useState('')
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [role, setRole] = useState<Role>('staff')
  const [offices, setOffices] = useState<string[]>([])
  const [active, setActive] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    setName(u?.display_name ?? '')
    setId(u?.username ?? '')
    setPw('')
    setShowPw(false)
    setRole(u?.role ?? 'staff')
    setOffices(u?.offices ?? [])
    setActive(u?.active ?? true)
    setErr(null)
    setBusy(false)
  }, [user, u])

  const gen = () => {
    const c = 'abcdefghjkmnpqrstuvwxyz23456789'
    setPw(Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => c[n % c.length]).join(''))
    setShowPw(true)
  }

  const save = async () => {
    const nm = name.trim()
    const uid = id.trim().toLowerCase()
    if (!nm) return setErr('กรุณาใส่ชื่อที่แสดง')
    if (isNew && !ID_RE.test(uid)) return setErr('ไอดีใช้ได้เฉพาะภาษาอังกฤษตัวเล็ก ตัวเลข จุด ขีด (3–32 ตัว)')
    if ((isNew || pw) && pw.length < 8) return setErr('รหัสผ่านต้องมีอย่างน้อย 8 ตัว')
    if (role === 'staff' && !offices.length && !u?.all_offices) return setErr('เลือกสำนักงานที่ดูแลอย่างน้อย 1 ที่')
    setBusy(true)
    setErr(null)
    try {
      const officeArgs = { all_offices: role === 'staff' && !!u?.all_offices && !offices.length, office_ids: role === 'staff' ? offices : [] }
      if (isNew) {
        await callAdmin({ action: 'create', username: uid, display_name: nm, password: pw, role, ...officeArgs })
        toast('สร้างบัญชีแล้ว · ส่งไอดีและรหัสผ่านให้ผู้ใช้เอง')
      } else if (u) {
        await callAdmin({ action: 'update', user_id: u.id, display_name: nm, role, ...officeArgs })
        if (pw) await callAdmin({ action: 'reset_password', user_id: u.id, password: pw })
        if (active !== u.active) await callAdmin({ action: 'set_active', user_id: u.id, active })
        toast(pw ? 'บันทึกและเปลี่ยนรหัสผ่านแล้ว' : 'บันทึกแล้ว')
      }
      await onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Sheet open={!!user} onClose={onClose} label={isNew ? 'เพิ่มผู้ใช้' : 'แก้ผู้ใช้'}>
      <div className="sheet-h">{isNew ? 'เพิ่มผู้ใช้' : 'แก้ผู้ใช้'}</div>
      <label className="fld">
        <span>ชื่อที่แสดง</span>
        <input type="text" maxLength={60} value={name} placeholder="เช่น สมหญิง" onChange={(e) => setName(e.target.value)} />
        <small>ชื่อนี้จะขึ้นในประวัติว่าใครเป็นคนบันทึก</small>
      </label>
      <label className="fld">
        <span>ไอดี (ใช้ตอนเข้าสู่ระบบ)</span>
        <input
          type="text"
          value={id}
          readOnly={!isNew}
          placeholder="เช่น somying.pn"
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setId(e.target.value)}
        />
        <small>{isNew ? 'ภาษาอังกฤษตัวเล็กหรือตัวเลข ไม่มีเว้นวรรค' : 'ไอดีเปลี่ยนไม่ได้'}</small>
      </label>
      <div className="fld">
        <span>{isNew ? 'รหัสผ่าน' : 'ตั้งรหัสผ่านใหม่'}</span>
        <div className="pw">
          <input
            type={showPw ? 'text' : 'password'}
            aria-label="รหัสผ่าน"
            value={pw}
            placeholder={isNew ? 'อย่างน้อย 8 ตัว' : 'เว้นว่างถ้าไม่เปลี่ยน'}
            autoComplete="new-password"
            onChange={(e) => setPw(e.target.value)}
          />
          <button type="button" onClick={() => setShowPw((s) => !s)}>
            {showPw ? 'ซ่อน' : 'แสดง'}
          </button>
          <button type="button" onClick={gen}>
            สุ่ม
          </button>
        </div>
        <small>{isNew ? 'ส่งไอดีและรหัสผ่านนี้ให้ผู้ใช้เอง' : 'ผู้ใช้ลืมรหัสผ่าน ตั้งใหม่ตรงนี้แล้วแจ้งเขา'}</small>
      </div>
      <div className="fld">
        <span>ระดับสิทธิ์</span>
        <div className="seg roles" role="radiogroup">
          {ROLES.map((r) => (
            <label key={r}>
              <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} />
              <span>{ROLE_LABEL[r]}</span>
            </label>
          ))}
        </div>
        <small>{ROLE_DESC[role]}</small>
      </div>
      {role === 'staff' && (
        <div className="fld">
          <span>สำนักงานที่ดูแล (เลือกได้หลายที่)</span>
          <div className="pick">
            {d.activeOffices.map((o) => (
              <label key={o.id}>
                <input
                  type="checkbox"
                  checked={offices.includes(o.id)}
                  onChange={(e) => setOffices((s) => (e.target.checked ? [...s, o.id] : s.filter((x) => x !== o.id)))}
                />
                <span>{shortOffice(o.name)}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {!isNew && u?.id !== me?.id && (
        <label className="switch">
          <span>
            เปิดใช้งาน
            <br />
            <small style={{ color: 'var(--muted)', fontSize: 12 }}>ปิดแล้วเข้าสู่ระบบไม่ได้ แต่ประวัติยังอยู่</small>
          </span>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        </label>
      )}
      {err && <div className="errline" role="alert">{err}</div>}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={onClose}>
          ยกเลิก
        </button>
        <button type="button" className="btn main" disabled={busy || !online} onClick={save}>
          {busy ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
      </div>
    </Sheet>
  )
}
