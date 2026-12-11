import { useRef, useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { useModalDialog } from '../../../components/useModalDialog'
import { generatePassword, normalizeUsername, validateUser, type Role, type UserFormErrors } from '../../../lib/userForm'
import { adminUsers, type Office, type UserRow } from './data'

const closedBy = (v: 'any' | 'closerequest' | 'none') => ({ closedby: v }) as Record<string, string>

function ErrorBox({ title, text }: { title: string; text: string | null }) {
  if (!text) return null
  return (
    <div className="alert alert-danger" role="alert">
      <Icon name="alert" />
      <div className="grow">
        <strong>{title}</strong> — {text}
      </div>
    </div>
  )
}

const ROLE_OPTS: { v: Role; t: string; d: string }[] = [
  { v: 'admin', t: 'แอดมิน', d: 'ทุกอย่าง ทุกสำนักงาน' },
  { v: 'staff', t: 'เจ้าหน้าที่', d: 'บันทึกได้เฉพาะสำนักงานที่เลือก' },
  { v: 'viewer', t: 'ดูอย่างเดียว', d: 'บันทึกไม่ได้' },
]

/* ================= สร้าง / แก้ไขบัญชี ================= */
export function UserDialog({
  user,
  isSelf,
  offices,
  onSaved,
  onClosed,
}: {
  user: UserRow | null
  isSelf: boolean
  offices: Office[]
  onSaved: (created: boolean) => void
  onClosed: () => void
}) {
  const { ref, close } = useModalDialog(onClosed)
  const edit = !!user
  const [username, setUsername] = useState(user?.username ?? '')
  const [displayName, setDisplayName] = useState(user?.display_name ?? '')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>(user?.role ?? 'staff')
  const [allOffices, setAllOffices] = useState(user?.all_offices ?? false)
  const [officeIds, setOfficeIds] = useState<string[]>(user?.officeIds ?? [])
  const [errs, setErrs] = useState<UserFormErrors>({})
  const [serverErr, setServerErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const idRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const pwRef = useRef<HTMLInputElement>(null)
  const offRef = useRef<HTMLDivElement>(null)

  // แอดมิน = ทุกสำนักงานอัตโนมัติ · ดูอย่างเดียว = ดูได้ทุกสำนักงาน ไม่ต้องเลือก
  const officesOff = role !== 'staff'
  const allChecked = role === 'admin' || (role === 'staff' && allOffices)
  const values = { username, displayName, password, role, allOffices, officeIds }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const v = validateUser(values, edit ? 'edit' : 'create')
    setErrs(v)
    if (v.username) return idRef.current?.focus()
    if (v.displayName) return nameRef.current?.focus()
    if (v.password) return pwRef.current?.focus()
    if (v.offices) return offRef.current?.querySelector('input')?.focus()
    setServerErr(null)
    setBusy(true)
    const common = {
      display_name: displayName.replace(/\s+/g, ' ').trim(),
      role,
      all_offices: role === 'staff' && allOffices,
      office_ids: role === 'staff' && !allOffices ? officeIds : [],
    }
    const r = edit
      ? await adminUsers({ action: 'update', user_id: user!.id, ...common })
      : await adminUsers({ action: 'create', username: normalizeUsername(username), password, ...common })
    setBusy(false)
    if (!r.ok) {
      setServerErr(r.message)
      if (/ไอดี/.test(r.message)) {
        setErrs((x) => ({ ...x, username: r.message }))
        idRef.current?.focus()
      }
      return
    }
    onSaved(!edit)
    close()
  }

  return (
    <dialog ref={ref} className="dlg wide" aria-labelledby="u-title" onCancel={(e) => busy && e.preventDefault()} {...closedBy('closerequest')}>
      <div className="dlg-head">
        <h1 id="u-title">{edit ? `แก้ไขบัญชี: ${user!.display_name}` : 'สร้างบัญชี'}</h1>
      </div>
      <form noValidate onSubmit={onSubmit}>
        <div className="dlg-body stack">
          <ErrorBox title={edit ? 'บันทึกไม่สำเร็จ' : 'สร้างบัญชีไม่สำเร็จ'} text={serverErr} />
          <div className="form-row">
            <div className={`field${errs.username ? ' has-error' : ''}`}>
              <label htmlFor="u-id">
                ไอดี (ใช้ล็อกอิน) <span className="req">*</span>
              </label>
              <input
                ref={idRef}
                className="input"
                id="u-id"
                name="username"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                placeholder="เช่น phum.kk"
                maxLength={32}
                value={username}
                disabled={edit}
                data-autofocus={edit ? undefined : ''}
                aria-invalid={!!errs.username || undefined}
                aria-describedby="u-id-hint u-id-err"
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
              />
              <span className="hint" id="u-id-hint">
                ภาษาอังกฤษ ตัวเลข จุด ขีด · เปลี่ยนภายหลังไม่ได้
              </span>
              <span className="err" id="u-id-err">
                {errs.username}
              </span>
            </div>
            <div className={`field${errs.displayName ? ' has-error' : ''}`}>
              <label htmlFor="u-name">
                ชื่อที่แสดง <span className="req">*</span>
              </label>
              <input
                ref={nameRef}
                className="input"
                id="u-name"
                name="display_name"
                autoComplete="off"
                placeholder="เช่น ภูมิ"
                maxLength={60}
                value={displayName}
                data-autofocus={edit ? '' : undefined}
                aria-invalid={!!errs.displayName || undefined}
                aria-describedby="u-name-hint u-name-err"
                onChange={(e) => setDisplayName(e.target.value)}
              />
              <span className="hint" id="u-name-hint">
                แสดงในประวัติว่าใครบันทึก
              </span>
              <span className="err" id="u-name-err">
                {errs.displayName}
              </span>
            </div>
          </div>

          {!edit && (
            <div className={`field${errs.password ? ' has-error' : ''}`}>
              <label htmlFor="u-pw">
                รหัสผ่านเริ่มต้น <span className="req">*</span>
              </label>
              <div className="input-group">
                <input
                  ref={pwRef}
                  className="input"
                  id="u-pw"
                  name="new-password"
                  type="text"
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder="อย่างน้อย 8 ตัว"
                  maxLength={72}
                  value={password}
                  aria-invalid={!!errs.password || undefined}
                  aria-describedby="u-pw-hint u-pw-err"
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button className="btn" type="button" onClick={() => setPassword(generatePassword())}>
                  <Icon name="refresh" />
                  สุ่มให้
                </button>
              </div>
              <span className="hint" id="u-pw-hint">
                ส่งให้เจ้าตัวทางช่องทางส่วนตัว · ระบบเก็บแบบเข้ารหัส แอดมินดูย้อนหลังไม่ได้
              </span>
              <span className="err" id="u-pw-err">
                {errs.password}
              </span>
            </div>
          )}

          <div className="field">
            <span className="label" id="u-role-lbl">
              ระดับสิทธิ์ <span className="req">*</span>
            </span>
            <div className="choice choice-3" role="radiogroup" aria-labelledby="u-role-lbl" aria-describedby={isSelf ? 'u-role-self' : undefined}>
              {ROLE_OPTS.map((o) => {
                const locked = isSelf && o.v !== 'admin'
                return (
                  <label key={o.v} className={locked ? 'is-disabled' : undefined}>
                    <input type="radio" name="role" value={o.v} checked={role === o.v} disabled={locked} onChange={() => setRole(o.v)} />
                    <span>
                      <span className="t">{o.t}</span>
                      <span className="d">{o.d}</span>
                    </span>
                  </label>
                )
              })}
            </div>
            {isSelf && (
              <span className="hint" id="u-role-self">
                ลดสิทธิ์บัญชีของตัวเองไม่ได้ — ให้แอดมินคนอื่นเป็นคนแก้
              </span>
            )}
          </div>

          <div className={`field${errs.offices ? ' has-error' : ''}`}>
            <span className="label" id="u-off-lbl">
              สำนักงานที่ดูแล <span className="req">*</span>
            </span>
            <div
              className={`office-checks${officesOff ? ' is-disabled' : ''}`}
              ref={offRef}
              role="group"
              aria-labelledby="u-off-lbl"
              aria-describedby="off-hint u-off-err"
            >
              <label className="check all">
                <input type="checkbox" name="all-offices" checked={allChecked} disabled={officesOff} onChange={(e) => setAllOffices(e.target.checked)} /> ทุกสำนักงาน
                (รวมสำนักงานที่เพิ่มในอนาคต)
              </label>
              {offices.map((o) => (
                <label className="check" key={o.id}>
                  <input
                    type="checkbox"
                    name={`office-${o.id}`}
                    checked={allChecked || officeIds.includes(o.id)}
                    disabled={officesOff || allChecked}
                    onChange={(e) => setOfficeIds((ids) => (e.target.checked ? [...ids, o.id] : ids.filter((x) => x !== o.id)))}
                  />{' '}
                  {o.name}
                </label>
              ))}
            </div>
            <span className="hint" id="off-hint">
              {role === 'admin' ? 'แอดมินดูแลทุกสำนักงานอัตโนมัติ' : role === 'viewer' ? 'ดูอย่างเดียวดูได้ทุกสำนักงาน ไม่ต้องเลือก' : 'เลือกได้หลายสำนักงาน'}
            </span>
            <span className="err" id="u-off-err">
              {errs.offices}
            </span>
          </div>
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
            ) : edit ? (
              'บันทึก'
            ) : (
              'สร้างบัญชี'
            )}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ================= รีเซ็ตรหัสผ่าน (แสดงรหัสใหม่ครั้งเดียว) ================= */
export function ResetDialog({ user, onDone, onCopied, onClosed }: { user: UserRow; onDone: () => void; onCopied: () => void; onClosed: () => void }) {
  const { ref, close } = useModalDialog(onClosed)
  const [pw, setPw] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const pwRef = useRef<HTMLSpanElement>(null)
  const doneRef = useRef<HTMLButtonElement>(null)
  const who = `${user.display_name} (${user.username})`

  const go = async () => {
    if (busy) return
    const next = generatePassword()
    setBusy(true)
    setErr(null)
    const r = await adminUsers({ action: 'reset_password', user_id: user.id, password: next })
    setBusy(false)
    if (!r.ok) return setErr(r.message)
    setPw(next)
    onDone()
    requestAnimationFrame(() => doneRef.current?.focus())
  }
  const copy = async () => {
    if (!pw) return
    try {
      await navigator.clipboard.writeText(pw)
      onCopied()
    } catch {
      // คัดลอกอัตโนมัติไม่ได้ — เลือกข้อความไว้ให้กดคัดลอกเอง
      const sel = window.getSelection()
      if (sel && pwRef.current) {
        sel.selectAllChildren(pwRef.current)
      }
    }
  }

  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="r-title"
      // หลังตั้งรหัสใหม่ ต้องกด "เสร็จแล้ว" เอง (กัน Esc ปิดก่อนจดรหัส)
      onCancel={(e) => (busy || pw) && e.preventDefault()}
      {...closedBy('none')}
    >
      <div className="dlg-head">
        <h1 id="r-title">รีเซ็ตรหัสผ่าน</h1>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          close()
        }}
      >
        {!pw ? (
          <div className="dlg-body stack">
            <ErrorBox title="ตั้งรหัสผ่านใหม่ไม่สำเร็จ" text={err} />
            <p>
              ตั้งรหัสผ่านใหม่ให้ <strong>{who}</strong>? รหัสเดิมจะใช้ไม่ได้ทันที
            </p>
          </div>
        ) : (
          <div className="dlg-body stack">
            <div className="alert alert-ok" role="status">
              <Icon name="check" />
              <div>
                ตั้งรหัสผ่านใหม่ให้ <strong>{who}</strong> แล้ว
              </div>
            </div>
            <div className="pw-box">
              <span ref={pwRef} aria-label="รหัสผ่านใหม่">
                {pw}
              </span>
              <button className="btn btn-sm" type="button" onClick={() => void copy()}>
                <Icon name="copy" />
                คัดลอก
              </button>
            </div>
            <p className="small muted">รหัสนี้แสดงครั้งเดียว ปิดหน้าต่างแล้วจะดูไม่ได้อีก — ส่งให้เจ้าตัวทางช่องทางส่วนตัว</p>
          </div>
        )}
        {!pw ? (
          <div className="dlg-foot">
            <button className="btn" type="button" onClick={close} disabled={busy} data-autofocus>
              ยกเลิก
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void go()} disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner" aria-hidden="true" /> กำลังตั้งรหัส…
                </>
              ) : (
                'ตั้งรหัสใหม่'
              )}
            </button>
          </div>
        ) : (
          <div className="dlg-foot">
            <button className="btn btn-primary" type="submit" ref={doneRef}>
              เสร็จแล้ว
            </button>
          </div>
        )}
      </form>
    </dialog>
  )
}
