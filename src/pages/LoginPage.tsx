import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/context'
import { MSG_NETWORK } from '../auth/messages'

export function LoginPage() {
  const { status, signIn, message, clearMessage } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const from = (loc.state as { from?: string } | null)?.from || '/'
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const idRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    document.title = 'เข้าสู่ระบบ — สต็อกหุ่นยนต์'
    idRef.current?.focus()
  }, [])
  useEffect(() => {
    if (message) setErr(message)
  }, [message])

  if (status === 'signedIn') return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!id.trim() || !pw) return setErr('กรุณาใส่ไอดีและรหัสผ่าน')
    if (!navigator.onLine) return setErr(MSG_NETWORK)
    setBusy(true)
    setErr(null)
    clearMessage()
    const res = await signIn(id, pw)
    setBusy(false)
    if (res) setErr(res)
    else nav(from, { replace: true })
  }

  return (
    <main className="wrap">
      <section className="login-box">
        <img className="logo" src="/school-robotics-logo.webp" alt="School Robotics" />
        <h2>สต็อกหุ่นยนต์</h2>
        <p>เข้าสู่ระบบด้วยไอดีที่แอดมินให้</p>
        <form onSubmit={submit} noValidate>
          <label className="fld">
            <span>ไอดี</span>
            <input
              ref={idRef}
              type="text"
              autoComplete="username"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="เช่น somying.pn"
              value={id}
              onChange={(e) => {
                setId(e.target.value)
                setErr(null)
              }}
            />
          </label>
          <div className="fld">
            <span>รหัสผ่าน</span>
            <div className="pw">
              <input
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="รหัสผ่าน"
                aria-label="รหัสผ่าน"
                value={pw}
                onChange={(e) => {
                  setPw(e.target.value)
                  setErr(null)
                }}
              />
              <button type="button" onClick={() => setShow((s) => !s)}>
                {show ? 'ซ่อน' : 'แสดง'}
              </button>
            </div>
          </div>
          <div className={`login-err${err ? ' show' : ''}`} role="alert">
            {err}
          </div>
          <button className="btn main" type="submit" disabled={busy}>
            {busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
          </button>
        </form>
        <div className="help">ลืมรหัสผ่าน หรือยังไม่มีบัญชี? ติดต่อแอดมิน</div>
      </section>
    </main>
  )
}
