// "อัปเดตล่าสุด 17 ธ.ค. 2569 · 14:30 น. โดย …" ของสต็อกสำนักงาน
// วันที่มาจากข้อมูลชุดเดียวกับตัวเลขบนจอ (office_stock.updated_at) จึงไม่มีทางใหม่กว่าตัวเลข
// ชื่อคนมาจากประวัติที่บันทึกพร้อมกัน (ฟังก์ชันในฐานข้อมูลใช้ now() ของรายการเดียวกัน เวลาจึงตรงกันพอดี)
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fullWhen } from '../lib/format'
import { useData } from '../state/data'

/** group ว่าง = หุ่นทุกชนิด · office 'all' = ทุกสำนักงาน */
export function LastUpdated({ office, group }: { office: string; group?: string }) {
  const { itemById, officeStock, personName } = useData()
  const at = useMemo(() => {
    let max = ''
    for (const s of officeStock) {
      if (office !== 'all' && s.office_id !== office) continue
      if (group && itemById.get(s.item_id)?.group_key !== group) continue
      if (s.updated_at > max) max = s.updated_at
    }
    return max
  }, [officeStock, itemById, office, group])
  const [who, setWho] = useState<{ at: string; by: string } | null>(null)

  useEffect(() => {
    if (!supabase || !at) return
    let alive = true
    void supabase
      .from('logs')
      .select('created_by')
      .eq('created_at', at)
      .neq('kind', 'school') // แก้แค่ตัวเลขของโรงเรียน ไม่ได้เปลี่ยนสต็อกสำนักงาน
      .limit(1)
      .then(({ data }) => {
        const by = (data?.[0] as { created_by: string } | undefined)?.created_by
        if (alive && by) setWho({ at, by })
      })
    return () => {
      alive = false
    }
  }, [at])

  return (
    <p className="lastby upd-at">
      {at && `อัปเดตล่าสุด ${fullWhen(at)}`}
      {who && who.at === at && ` โดย ${personName(who.by)}`}
    </p>
  )
}
