import { supabase } from './supabase'
import type { GroupRule, GroupType } from './robotGroups'

/** ชนิดหุ่นที่ใช้งานอยู่ + ของในชุดของแต่ละชนิด (ใช้ทำชิปกรอง / ของที่ต้องนับที่โรงเรียน / รูปหุ่น) */
export async function loadRobotCatalog(): Promise<{ types: GroupType[]; rules: GroupRule[] }> {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  const [t, r] = await Promise.all([
    supabase.from('robot_types').select('id, edu_name, variant, name, icon').eq('active', true).order('sort_order').order('name').range(0, 999),
    supabase
      .from('kit_rules')
      .select('robot_type_id, item_id, basis, applies_to, kit_rule_choices(item_id)')
      .order('sort_order')
      .order('id')
      .range(0, 4999),
  ])
  if (t.error) throw t.error
  if (r.error) throw r.error
  const rows = (r.data ?? []) as {
    robot_type_id: string
    item_id: string | null
    basis: string
    applies_to: string
    kit_rule_choices: { item_id: string }[] | null
  }[]
  return {
    types: (t.data ?? []) as GroupType[],
    rules: rows.map((x) => ({
      robotTypeId: x.robot_type_id,
      items: x.item_id ? [x.item_id] : (x.kit_rule_choices ?? []).map((c) => c.item_id),
      basis: x.basis,
      appliesTo: x.applies_to,
    })),
  }
}
