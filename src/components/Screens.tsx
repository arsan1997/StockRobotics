import { useAuth } from '../auth/context'
import { Icon } from './Icon'

export function FullScreenLoading() {
  return (
    <div className="screen-center" role="status" aria-live="polite">
      <div className="box" style={{ textAlign: 'center' }}>
        <img src="/school-robotics-logo.webp" alt="School Robotics" style={{ margin: '0 auto 20px' }} />
        <p className="muted" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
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
          <Icon name="alert" />
          <div className="grow">
            <strong>เปิดเว็บไม่สำเร็จ</strong>
            <br />
            {message ?? 'โหลดข้อมูลบัญชีไม่สำเร็จ'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={retry}>
            ลองใหม่
          </button>
          <button type="button" className="btn" onClick={() => void signOut()}>
            ออกจากระบบ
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
        <h1 style={{ fontSize: 'var(--fs-xl)', marginBottom: 12 }}>ยังไม่ได้ตั้งค่าการเชื่อมต่อ</h1>
        <div className="alert alert-warn" role="alert">
          <Icon name="wrench" />
          <div className="grow">
            เว็บยังไม่ได้เชื่อมกับฐานข้อมูล (Supabase) จึงยังเข้าสู่ระบบไม่ได้
            <br />
            ผู้ดูแลเว็บต้องกรอกค่าในไฟล์ <code>.env.local</code> (ดูตัวอย่างใน <code>.env.example</code>) แล้วเปิดเว็บใหม่
          </div>
        </div>
      </div>
    </div>
  )
}
