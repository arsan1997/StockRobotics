import { useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/context'
import { MSG_DISABLED, MSG_NO_PROFILE } from '../auth/messages'
import { Icon } from '../components/Icon'
import { FullScreenLoading } from '../components/Screens'

function safeFrom(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  // รับเฉพาะ path ภายในเว็บ (กันพาไปเว็บอื่น)
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/login')) {
    return from
  }
  return '/'
}

export function LoginPage() {
  const { status, message, signIn, clearMessage } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const from = safeFrom(location.state)

  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const idRef = useRef<HTMLInputElement>(null)
  const pwRef = useRef<HTMLInputElement>(null)

  if (status === 'loading' && !busy) return <FullScreenLoading />
  if (status === 'signedIn' && !busy) return <Navigate to={from} replace />

  const idMissing = touched && id.trim() === ''
  const pwMissing = touched && password === ''
  const shown = error ?? message
  const isDisabledMsg = shown === MSG_DISABLED || shown === MSG_NO_PROFILE

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setTouched(true)
    if (id.trim() === '') return idRef.current?.focus()
    if (password === '') return pwRef.current?.focus()
    setError(null)
    clearMessage()
    setBusy(true)
    const err = await signIn(id, password)
    setBusy(false)
    if (err) {
      setError(err)
      setPassword('')
      setTouched(false) // ไม่ต้องขึ้น "กรุณากรอกรหัสผ่าน" ซ้อนกับข้อความด้านบน
      pwRef.current?.focus()
      return
    }
    navigate(from, { replace: true })
  }

  return (
    <div className="login-page">
      <title>เข้าสู่ระบบ — StockRobotics</title>
      <aside className="login-side">
        <div>
          <div className="login-side-tag">STOCKROBOTICS</div>
          <h2>คลังอุปกรณ์กลาง ของทีม School Robotics</h2>
        </div>
        <ul>
          <li>ดูของทุกสำนักงานได้ในหน้าเดียว</li>
          <li>นัดไปทดสอบ เว็บคำนวณให้ว่าต้องพาของไปเท่าไร</li>
          <li>บันทึกทุกครั้งว่าใครโอนของ ใครตรวจนับ</li>
        </ul>
        <div className="login-side-note">ใช้ภายในองค์กรเท่านั้น</div>
      </aside>

      <main className="login-main">
        <div className="login-box">
          <img src="/school-robotics-logo.webp" alt="School Robotics" width={156} height={56} />
          <h1>เข้าสู่ระบบ</h1>
          <p className="muted" style={{ marginBottom: 20 }}>
            คลังอุปกรณ์กลาง (StockRobotics)
          </p>

          {shown &&
            (isDisabledMsg ? (
              <div className="alert alert-warn" role="alert">
                <Icon name="lock" />
                <div className="grow">{shown}</div>
              </div>
            ) : (
              <div className="alert alert-danger" role="alert">
                <Icon name="alert" />
                <div className="grow">
                  <strong>เข้าสู่ระบบไม่ได้</strong>
                  <br />
                  {shown}
                </div>
              </div>
            ))}

          <form className="stack" noValidate onSubmit={onSubmit}>
            <div className={`field${idMissing ? ' has-error' : ''}`}>
              <label htmlFor="uid">ไอดี</label>
              <input
                ref={idRef}
                className="input"
                id="uid"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="เช่น namfon.cm"
                required
                aria-invalid={idMissing || undefined}
                aria-describedby={idMissing ? 'uid-err' : undefined}
                value={id}
                onChange={(e) => setId(e.target.value)}
                readOnly={busy}
              />
              <span className="err" id="uid-err">
                กรุณากรอกไอดี
              </span>
            </div>
            <div className={`field${pwMissing ? ' has-error' : ''}`}>
              <label htmlFor="pw">รหัสผ่าน</label>
              <div className="pw-wrap">
                <input
                  ref={pwRef}
                  className="input"
                  id="pw"
                  name="password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  aria-invalid={pwMissing || undefined}
                  aria-describedby={pwMissing ? 'pw-err' : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  readOnly={busy}
                />
                <button
                  type="button"
                  className="btn btn-ghost icon-btn pw-toggle"
                  aria-label={showPw ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  aria-pressed={showPw}
                  onClick={() => setShowPw((v) => !v)}
                >
                  <Icon name={showPw ? 'eyeoff' : 'eye'} />
                </button>
              </div>
              <span className="err" id="pw-err">
                กรุณากรอกรหัสผ่าน
              </span>
            </div>
            <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner" aria-hidden="true" /> กำลังเข้าสู่ระบบ…
                </>
              ) : (
                'เข้าสู่ระบบ'
              )}
            </button>
          </form>

          <p className="small muted" style={{ marginTop: 20 }}>
            ยังไม่มีบัญชี หรือลืมรหัสผ่าน? ติดต่อแอดมินของทีมให้สร้างบัญชีหรือรีเซ็ตรหัสผ่านให้
          </p>
        </div>
      </main>
    </div>
  )
}
