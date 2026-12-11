import type { GroupType } from '../lib/robotGroups'

/**
 * รูปหุ่น + ชื่อชนิด + ป้ายรุ่น (ใช้ร่วมหลายหน้า)
 * variants = รุ่นที่โรงเรียนเลือก (edu → robot_type_id) · ไม่ส่ง = ไม่แสดงป้ายรุ่น
 */
export function RobotChips({
  eduNames,
  types,
  variants,
  size = 20,
}: {
  eduNames: readonly string[]
  types: readonly GroupType[]
  variants?: ReadonlyMap<string, string> | null
  size?: number
}) {
  return (
    <span className="rchips">
      {eduNames.map((edu) => {
        const cands = types.filter((t) => t.edu_name === edu)
        const icon = cands.find((t) => t.icon)?.icon
        const vTypes = cands.filter((t) => t.variant)
        const chosen = variants ? vTypes.find((t) => t.id === variants.get(edu)) : undefined
        return (
          <span className="rchip" key={edu}>
            {icon ? (
              <img src={`/robots/${icon}.svg`} alt="" width={size} height={size} />
            ) : (
              <span className="rchip-unknown" aria-hidden="true">
                ?
              </span>
            )}
            {edu}
            {!cands.length && <span className="badge b-muted">ยังไม่มีในเว็บคลัง</span>}
            {variants && vTypes.length > 0 &&
              (chosen ? <span className="badge b-info">รุ่น{chosen.variant}</span> : <span className="badge b-warn">ยังไม่เลือกรุ่น</span>)}
          </span>
        )
      })}
    </span>
  )
}
