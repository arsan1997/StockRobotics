import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { useToast } from '../../../components/Toast'
import { dependentRules, isChoiceRule, kitCalc, type KitMode } from '../../../lib/kitCalc'
import {
  deleteKitRule,
  errorText,
  fmt,
  loadItemsData,
  setItemActive,
  setTypeActive,
  type Item,
  type ItemsData,
  type RobotType,
  type Rule,
} from './data'
import { ConfirmDialog, ItemDialog, SpareDialog, TypeDialog, type ConfirmSpec } from './dialogs'
import { RuleDialog } from './RuleDialog'
import { ctxText, RobotPic, RuleText, ruleTextPlain, UseBadge } from './view'

type Tab = 'items' | 'kits'
type Dlg =
  | { kind: 'item'; item: Item | null }
  | { kind: 'type'; type: RobotType | null }
  | { kind: 'spare'; type: RobotType }
  | { kind: 'rule'; type: RobotType; rule: Rule | null }
  | { kind: 'confirm'; spec: ConfirmSpec }

const BASIS_ORDER = { student: 0, item: 1, fixed: 2 } as const
const TABS: { id: Tab; label: string; icon: 'box' | 'wrench' }[] = [
  { id: 'items', label: 'รายการอุปกรณ์', icon: 'box' },
  { id: 'kits', label: 'ชุดอุปกรณ์ตามชนิดหุ่น', icon: 'wrench' },
]
const byId = (id: string) => () => document.getElementById(id)
const DEFAULT_KIDS = 30
const DEFAULT_GIVES = 10
/** จำนวนเต็ม ≥ 1 / ว่างหรือไม่ใช่ตัวเลข = ค่าเริ่มต้น */
function sampleValue(s: string, def: number): number {
  const n = Number(s)
  return s.trim() === '' || !Number.isFinite(n) ? def : Math.max(1, Math.round(n))
}

function ErrorAlert({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
      <Icon name="alert" />
      <div className="grow">
        <strong>บันทึกไม่สำเร็จ</strong> — {text}
      </div>
    </div>
  )
}

export default function ItemsPage() {
  const [data, setData] = useState<ItemsData | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('items')
  const [showHidden, setShowHidden] = useState(false)
  const [showHiddenTypes, setShowHiddenTypes] = useState(false)
  const [kidsStr, setKidsStr] = useState(String(DEFAULT_KIDS))
  const [givesStr, setGivesStr] = useState(String(DEFAULT_GIVES))
  const [modes, setModes] = useState<Record<string, KitMode>>({})
  const [itemsErr, setItemsErr] = useState<string | null>(null)
  const [kitsErr, setKitsErr] = useState<string | null>(null)
  const [dlg, setDlg] = useState<Dlg | null>(null)
  const [toast, toastNode] = useToast()
  const reqId = useRef(0)
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ items: null, kits: null })

  const reload = useCallback(async () => {
    const id = ++reqId.current
    try {
      const d = await loadItemsData()
      if (id !== reqId.current) return
      setData(d)
      setLoadErr(null)
    } catch (e) {
      if (id !== reqId.current) return
      setLoadErr(errorText(e))
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  // หลังโหลดใหม่ ถ้าปุ่มที่โฟกัสอยู่หายไป (เช่น ซ่อนรายการ / ลบบรรทัด) ย้ายโฟกัสไปปุ่มที่ใกล้เคียง
  const pendingFocus = useRef<string | null>(null)
  useEffect(() => {
    const id = pendingFocus.current
    pendingFocus.current = null
    if (id && (!document.activeElement || document.activeElement === document.body)) document.getElementById(id)?.focus()
  }, [data])

  const retry = () => {
    setLoadErr(null)
    setData(null)
    void reload()
  }

  // ค่าที่ใช้คำนวณจริง = ค่าที่จะแสดงในช่องหลังออกจากช่อง (ไม่มีค่าที่ไม่ตรงกันแบบเงียบๆ)
  const kids = sampleValue(kidsStr, DEFAULT_KIDS)
  const gives = sampleValue(givesStr, DEFAULT_GIVES)

  /* ---------- แท็บ ---------- */
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = TABS.length - 1
    const to =
      e.key === 'ArrowRight' ? (i + 1) % TABS.length
      : e.key === 'ArrowLeft' ? (i + last) % TABS.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1
    if (to < 0) return
    e.preventDefault()
    const next = TABS[to].id
    setTab(next)
    tabRefs.current[next]?.focus()
  }

  const loading = !data && !loadErr
  const items = data?.items ?? []
  const types = data?.types ?? []
  const rules = data?.rules ?? []
  const itemMap = data?.itemMap ?? new Map<string, Item>()
  const rulesOf = (typeId: string) => rules.filter((r) => r.robotTypeId === typeId)

  // รูปหุ่นของรายการ: อุปกรณ์ที่ "คิดต่อจำนวนเด็ก" ในชุด = ตัวหุ่น → ใช้รูปของชนิดหุ่นนั้น
  const itemIcon = new Map<string, string>()
  for (const t of types) {
    if (!t.icon) continue
    for (const r of rulesOf(t.id)) if (r.basis === 'student' && !isChoiceRule(r)) itemIcon.set(r.items[0], t.icon)
  }
  for (const i of items) if (i.name.startsWith('รีโมท Botley')) itemIcon.set(i.id, 'botley-remote')

  const usedIn = (id: string) => types.filter((t) => t.active && rulesOf(t.id).some((r) => r.items.includes(id))).map((t) => t.name)

  const calcFor = (t: RobotType, mode: KitMode) =>
    kitCalc(rulesOf(t.id), itemMap, mode, mode === 'test' ? kids : gives, mode === 'test' ? t.spare_sets : 0)

  /* ---------- การกระทำ ---------- */
  const run = async (
    action: () => Promise<{ code?: string; message?: string } | null>,
    okMsg: string,
    setErr: (s: string | null) => void,
    focusFallbackId?: string,
  ) => {
    setErr(null)
    const error = await action()
    if (error) {
      setErr(errorText(error))
      return
    }
    toast(okMsg)
    pendingFocus.current = focusFallbackId ?? null
    await reload()
  }

  const hideItem = (it: Item) => {
    const used = usedIn(it.id)
    setDlg({
      kind: 'confirm',
      spec: {
        title: 'ซ่อนรายการนี้?',
        ok: 'ซ่อนรายการ',
        cancel: 'ไม่ซ่อน',
        fallbackFocus: byId('add-item'),
        body: (
          <>
            <p>
              <strong>{it.name}</strong> จะไม่แสดงในหน้าย้ายของ / ไปทดสอบ / ตรวจนับ
            </p>
            {used.length > 0 && (
              <div className="alert alert-warn" style={{ marginTop: 10 }}>
                <Icon name="alert" />
                <div>
                  รายการนี้อยู่ในชุด <strong>{used.join(', ')}</strong> — จะไม่ถูกคำนวณจนกว่าจะแสดงอีกครั้ง
                  (ถ้าเป็นแบบหนึ่งของ "เลือกได้หลายแบบ" แบบที่เหลือยังใช้ได้)
                </div>
              </div>
            )}
            <p className="small muted" style={{ marginTop: 8 }}>
              ของที่ยังมีอยู่ในสำนักงานและประวัติจะไม่หาย กลับมาแสดงใหม่ได้ทุกเมื่อ
            </p>
          </>
        ),
        onConfirm: () => void run(() => setItemActive(it.id, false), 'ซ่อนรายการแล้ว', setItemsErr, 'add-item'),
      },
    })
  }

  const hideType = (t: RobotType) => {
    const n = data?.schoolCount[t.edu_name] ?? 0
    setDlg({
      kind: 'confirm',
      spec: {
        title: `ซ่อนชนิดหุ่น ${t.name}?`,
        ok: 'ซ่อนชนิดหุ่น',
        cancel: 'ไม่ซ่อน',
        fallbackFocus: byId('add-type'),
        body: (
          <>
            <p>
              โรงเรียนที่ใช้ {t.name}
              {n ? ` (${n} โรงเรียน)` : ''} จะ<strong>ไม่มีตารางคำนวณ</strong>ตอนไปทดสอบและตอนให้โรงเรียน — ต้องเลือกของเอง
            </p>
            <p className="small muted" style={{ marginTop: 8 }}>
              อุปกรณ์ในชุดยังเก็บไว้ครบ กลับมาแสดงใหม่ได้ทุกเมื่อ
            </p>
          </>
        ),
        onConfirm: () => void run(() => setTypeActive(t.id, false), 'ซ่อนชนิดหุ่นแล้ว', setKitsErr, 'add-type'),
      },
    })
  }

  const deleteRule = (t: RobotType, r: Rule) => {
    // บรรทัดที่คิดต่อจากอุปกรณ์ของบรรทัดนี้ (ทอดต่อไปเรื่อยๆ) จะถูกลบไปด้วย — เหมือนฟังก์ชันบนเซิร์ฟเวอร์
    const deps = dependentRules(rulesOf(t.id), r.id)
    setDlg({
      kind: 'confirm',
      spec: {
        title: `ลบออกจากชุด ${t.name}?`,
        ok: deps.length ? `ลบ ${deps.length + 1} บรรทัด` : 'ลบบรรทัดนี้',
        cancel: 'ไม่ลบ',
        fallbackFocus: byId(`add-rule-${t.id}`),
        body: (
          <>
            <p>
              <RuleText rule={r} items={itemMap} />
              <UseBadge use={r.appliesTo} />
            </p>
            {deps.length > 0 && (
              <div className="alert alert-warn" style={{ marginTop: 10 }}>
                <Icon name="alert" />
                <div>
                  บรรทัดเหล่านี้คิดจาก {itemMap.get(r.items[0])?.name} จะถูกลบไปด้วย:
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {deps.map((x) => (
                      <li key={x.id}>
                        <RuleText rule={x} items={itemMap} />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            <p className="small muted" style={{ marginTop: 8 }}>
              ไม่กระทบสต็อกและประวัติ · รายการไปทดสอบ / ให้โรงเรียนที่สร้างไว้แล้วไม่เปลี่ยน · เพิ่มกลับได้ภายหลัง
            </p>
          </>
        ),
        onConfirm: () => void run(() => deleteKitRule(r.id), 'ลบออกจากชุดแล้ว', setKitsErr, `add-rule-${t.id}`),
      },
    })
  }

  const closeDlg = () => setDlg(null)
  const afterSave = (msg: string) => {
    toast(msg)
    void reload()
  }

  /* ---------- วาด ---------- */
  const visibleItems = items.filter((i) => i.active)
  const hiddenItems = items.length - visibleItems.length
  const visibleTypes = types.filter((t) => t.active)
  const hiddenTypes = types.length - visibleTypes.length

  const loadError = loadErr && (
    <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
      <Icon name="alert" />
      <div className="grow">
        <strong>โหลดข้อมูลไม่สำเร็จ</strong> — {loadErr}
      </div>
      <button type="button" className="btn btn-sm" onClick={retry}>
        ลองใหม่
      </button>
    </div>
  )

  const itemsPanel = (
    <>
      <div className="toolbar">
        <label className="check">
          <input type="checkbox" id="show-hidden" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />{' '}
          <span>แสดงรายการที่ซ่อนไว้ ({hiddenItems})</span>
        </label>
        <span className="spacer" />
        <button className="btn btn-primary" type="button" id="add-item" onClick={() => setDlg({ kind: 'item', item: null })}>
          <Icon name="plus" />
          เพิ่มรายการ
        </button>
      </div>

      <ErrorAlert text={itemsErr} />
      {loadError}

      {loading && (
        <div className="card" aria-busy="true">
          <div className="card-body">
            <span className="sr-only" role="status">
              กำลังโหลด…
            </span>
            <div className="skel" />
            <div className="skel w-70" />
            <div className="skel" />
            <div className="skel w-50" />
          </div>
        </div>
      )}

      {data && items.length === 0 && (
        <div className="card">
          <div className="empty">
            <Icon name="box" />
            <h3>ยังไม่มีรายการอุปกรณ์</h3>
            <p>เพิ่มรายการแรก เช่น "หุ่น Botley" หรือ "สนามไวนิล Botley"</p>
            <button className="btn btn-primary" type="button" onClick={() => setDlg({ kind: 'item', item: null })}>
              <Icon name="plus" />
              เพิ่มรายการ
            </button>
          </div>
        </div>
      )}

      {data && items.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="t stack-sm">
              <caption className="sr-only">รายการอุปกรณ์ทั้งหมด</caption>
              <thead>
                <tr>
                  <th scope="col">รายการ</th>
                  <th scope="col">ชนิด</th>
                  <th scope="col">ใช้ในชุด</th>
                  <th scope="col" className="num">
                    ของทั้งหมด
                  </th>
                  <th scope="col">สถานะ</th>
                  <th scope="col">
                    <span className="sr-only">จัดการ</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items
                  .filter((it) => showHidden || it.active)
                  .map((it) => {
                    const used = usedIn(it.id)
                    const img = itemIcon.get(it.id)
                    return (
                      <tr key={it.id} className={it.active ? undefined : 'is-hidden-item'}>
                        <th scope="row">
                          <span className="item-name-cell">
                            {img && <img src={`/robots/${img}.svg`} alt="" width={22} height={22} />}
                            <span>
                              {it.name} <span className="muted xs">({it.unit})</span>
                            </span>
                          </span>
                          {it.name === 'ถ่านชาร์จ' && <span className="cell-sub">ถ่านสำรอง (ไม่รวมถ่านในตัวหุ่น)</span>}
                        </th>
                        <td data-label="ชนิด">
                          {it.kind === 'loan' ? <span className="nowrap">ยืมแล้วกลับ</span> : <span className="badge b-outline">ให้แล้วไม่กลับ</span>}
                        </td>
                        <td data-label="ใช้ในชุด">
                          {used.length ? (
                            <span className="type-chips">
                              {used.map((n) => (
                                <span className="chip" key={n}>
                                  {n}
                                </span>
                              ))}
                            </span>
                          ) : (
                            <span className="muted small">ไม่อยู่ในชุดใด</span>
                          )}
                        </td>
                        <td className="num" data-label="ของทั้งหมด">
                          {fmt(it.total)}
                        </td>
                        <td data-label="สถานะ">
                          {it.active ? <span className="badge b-ok">ใช้งาน</span> : <span className="badge b-muted">ซ่อนอยู่</span>}
                        </td>
                        <td className="r no-label nowrap">
                          <button
                            className="btn btn-sm btn-ghost"
                            type="button"
                            aria-label={`แก้ไข ${it.name}`}
                            onClick={() => setDlg({ kind: 'item', item: it })}
                          >
                            <Icon name="edit" />
                            แก้ไข
                          </button>
                          {it.active ? (
                            <button className="btn btn-sm btn-ghost" type="button" aria-label={`ซ่อน ${it.name}`} onClick={() => hideItem(it)}>
                              <Icon name="eyeoff" />
                              ซ่อน
                            </button>
                          ) : (
                            <button
                              className="btn btn-sm btn-ghost"
                              type="button"
                              aria-label={`แสดง ${it.name}`}
                              onClick={() => void run(() => setItemActive(it.id, true), 'แสดงรายการแล้ว', setItemsErr)}
                            >
                              <Icon name="eye" />
                              แสดง
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="xs muted" style={{ marginTop: 8 }}>
        ของทั้งหมด = รวมทุกสำนักงาน (พร้อมใช้ + เสีย + ไปทดสอบอยู่) · ถ่านที่อยู่ในตัวหุ่นนับรวมกับหุ่นแล้ว — "ถ่านชาร์จ"
        ในรายการนี้คือถ่านสำรอง · รายการที่ซ่อนจะไม่แสดงในหน้าย้ายของ / ไปทดสอบ / ตรวจนับ และไม่ถูกคำนวณในชุด
        แต่ประวัติเดิมยังอยู่ครบ (ไม่มีการลบถาวร)
      </p>
    </>
  )

  const kitCard = (t: RobotType) => {
    const own = rulesOf(t.id)
    const sorted = [...own].sort((a, b) => BASIS_ORDER[a.basis] - BASIS_ORDER[b.basis])
    const mode = modes[t.id] ?? 'test'
    const calc = calcFor(t, mode)
    const loopAny = !calcFor(t, 'test') || !calcFor(t, 'give')
    const noStudent = own.length > 0 && !own.some((r) => r.basis === 'student')
    const schools = data?.schoolCount[t.edu_name] ?? 0
    const isHiddenItem = (id: string | null) => !!id && !itemMap.get(id)?.active
    const headId = `kh-${t.id}`
    // บอกเรื่องถ่านสำรองเฉพาะชุดที่มีของ "ให้โรงเรียนเท่านั้น" (เช่น ถ่านชาร์จสำรอง 12 ก้อน)
    const showBatteryNote = own.some((r) => r.appliesTo === 'give')

    return (
      <article key={t.id} className={`card kit${t.active ? '' : ' is-hidden-kit'}`} aria-labelledby={headId}>
        <div className="card-head">
          <RobotPic type={t} />
          <div className="title">
            <h2 id={headId}>
              {t.name} {!t.active && <span className="badge b-muted">ซ่อนอยู่</span>}
            </h2>
            <span className="schools">{schools ? `ใช้ใน ${schools} โรงเรียน` : 'ยังไม่มีโรงเรียนที่ใช้ชื่อนี้ใน edu'}</span>
          </div>
          <div className="right">
            <button className="btn btn-sm btn-ghost" type="button" aria-label={`เปลี่ยนชื่อ ${t.name}`} onClick={() => setDlg({ kind: 'type', type: t })}>
              <Icon name="edit" />
              <span className="hide-sm">เปลี่ยนชื่อ</span>
            </button>
            {t.active ? (
              <button className="btn btn-sm btn-ghost" type="button" aria-label={`ซ่อน ${t.name}`} onClick={() => hideType(t)}>
                <Icon name="eyeoff" />
                <span className="hide-sm">ซ่อน</span>
              </button>
            ) : (
              <button
                className="btn btn-sm btn-ghost"
                type="button"
                aria-label={`แสดง ${t.name}`}
                onClick={() => void run(() => setTypeActive(t.id, true), 'แสดงชนิดหุ่นแล้ว', setKitsErr)}
              >
                <Icon name="eye" />
                <span className="hide-sm">แสดง</span>
              </button>
            )}
          </div>
        </div>
        {t.variant && (
          <div className="kit-note">
            <Icon name="info" />
            <span>EDU ส่งมาเป็น {t.edu_name} — เลือกรุ่นให้โรงเรียนในหน้าโรงเรียน</span>
          </div>
        )}
        <div className="kit-spare">
          <span className="lbl">ชุดสำรองตอนไปทดสอบ:</span> <strong>{t.spare_sets} ชุด</strong>
          <button
            className="btn btn-sm btn-ghost"
            type="button"
            aria-label={`แก้จำนวนชุดสำรองของ ${t.name}`}
            onClick={() => setDlg({ kind: 'spare', type: t })}
          >
            <Icon name="edit" />
            แก้
          </button>
        </div>

        {sorted.length ? (
          <ul className="rules" aria-label={`อุปกรณ์ในชุด ${t.name}`}>
            {sorted.map((r) => {
              const hid = r.items.every(isHiddenItem) || isHiddenItem(r.baseItemId)
              const plain = ruleTextPlain(r, itemMap)
              return (
                <li key={r.id} className={r.basis === 'item' ? 'is-child' : undefined}>
                  <span className="txt">
                    <RuleText rule={r} items={itemMap} />
                    <UseBadge use={r.appliesTo} />
                    {hid && (
                      <>
                        {' '}
                        <span className="badge b-muted">ซ่อนอยู่ — ไม่ถูกคำนวณ</span>
                      </>
                    )}
                    {isChoiceRule(r) && (
                      <span className="alts">เลือกได้: {r.items.map((id) => itemMap.get(id)?.name ?? '?').join(' / ')}</span>
                    )}
                  </span>
                  <span className="rule-actions">
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      aria-label={`แก้ไข: ${plain}`}
                      title="แก้ไข"
                      onClick={() => setDlg({ kind: 'rule', type: t, rule: r })}
                    >
                      <Icon name="edit" />
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      aria-label={`ลบ: ${plain}`}
                      title="ลบออกจากชุด"
                      style={{ color: 'var(--danger-fg)' }}
                      onClick={() => deleteRule(t, r)}
                    >
                      <Icon name="x" />
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="kit-empty">
            <strong style={{ color: 'var(--ink)' }}>ยังไม่มีอุปกรณ์ในชุดนี้</strong>
            <div className="small">เริ่มจากตัวหุ่น เช่น "หุ่น {t.name} 1 ตัว ต่อ เด็ก 1 คน"</div>
          </div>
        )}

        {loopAny ? (
          <div className="alert alert-danger kit-warn">
            <Icon name="alert" />
            <div>มีบรรทัดที่คิดวนกัน (เช่น ก ต่อ ข และ ข ต่อ ก) — คำนวณไม่ได้</div>
          </div>
        ) : noStudent ? (
          <div className="alert alert-warn kit-warn">
            <Icon name="alert" />
            <div>ยังไม่มีบรรทัดที่ "คิดต่อจำนวนเด็ก" — หุ่นและของที่คิดต่อหุ่นจะได้ 0</div>
          </div>
        ) : null}

        {sorted.length > 0 && calc && (
          <div className="kit-sample">
            <span className="seg" role="group" aria-label={`ตัวอย่างการคำนวณของ ${t.name}`}>
              {(['test', 'give'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setModes((s) => ({ ...s, [t.id]: m }))}>
                  {m === 'test' ? 'ไปทดสอบ' : 'ให้โรงเรียน'}
                </button>
              ))}
            </span>
            <div className="muted">
              {ctxText(mode, kids, gives, t.spare_sets)} → {mode === 'test' ? 'ต้องพาไป' : 'ต้องให้'}:
            </div>
            <div className="chips">
              {calc.list.length ? (
                calc.list.map((x) => (
                  <span className="chip" key={x.key}>
                    {x.name} <b>{fmt(x.n)}</b> {x.unit}
                    {x.parts.length > 1 && <span className="xs muted"> ({x.parts.join(' + ')})</span>}
                  </span>
                ))
              ) : (
                <span className="muted">— ไม่มีของที่ใช้ตอนนี้ —</span>
              )}
            </div>
            {mode === 'test' && showBatteryNote && <div className="note">ถ่านชาร์จสำรองไม่คิดให้ตอนไปทดสอบ — เจ้าหน้าที่เพิ่มเองในหน้าไปทดสอบ</div>}
          </div>
        )}

        <div className="card-foot">
          <button className="btn btn-sm" type="button" id={`add-rule-${t.id}`} onClick={() => setDlg({ kind: 'rule', type: t, rule: null })}>
            <Icon name="plus" />
            เพิ่มอุปกรณ์ในชุด
          </button>
        </div>
      </article>
    )
  }

  const kitsPanel = (
    <>
      <div className="alert alert-info" style={{ marginBottom: 16 }}>
        <Icon name="info" />
        <div>
          ชุดอุปกรณ์ใช้คิด 2 แบบ: <strong>ไปทดสอบ</strong> (คิดจากห้องที่เด็กมากที่สุด + ชุดสำรอง) และ <strong>ให้โรงเรียน</strong>{' '}
          (คิดจากจำนวนชุดที่ให้) · ปัดขึ้นเสมอ · ถ่านที่อยู่ในตัวหุ่นนับรวมกับหุ่นแล้ว ไม่ต้องใส่ในชุด ·
          แก้แล้วมีผลกับรายการที่สร้างใหม่เท่านั้น
        </div>
      </div>

      <div className="toolbar">
        <span className="sample small">
          ลองคิดกับ{' '}
          <span className="num-unit">
          <label htmlFor="sample-kids">ห้องเด็ก</label>
          <input
            className="input input-num"
            id="sample-kids"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={kidsStr}
            onChange={(e) => setKidsStr(e.target.value)}
            onBlur={() => setKidsStr(String(kids))}
          />
          คน
          </span>{' '}
          ·{' '}
          <span className="num-unit">
            <label htmlFor="sample-give">ให้โรงเรียน</label>
            <input
              className="input input-num"
              id="sample-give"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={givesStr}
              onChange={(e) => setGivesStr(e.target.value)}
              onBlur={() => setGivesStr(String(gives))}
            />
            ชุด
          </span>
        </span>
        <label className="check">
          <input type="checkbox" id="show-hidden-types" checked={showHiddenTypes} onChange={(e) => setShowHiddenTypes(e.target.checked)} />{' '}
          <span>แสดงชนิดหุ่นที่ซ่อนไว้ ({hiddenTypes})</span>
        </label>
        <span className="spacer" />
        <button className="btn" type="button" id="add-type" onClick={() => setDlg({ kind: 'type', type: null })}>
          <Icon name="plus" />
          เพิ่มชนิดหุ่น
        </button>
      </div>

      <ErrorAlert text={kitsErr} />
      {loadError}

      {loading && (
        <div className="kits" aria-busy="true">
          {[0, 1].map((k) => (
            <div className="card card-body" key={k}>
              <div className="skel h-lg w-30" />
              <div className="skel" />
              <div className="skel w-70" />
              <div className="skel" />
            </div>
          ))}
        </div>
      )}

      {data && types.length === 0 && (
        <div className="card">
          <div className="empty">
            <Icon name="wrench" />
            <h3>ยังไม่มีชนิดหุ่น</h3>
            <p>เพิ่มชนิดหุ่นให้ตรงกับที่ edu ใช้ เช่น "Botley" แล้วใส่อุปกรณ์ในชุด</p>
            <button className="btn btn-primary" type="button" onClick={() => setDlg({ kind: 'type', type: null })}>
              <Icon name="plus" />
              เพิ่มชนิดหุ่น
            </button>
          </div>
        </div>
      )}

      {data && types.length > 0 && <div className="kits">{types.filter((t) => showHiddenTypes || t.active).map(kitCard)}</div>}
    </>
  )

  return (
    <div className="items-page">
      <title>จัดการอุปกรณ์ — คลังอุปกรณ์กลาง</title>
      <div className="page-head">
        <div>
          <h1>จัดการอุปกรณ์</h1>
          <p className="desc">รายการอุปกรณ์ในคลัง และชุดอุปกรณ์ของหุ่นแต่ละชนิด (ใช้คำนวณตอนไปทดสอบ และตอนให้โรงเรียน)</p>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="ส่วนที่จัดการ">
        {TABS.map((tb, i) => (
          <button
            key={tb.id}
            ref={(el) => {
              tabRefs.current[tb.id] = el
            }}
            role="tab"
            type="button"
            id={`t-${tb.id}`}
            aria-controls={`p-${tb.id}`}
            aria-selected={tab === tb.id}
            tabIndex={tab === tb.id ? 0 : -1}
            onClick={() => setTab(tb.id)}
            onKeyDown={(e) => onTabKey(e, i)}
          >
            <Icon name={tb.icon} />
            {tb.label}{' '}
            {data && <span className="count">{tb.id === 'items' ? visibleItems.length : visibleTypes.length}</span>}
          </button>
        ))}
      </div>

      <section id="p-items" role="tabpanel" aria-labelledby="t-items" hidden={tab !== 'items'}>
        {itemsPanel}
      </section>
      <section id="p-kits" role="tabpanel" aria-labelledby="t-kits" hidden={tab !== 'kits'}>
        {kitsPanel}
      </section>

      {dlg?.kind === 'confirm' && <ConfirmDialog spec={dlg.spec} onClosed={closeDlg} />}
      {dlg?.kind === 'item' && (
        <ItemDialog
          item={dlg.item}
          items={items}
          onClosed={closeDlg}
          onSaved={(isNew) => afterSave(isNew ? 'เพิ่มรายการแล้ว' : 'บันทึกการแก้ไขแล้ว')}
        />
      )}
      {dlg?.kind === 'type' && (
        <TypeDialog
          type={dlg.type}
          types={types}
          onClosed={closeDlg}
          onSaved={(isNew) => afterSave(isNew ? 'เพิ่มชนิดหุ่นแล้ว — ใส่อุปกรณ์ในชุดต่อได้เลย' : 'เปลี่ยนชื่อแล้ว')}
        />
      )}
      {dlg?.kind === 'spare' && <SpareDialog type={dlg.type} onClosed={closeDlg} onSaved={() => afterSave('บันทึกชุดสำรองแล้ว')} />}
      {dlg?.kind === 'rule' && (
        <RuleDialog
          type={dlg.type}
          rule={dlg.rule}
          rules={rulesOf(dlg.type.id)}
          items={items}
          itemMap={itemMap}
          kids={kids}
          gives={gives}
          onClosed={closeDlg}
          onSaved={(isNew) => afterSave(isNew ? 'เพิ่มในชุดแล้ว' : 'บันทึกการแก้ไขแล้ว')}
        />
      )}
      {toastNode}
    </div>
  )
}
