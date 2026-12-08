import { Link } from 'react-router'
import { Icon } from '../components/Icon'

export function AdminOnlyNotice() {
  return (
    <>
      <title>ไม่มีสิทธิ์ — คลังอุปกรณ์กลาง</title>
      <div className="card">
        <div className="empty">
          <Icon name="lock" />
          <h1>หน้านี้สำหรับแอดมินเท่านั้น</h1>
          <p>ถ้าต้องการใช้งาน ติดต่อแอดมินของทีม</p>
          <Link className="btn" to="/">
            กลับไปหน้าภาพรวม
          </Link>
        </div>
      </div>
    </>
  )
}
