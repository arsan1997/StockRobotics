import { Icon } from '../components/Icon'

/** หน้าชั่วคราว — ยังไม่ได้ทำเนื้อหา (จะทำทีละหน้าตามแบบใน design/) */
export function PlaceholderPage({ title, desc }: { title: string; desc?: string }) {
  return (
    <>
      <title>{`${title} — คลังอุปกรณ์กลาง`}</title>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          {desc && <p className="desc">{desc}</p>}
        </div>
      </div>
      <div className="card">
        <div className="card-body">
          <div className="alert alert-info wip-note">
            <Icon name="info" />
            <div className="grow">หน้านี้กำลังพัฒนา จะเปิดใช้งานเร็วๆ นี้</div>
          </div>
        </div>
      </div>
    </>
  )
}
