// ชนิดข้อมูลที่อ่านจากฐานข้อมูล v2 (ดู supabase/migrations/20261212100000_v2_schema.sql)

export interface Group {
  key: string
  name: string
  img: string
  spare: number
  sort: number
}

export interface Item {
  id: string
  code: string | null
  group_key: string
  kit_line_id: string | null
  name: string
  unit: string
  icon: string
  is_robot: boolean
  variant: number
  sort: number
  active: boolean
}

export type KitMode = 'robot' | 'trip'

export interface KitLine {
  id: string
  group_key: string
  name: string
  unit: string
  icon: string
  mode: KitMode
  per: number
  for_code: string | null
  note: string | null
  sort: number
  active: boolean
}

export interface Office {
  id: string
  name: string
  active: boolean
}

export interface School {
  id: string
  name: string
  office_id: string | null
  student_count: number
  robot_types: string[]
  active: boolean
  robots_recorded_at: string | null
  robots_recorded_by: string | null
}

export interface Classroom {
  id: string
  school_id: string
  name: string
  student_count: number
}

export interface Person {
  id: string
  display_name: string
}

export interface OfficeStock {
  office_id: string
  item_id: string
  qty: number
  out_qty: number
  updated_at: string
}

export interface SchoolStock {
  school_id: string
  item_id: string
  qty: number
}

export type TripStatus = 'out' | 'back' | 'cancelled'

export interface TripLine {
  item_id: string
  side: 'ours' | 'school'
  qty: number
}

export interface Trip {
  id: string
  office_id: string
  school_id: string
  group_key: string
  classes: string[]
  kids: number
  note: string | null
  status: TripStatus
  created_by: string
  created_at: string
  trip_lines: TripLine[]
}

export type LogKind = 'count' | 'move' | 'give' | 'school' | 'out' | 'tripedit' | 'back' | 'cancel'

export interface LogLine {
  item_id: string
  side: 'ours' | 'school'
  qty: number
  before: number | null
}

export interface Log {
  id: number
  kind: LogKind
  office_id: string | null
  to_office_id: string | null
  school_id: string | null
  trip_id: string | null
  group_key: string | null
  note: string | null
  first: boolean
  ref_log_id: number | null
  cancelled_at: string | null
  cancelled_by: string | null
  cancel_reason: string | null
  created_by: string
  created_at: string
  log_lines: LogLine[]
}
