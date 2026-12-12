import { useAuth } from '../auth/context'

export function FullScreenLoading() {
  return (
    <div className="screen-center" role="status" aria-live="polite">
      <div className="box" style={{ textAlign: 'center' }}>
        <img src="/school-robotics-logo.webp" alt="School Robotics" style={{ margin: '0 auto 20px', width: 170 }} />
        <p className="loading" style={{ padding: 0 }}>
          <span className="spinner" aria-hidden="true" /> กำลังโหลด…
        </p>
      </div>
    </div>
  )
}

export function ProfileErrorScreen() {
  const { message, retry, signOut } = useAuth()
  return (
    <div className="screen-center">
      <div className="box">
        <img src="/school-robotics-logo.webp" alt="School Robotics" />
        <div className="alert alert-danger" role="alert">
          <b>เปิดเว็บไม่สำเร็จ</b>
          <br />
          {message ?? 'โหลดข้อมูลบัญชีไม่สำเร็จ'}
        </div>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => void signOut()}>
            ออกจากระบบ
          </button>
          <button type="button" className="btn main" onClick={retry}>
            ลองใหม่
          </button>
        </div>
      </div>
    </div>
  )
}

/** แสดงเมื่อยังไม่ได้กรอกค่า Supabase ใน .env.local */
export function ConfigMissingScreen() {
  return (
    <div className="screen-center">
      <div className="box">
        <img src="/school-robotics-logo.webp" alt="School Robotics" />
        <h1 style={{ fontSize: 22, marginBottom: 12 }}>ยังไม่ได้ตั้งค่าการเชื่อมต่อ</h1>
        <div className="alert alert-warn" role="alert">
          เว็บยังไม่ได้เชื่อมกับฐานข้อมูล (Supabase) จึงยังเข้าสู่ระบบไม่ได้
          <br />
          ผู้ดูแลเว็บต้องกรอกค่าในไฟล์ <code>.env.local</code> (ดูตัวอย่างใน <code>.env.example</code>) แล้วเปิดเว็บใหม่
        </div>
      </div>
    </div>
  )
}
