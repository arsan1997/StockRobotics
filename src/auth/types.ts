export type Role = 'super' | 'admin' | 'staff' | 'viewer'

export interface Profile {
  id: string
  username: string
  display_name: string
  role: Role
  all_offices: boolean
  active: boolean
}

export const ROLE_LABEL: Record<Role, string> = {
  super: 'แอดมินสูงสุด',
  admin: 'แอดมิน',
  staff: 'เจ้าหน้าที่',
  viewer: 'ดูอย่างเดียว',
}

export const ROLE_DESC: Record<Role, string> = {
  super: 'ทำได้ทุกอย่าง รวมถึงสร้างบัญชี ตั้งไอดีและรหัสผ่าน',
  admin: 'แก้อุปกรณ์และข้อมูลได้ทุกสำนักงาน แต่จัดการบัญชีไม่ได้',
  staff: 'ดูได้ทุกสำนักงาน บันทึกได้เฉพาะสำนักงานที่ดูแล',
  viewer: 'ดูข้อมูลได้ แก้ไขอะไรไม่ได้',
}
