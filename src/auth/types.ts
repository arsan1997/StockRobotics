export type Role = 'admin' | 'staff' | 'viewer'

export interface Profile {
  id: string
  username: string
  display_name: string
  role: Role
  all_offices: boolean
  active: boolean
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'แอดมิน',
  staff: 'เจ้าหน้าที่',
  viewer: 'ดูอย่างเดียว',
}
