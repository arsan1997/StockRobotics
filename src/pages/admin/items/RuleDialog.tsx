import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Icon } from '../../../components/Icon'
import { useModalDialog } from '../../../components/useModalDialog'
import {
  choiceName,
  isChoiceRule,
  kitCalc,
  type KitAppliesTo,
  type KitBasis,
  type KitMode,
  type KitRule,
} from '../../../lib/kitCalc'
import { byItemOrder, errorText, fmt, isDuplicate, saveKitRule, type Item, type RobotType, type Rule } from './data'
import { ctxText } from './view'

const closedBy = { closedby: 'closerequest' } as Record<string, string>
const DRAFT_ID = '__draft'
const ROUND_NOTE = 'ผลลัพธ์ปัดขึ้นเสมอ เช่น สนาม 1 แผ่น ต่อหุ่น 4 ตัว → หุ่น 30 ตัว ใช้สนาม 8 แผ่น'

export function RuleDialog({
  type,
  rule,
  rules,
  items,
  itemMap,
  kids,
  gives,
  onSaved,
  onClosed,
}: {
  type: RobotType
  rule: Rule | null
  /** บรรทัดทั้งหมดของชนิดหุ่นนี้ */
  rules: Rule[]
  items: Item[]
  itemMap: ReadonlyMap<string, Item>
  kids: number
  gives: number
  onSaved: (isNew: boolean) => void
  onClosed: () => void
}) {
  const { ref, close } = useModalDialog(onClosed)
  const grp = !!rule && isChoiceRule(rule)
  const [pick, setPick] = useState<'one' | 'alt'>(grp ? 'alt' : 'one')
  const [itemId, setItemId] = useState(rule && !grp ? rule.items[0] : '')
  const [label, setLabel] = useState(grp ? (rule.label ?? '') : '')
  const [alts, setAlts] = useState<string[]>(grp ? rule.items : [])
  const [basis, setBasis] = useState<KitBasis>(rule ? rule.basis : rules.length ? 'item' : 'student')
  const [baseId, setBaseId] = useState(rule?.baseItemId ?? '')
  const [qty, setQty] = useState(String(rule ? rule.qty : 1))
  const [per, setPer] = useState(String(rule ? rule.per : 1))
  const [use, setUse] = useState<KitAppliesTo>(rule ? rule.appliesTo : 'both')
  const [errs, setErrs] = useState({ item: false, label: false, alts: false, rate: false })
  const [serverErr, setServerErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const itemRef = useRef<HTMLSelectElement>(null)
  const labelRef = useRef<HTMLInputElement>(null)
  const altsRef = useRef<HTMLDivElement>(null)
  const qtyRef = useRef<HTMLInputElement>(null)
  const baseRef = useRef<HTMLSelectElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)

  const alt = pick === 'alt'
  // เรียงตามลำดับของรายการ (sort_order แล้วชื่อ) — ส่งไปบันทึกตามลำดับนี้ ให้ตรงกับตัวอย่าง
  const visItems = items.filter((i) => i.active).sort(byItemOrder)
  const picked = alt ? visItems.filter((i) => alts.includes(i.id)).map((i) => i.id) : itemId ? [itemId] : []
  // รายการให้ติ๊ก: ตอนแก้ไข แบบที่เลือกไว้อยู่บนสุด (จัดลำดับครั้งเดียวตอนเปิด ไม่กระโดดระหว่างติ๊ก)
  const [altOrder] = useState(() => {
    const vis = items.filter((i) => i.active).sort(byItemOrder)
    return grp ? [...vis.filter((i) => rule.items.includes(i.id)), ...vis.filter((i) => !rule.items.includes(i.id))] : vis
  })
  const pickedUnits = new Set(picked.map((id) => itemMap.get(id)?.unit))
  const mixedUnits = alt && pickedUnits.size > 1
  const others = rules.filter((r) => r.id !== rule?.id)

  // ใช้เป็นฐานได้เฉพาะอุปกรณ์อย่างเดียว (ไม่ใช่กลุ่มเลือกได้หลายแบบ) ที่อยู่ในชุดนี้ และไม่ใช่ตัวมันเอง
  const baseChoices = [...new Set(others.filter((r) => !isChoiceRule(r)).map((r) => r.items[0]))].filter(
    (id) => !picked.includes(id) && itemMap.get(id)?.active,
  )
  const noBase = baseChoices.length === 0
  const effBasis: KitBasis = basis === 'item' && noBase ? 'student' : basis
  const robot = others.find((r) => r.basis === 'student' && !isChoiceRule(r) && baseChoices.includes(r.items[0]))
  const effBase = baseChoices.includes(baseId) ? baseId : (robot?.items[0] ?? baseChoices[0] ?? '')

  const draft: KitRule = {
    id: rule?.id ?? DRAFT_ID,
    items: picked,
    label: alt ? label.trim() : null,
    basis: effBasis,
    baseItemId: effBasis === 'item' ? effBase || null : null,
    qty: parseFloat(qty),
    per: effBasis === 'fixed' ? 1 : parseFloat(per),
    appliesTo: use,
  }
  const first = itemMap.get(picked[0])
  const baseItem = draft.baseItemId ? itemMap.get(draft.baseItemId) : undefined
  const nm = alt ? draft.label || 'ชื่อเรียกรวม' : (first?.name ?? 'อุปกรณ์')
  const calcFor = (mode: KitMode, list: KitRule[]) =>
    kitCalc(list, itemMap, mode, mode === 'test' ? kids : gives, mode === 'test' ? type.spare_sets : 0)
  const badNum = !(draft.qty > 0) || !(draft.per > 0)
  const incomplete = !picked.length || (alt && (picked.length < 2 || !draft.label))
  const all = [...others, draft]
  const loops = !incomplete && !badNum && (!calcFor('test', all) || !calcFor('give', all))

  /* ---------- ตัวอย่างการคำนวณ ---------- */
  let preview: ReactNode
  if (incomplete) {
    preview = (
      <span className="muted">
        {alt ? 'ใส่ชื่อเรียกรวม และเลือกอย่างน้อย 2 แบบ' : 'เลือกอุปกรณ์'} เพื่อดูตัวอย่างการคำนวณ
      </span>
    )
  } else if (badNum) {
    preview = <span className="muted">ใส่จำนวนให้ครบเพื่อดูตัวอย่าง</span>
  } else if (loops) {
    // แสดงครั้งเดียว (ไม่แยกตามแบบไปทดสอบ/ให้โรงเรียน และไม่ซ้ำในกล่องแจ้งข้อผิดพลาดด้านบน)
    preview = (
      <div className="chain" style={{ color: 'var(--danger-fg)' }}>
        บรรทัดนี้ทำให้คิดวนกัน{baseItem ? ` (${nm} กับ ${baseItem.name} คิดจากกันและกัน)` : ''} — เลือกรายการอื่น
      </div>
    )
  } else {
    const lineName = alt ? choiceName(draft.label, picked.map((id) => itemMap.get(id)?.name ?? '')) : (first?.name ?? '')
    preview = (['test', 'give'] as const)
      .filter((m) => use === 'both' || use === m)
      .map((m) => {
        const c = calcFor(m, all)
        if (!c) return null
        const n = c.perRule.get(draft.id) ?? 0
        const merged = c.list.find((x) => x.parts.length > 1 && x.ruleIds.includes(draft.id))
        return (
          <div key={m} className="chain">
            ตัวอย่าง {ctxText(m, kids, gives, type.spare_sets)}
            {draft.basis === 'item' && baseItem ? ` → ${baseItem.name} ${fmt(c.baseOf(draft))} ${baseItem.unit}` : ''} →{' '}
            <strong>
              {lineName} {fmt(n)} {first?.unit}
            </strong>
            {merged && <span className="xs muted"> (รวมกับบรรทัดอื่นในชุด = {fmt(merged.n)})</span>}
          </div>
        )
      })
  }

  /* ---------- บันทึก ---------- */
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const eItem = !alt && !picked.length
    const eLabel = alt && !draft.label
    const eAlts = alt && (picked.length < 2 || mixedUnits)
    setErrs({ item: eItem, label: eLabel, alts: eAlts, rate: badNum })
    if (eItem) return itemRef.current?.focus()
    if (eLabel) return labelRef.current?.focus()
    if (eAlts) return altsRef.current?.querySelector('input')?.focus()
    if (badNum) return qtyRef.current?.focus()

    const key = (r: KitRule) => [...r.items].sort().join(',')
    const overlap = (a: KitAppliesTo, b: KitAppliesTo) => a === 'both' || b === 'both' || a === b
    const basisText =
      draft.basis === 'student' ? 'เด็ก' : draft.basis === 'fixed' ? 'ครั้ง' : (baseItem?.name ?? '')
    const dupMsg = `ชุด ${type.name} มี "${alt ? draft.label : first?.name} ต่อ ${basisText}" อยู่แล้ว — แก้ไขบรรทัดเดิมแทน`
    if (
      others.some(
        (r) => key(r) === key(draft) && r.basis === draft.basis && r.baseItemId === draft.baseItemId && overlap(r.appliesTo, draft.appliesTo),
      )
    ) {
      return setServerErr(dupMsg)
    }
    if (loops) {
      // ข้อความแสดงอยู่ในกล่องตัวอย่างแล้ว — เลื่อนให้เห็น แล้วโฟกัสช่องที่ต้องแก้
      setServerErr(null)
      previewRef.current?.scrollIntoView({ block: 'nearest' })
      return (baseRef.current ?? qtyRef.current)?.focus()
    }

    setServerErr(null)
    setBusy(true)
    const error = await saveKitRule(type.id, { ...draft, id: rule?.id ?? null })
    setBusy(false)
    if (isDuplicate(error)) return setServerErr(dupMsg)
    if (error) return setServerErr(errorText(error))
    onSaved(!rule)
    close()
  }

  // ขึ้นเตือนทันทีเมื่อหน่วยไม่ตรงกัน / "เลือกอย่างน้อย 2 แบบ" ขึ้นหลังกดบันทึก และหายเมื่อเลือกครบ
  const altsErr = mixedUnits || (errs.alts && picked.length < 2)
  const toggleAlt = (id: string, on: boolean) => setAlts((a) => (on ? [...a, id] : a.filter((x) => x !== id)))

  return (
    <dialog
      ref={ref}
      className="dlg wide"
      aria-labelledby="rule-title"
      onCancel={(e) => busy && e.preventDefault()}
      {...closedBy}
    >
      <div className="dlg-head">
        <h1 id="rule-title">{(rule ? 'แก้ไขอุปกรณ์ในชุด ' : 'เพิ่มอุปกรณ์ในชุด ') + type.name}</h1>
      </div>
      <form noValidate onSubmit={onSubmit}>
        <div className="dlg-body stack">
          {serverErr && (
            <div className="alert alert-danger" role="alert">
              <Icon name="alert" />
              <div className="grow">{serverErr}</div>
            </div>
          )}

          <div className="field">
            <span className="label" id="pick-lbl">
              อุปกรณ์ <span className="req">*</span>
            </span>
            <div className="choice choice-2" role="radiogroup" aria-labelledby="pick-lbl">
              <label>
                <input type="radio" name="pick" value="one" checked={!alt} onChange={() => setPick('one')} />
                <span>
                  <span className="t">อุปกรณ์อย่างเดียว</span>
                  <span className="d">เช่น รีโมท Botley</span>
                </span>
              </label>
              <label>
                <input type="radio" name="pick" value="alt" checked={alt} onChange={() => setPick('alt')} />
                <span>
                  <span className="t">ให้เลือกได้หลายแบบ</span>
                  <span className="d">เช่น สนาม: ไวนิล หรือ แผ่นรองเมาส์ — เจ้าหน้าที่เลือกจำนวนแต่ละแบบเองตอนไปทดสอบ</span>
                </span>
              </label>
            </div>
          </div>

          {!alt && (
            <div className={`field${errs.item ? ' has-error' : ''}`}>
              <label htmlFor="r-item">
                เลือกอุปกรณ์ <span className="req">*</span>
              </label>
              <select
                ref={itemRef}
                className="input"
                id="r-item"
                data-autofocus
                aria-invalid={errs.item || undefined}
                aria-describedby="r-item-hint r-item-err"
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
              >
                <option value="">— เลือกอุปกรณ์ —</option>
                {visItems.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.unit})
                  </option>
                ))}
              </select>
              <span className="hint" id="r-item-hint">
                ไม่เจอในรายการ? เพิ่มที่แท็บ "รายการอุปกรณ์" ก่อน
              </span>
              <span className="err" id="r-item-err">
                เลือกอุปกรณ์
              </span>
            </div>
          )}

          {alt && (
            <div className="stack">
              <div className={`field${errs.label ? ' has-error' : ''}`}>
                <label htmlFor="r-label">
                  ชื่อเรียกรวม <span className="req">*</span>
                </label>
                <input
                  ref={labelRef}
                  className="input"
                  id="r-label"
                  placeholder="เช่น สนาม"
                  autoComplete="off"
                  data-autofocus
                  maxLength={60}
                  aria-invalid={errs.label || undefined}
                  aria-describedby="r-label-err"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <span className="err" id="r-label-err">
                  กรุณากรอกชื่อเรียกรวม
                </span>
              </div>
              <fieldset className={`field alt-list${altsErr ? ' has-error' : ''}`} aria-describedby="alts-err">
                <legend>
                  แบบที่ใช้แทนกันได้ (เลือกอย่างน้อย 2) <span className="req">*</span>
                </legend>
                <div className="alt-grid" ref={altsRef}>
                  {altOrder.map((i) => (
                    <label className="check" key={i.id}>
                      <input
                        type="checkbox"
                        name="r-alts"
                        value={i.id}
                        checked={alts.includes(i.id)}
                        onChange={(e) => toggleAlt(i.id, e.target.checked)}
                      />{' '}
                      <span>
                        {i.name} <span className="unit nowrap">({i.unit})</span>
                      </span>
                    </label>
                  ))}
                </div>
                <span className="err" id="alts-err" role={mixedUnits ? 'alert' : undefined}>
                  {mixedUnits ? 'แบบที่เลือกต้องใช้หน่วยนับเดียวกัน' : 'เลือกอย่างน้อย 2 แบบ'}
                </span>
              </fieldset>
            </div>
          )}

          <div className="field">
            <span className="label" id="basis-lbl">
              คิดจำนวนจาก <span className="req">*</span>
            </span>
            <div className="choice choice-3" role="radiogroup" aria-labelledby="basis-lbl">
              <label>
                <input type="radio" name="basis" value="student" checked={effBasis === 'student'} onChange={() => setBasis('student')} />
                <span>
                  <span className="t">ต่อจำนวนเด็ก</span>
                  <span className="d">เช่น หุ่น 1 ตัว ต่อเด็ก 1 คน</span>
                </span>
              </label>
              <label className={noBase ? 'is-disabled' : undefined}>
                <input
                  type="radio"
                  name="basis"
                  value="item"
                  disabled={noBase}
                  checked={effBasis === 'item'}
                  onChange={() => setBasis('item')}
                />
                <span>
                  <span className="t">ต่อรายการอื่นในชุดนี้</span>
                  <span className="d">{noBase ? 'ต้องมีอุปกรณ์อื่นในชุดนี้ก่อน' : 'เช่น รีโมท 1 อัน ต่อหุ่น 1 ตัว'}</span>
                </span>
              </label>
              <label>
                <input type="radio" name="basis" value="fixed" checked={effBasis === 'fixed'} onChange={() => setBasis('fixed')} />
                <span>
                  <span className="t">จำนวนคงที่ต่อครั้ง</span>
                  <span className="d">เช่น ถ่านชาร์จสำรอง 12 ก้อน ทุกครั้งที่ให้ ไม่ว่ากี่ชุด</span>
                </span>
              </label>
            </div>
          </div>

          <fieldset className="rate-box">
            <legend>จำนวนที่ต้องใช้</legend>
            <div className="rate-line">
              <span className="item-name">{nm}</span>
              <input
                ref={qtyRef}
                className="input input-num"
                id="r-qty"
                type="number"
                min="0.01"
                step="any"
                inputMode="decimal"
                aria-label="จำนวนที่ต้องใช้"
                aria-invalid={(errs.rate && !(draft.qty > 0)) || undefined}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
              <span>{first?.unit ?? 'ชิ้น'}</span>
              <span>ต่อ</span>
              {effBasis === 'student' && <span>เด็ก</span>}
              {effBasis === 'fixed' && <span>ครั้ง</span>}
              {effBasis === 'item' && (
                <select
                  ref={baseRef}
                  className="input"
                  id="r-base"
                  aria-label="รายการในชุดที่ใช้คิด"
                  value={effBase}
                  onChange={(e) => setBaseId(e.target.value)}
                >
                  {baseChoices.map((id) => (
                    <option key={id} value={id}>
                      {itemMap.get(id)?.name}
                    </option>
                  ))}
                </select>
              )}
              {effBasis !== 'fixed' && (
                <>
                  <input
                    className="input input-num"
                    id="r-per"
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    aria-label="ต่อจำนวน"
                    aria-invalid={(errs.rate && !(draft.per > 0)) || undefined}
                    value={per}
                    onChange={(e) => setPer(e.target.value)}
                  />
                  <span>{effBasis === 'student' ? 'คน' : (baseItem?.unit ?? '')}</span>
                </>
              )}
            </div>
            <p className="xs muted" style={{ marginTop: 6 }}>
              {effBasis === 'fixed' ? 'ได้จำนวนนี้ทุกครั้ง ไม่ขึ้นกับจำนวนเด็กหรือจำนวนชุด' : ROUND_NOTE}
            </p>
            {errs.rate && badNum && (
              <p className="xs" style={{ color: 'var(--danger-fg)', marginTop: 4 }} role="alert">
                จำนวนต้องมากกว่า 0
              </p>
            )}
          </fieldset>

          <div className="field">
            <span className="label" id="use-lbl">
              ใช้ตอน <span className="req">*</span>
            </span>
            <div className="choice choice-3" role="radiogroup" aria-labelledby="use-lbl">
              <label>
                <input type="radio" name="use" value="both" checked={use === 'both'} onChange={() => setUse('both')} />
                <span>
                  <span className="t">ทั้งสองแบบ</span>
                  <span className="d">ไปทดสอบ และ ให้โรงเรียน</span>
                </span>
              </label>
              <label>
                <input type="radio" name="use" value="test" checked={use === 'test'} onChange={() => setUse('test')} />
                <span>
                  <span className="t">ไปทดสอบเท่านั้น</span>
                  <span className="d">ไม่นับตอนให้โรงเรียน</span>
                </span>
              </label>
              <label>
                <input type="radio" name="use" value="give" checked={use === 'give'} onChange={() => setUse('give')} />
                <span>
                  <span className="t">ให้โรงเรียนเท่านั้น</span>
                  <span className="d">เช่น ถ่านชาร์จสำรองที่ให้ไปกับหุ่น</span>
                </span>
              </label>
            </div>
          </div>

          <div className="preview" aria-live="polite" ref={previewRef}>
            {preview}
          </div>
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} disabled={busy}>
            ยกเลิก
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? (
              <>
                <span className="spinner" aria-hidden="true" /> กำลังบันทึก…
              </>
            ) : (
              'บันทึก'
            )}
          </button>
        </div>
      </form>
    </dialog>
  )
}
