import { Link } from 'react-router'
import { Icon } from '../components/Icon'

export function NotFoundPage() {
  return (
    <>
      <title>ไม่พบหน้านี้ — StockRobotics</title>
      <div className="card">
        <div className="empty">
          <Icon name="search" />
          <h1>ไม่พบหน้านี้</h1>
          <p>ลิงก์อาจพิมพ์ผิด หรือหน้านี้ถูกย้ายไปแล้ว</p>
          <Link className="btn" to="/">
            กลับไปหน้าภาพรวม
          </Link>
        </div>
      </div>
    </>
  )
}
