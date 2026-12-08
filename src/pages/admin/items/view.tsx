import { Icon } from '../../../components/Icon'
import { isChoiceRule, type KitAppliesTo, type KitRule } from '../../../lib/kitCalc'
import { fmt, type Item, type RobotType } from './data'

type ItemMap = ReadonlyMap<string, Item>

const nameOf = (m: ItemMap, id: string | null) => (id && m.get(id)?.name) || 'รายการที่ไม่พบ'
const unitOf = (m: ItemMap, id: string | null) => (id && m.get(id)?.unit) || ''

export const ruleMainName = (r: KitRule, m: ItemMap) => (isChoiceRule(r) ? (r.label ?? '') : nameOf(m, r.items[0]))

/** "รีโมท Botley 1 อัน ต่อ หุ่น Botley 1 ตัว" (ตัวเลขเป็นตัวหนา) */
export function RuleText({ rule: r, items: m }: { rule: KitRule; items: ItemMap }) {
  const u = unitOf(m, r.items[0])
  return (
    <>
      {ruleMainName(r, m)} <b>{fmt(r.qty)}</b> {u}{' '}
      {r.basis === 'fixed' ? (
        'ต่อครั้ง'
      ) : r.basis === 'student' ? (
        <>
          ต่อ เด็ก <b>{fmt(r.per)}</b> คน
        </>
      ) : (
        <>
          ต่อ {nameOf(m, r.baseItemId)} <b>{fmt(r.per)}</b> {unitOf(m, r.baseItemId)}
        </>
      )}
    </>
  )
}

export function ruleTextPlain(r: KitRule, m: ItemMap): string {
  const right =
    r.basis === 'fixed'
      ? 'ต่อครั้ง'
      : r.basis === 'student'
        ? `ต่อ เด็ก ${fmt(r.per)} คน`
        : `ต่อ ${nameOf(m, r.baseItemId)} ${fmt(r.per)} ${unitOf(m, r.baseItemId)}`
  return `${ruleMainName(r, m)} ${fmt(r.qty)} ${unitOf(m, r.items[0])} ${right}`
}

export function UseBadge({ use }: { use: KitAppliesTo }) {
  if (use === 'test') return <span className="badge b-info">ไปทดสอบเท่านั้น</span>
  if (use === 'give') return <span className="badge b-orange">ให้โรงเรียนเท่านั้น</span>
  return null
}

/** ป้ายเล็กบอกรุ่น: ใส่ถ่าน / ชาร์จ */
function VariantBadge({ variant }: { variant: string | null }) {
  if (variant === 'ใส่ถ่าน') {
    return (
      <span className="var-badge" title="รุ่นใส่ถ่าน">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="7" width="16" height="10" rx="2" />
          <path d="M21 10v4" />
          <path d="M7 10v4M10.5 10v4" stroke="#E8542A" />
        </svg>
        <span className="sr-only">รุ่นใส่ถ่าน</span>
      </span>
    )
  }
  if (variant === 'ชาร์จ') {
    return (
      <span className="var-badge" title="รุ่นชาร์จ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 3v5M15 3v5" />
          <path d="M6 8h12v3a6 6 0 0 1-12 0z" fill="#FDEEE8" />
          <path d="M12 17v4" />
        </svg>
        <span className="sr-only">รุ่นชาร์จ</span>
      </span>
    )
  }
  return null
}

export function RobotPic({ type }: { type: RobotType }) {
  return (
    <span className="robot-pic">
      {type.icon ? <img src={`/robots/${type.icon}.svg`} alt="" width={46} height={46} /> : <Icon name="box" />}
      <VariantBadge variant={type.variant} />
    </span>
  )
}

/** ข้อความบริบทของตัวอย่างการคำนวณ เช่น "ไปทดสอบ ห้องเด็ก 30 คน + ชุดสำรอง 2" */
export function ctxText(mode: 'test' | 'give', kids: number, gives: number, spare: number): string {
  return mode === 'test' ? `ไปทดสอบ ห้องเด็ก ${fmt(kids)} คน${spare ? ` + ชุดสำรอง ${spare}` : ''}` : `ให้โรงเรียน ${fmt(gives)} ชุด`
}
