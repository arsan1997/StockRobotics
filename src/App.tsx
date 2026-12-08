import { isSupabaseConfigured } from './lib/supabase'

// หน้าชั่วคราว — จะแทนด้วยหน้าจริงหลังผู้ใช้อนุมัติแบบหน้าจอ (ขั้นที่ 2)
function App() {
  return (
    <main style={{ padding: 24 }}>
      <h1 style={{ fontSize: 18 }}>คลังอุปกรณ์กลาง (Stock Hub)</h1>
      <p>
        การเชื่อมต่อ Supabase:{' '}
        {isSupabaseConfigured ? 'ตั้งค่าแล้ว' : 'ยังไม่ได้ตั้งค่า (กรอกในไฟล์ .env.local)'}
      </p>
    </main>
  )
}

export default App
