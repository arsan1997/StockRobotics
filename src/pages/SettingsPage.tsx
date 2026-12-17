// ตั้งค่า: เมนูแอดมิน + บัญชีของฉัน · อุปกรณ์ของหุ่นแต่ละชนิด (เพิ่ม/แก้/ลบที่เดียว เปลี่ยนตามทุกหน้า)
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/context'
import { ROLE_DESC, ROLE_LABEL } from '../auth/types'
import { useData } from '../state/data'
import { useOnline, usePageHead, useToast } from '../state/ui'
import { SHOW_TRIPS } from '../lib/features'
import { rpc } from '../lib/errors'
import { fmt, shortOffice } from '../lib/format'
import { canPromptInstall, isIos, isStandalone, onInstallChange, promptInstall } from '../lib/pwa'
import type { KitLine, KitMode } from '../lib/types'
import { Ico, RobotImg } from '../components/Icon'
import { Sheet } from '../components/Sheet'

function InstallRow() {
  const [, force] = useState(0)
  useEffect(() => onInstallChange(() => force((n) => n + 1)), [])
  if (isStandalone()) return null
  if (canPromptInstall()) {
    return (
      <div className="install">
        <div>
          <b>ติดตั้งเป็นแอปบนมือถือ</b>
          เปิดได้จากหน้าจอหลัก ใช้ตรวจนับในคลังได้สะดวก
        </div>
        <button className="btn main" type="button" onClick={() => void promptInstall()}>
          ติดตั้ง
        </button>
      </div>
    )
  }
  if (isIos()) {
    return (
      <div className="install">
        <div>
          <b>ติดตั้งเป็นแอปบน iPhone/iPad</b>
          ใน Safari กดปุ่ม แชร์ แล้วเลือก "เพิ่มไปยังหน้าจอโฮม"
        </div>
      </div>
    )
  }
  return null
}

export default function SettingsPage() {
  usePageHead('ตั้งค่า')
  const { profile, role, isAdmin, isSuper, officeIds, signOut } = useAuth()
  const d = useData()
  const nav = useNavigate()
  if (!profile || !role) return null
  return (
    <>
      {isAdmin && (
        <section className="menu">
          <button className="line tap" type="button" onClick={() => nav('/settings/items')}>
            <Ico name="robot" />
            <div className="nm">
              อุปกรณ์ของหุ่นแต่ละชนิด<span>หุ่น 1 ตัวใช้อะไรบ้าง{SHOW_TRIPS && ' · ชุดสำรอง'}</span>
            </div>
            <div className="arrow">›</div>
          </button>
          {isSuper ? (
            <button className="line tap" type="button" onClick={() => nav('/settings/users')}>
              <Ico name="users" />
              <div className="nm">
                ผู้ใช้และรหัสผ่าน<span>สร้างบัญชี · ตั้งไอดี/รหัสผ่าน · กำหนดสิทธิ์</span>
              </div>
              <div className="arrow">›</div>
            </button>
          ) : (
            <div className="line" style={{ opacity: 0.45 }}>
              <Ico name="lock" />
              <div className="nm">
                ผู้ใช้และรหัสผ่าน<span>เฉพาะแอดมินสูงสุด</span>
              </div>
            </div>
          )}
        </section>
      )}
      <div className="group">บัญชีของฉัน</div>
      <section>
        <div className="line">
          <div className="avatar">{profile.display_name.slice(0, 1)}</div>
          <div className="nm">
            {profile.display_name}
            <span>
              {ROLE_LABEL[role]} · ไอดี {profile.username}
            </span>
          </div>
        </div>
        {role === 'staff' && (
          <div className="line">
            <div className="nm">
              สำนักงานที่ดูแล
              <span>
                {profile.all_offices ? 'ทุกสำนักงาน' : officeIds.map((id) => shortOffice(d.officeName(id))).join(', ') || '—'} · เปลี่ยนได้โดยแอดมินสูงสุด
              </span>
            </div>
          </div>
        )}
        <p className="calc-hint" style={{ padding: '10px 0' }}>{ROLE_DESC[role]}</p>
        <button className="line tap" type="button" style={{ color: '#D33A2C' }} onClick={() => void signOut()}>
          <div className="nm">ออกจากระบบ</div>
        </button>
      </section>
      <InstallRow />
    </>
  )
}

/** เลือกชนิดหุ่นที่จะตั้งค่าอุปกรณ์ */
export function KitGroupsPage() {
  usePageHead('อุปกรณ์ของหุ่น', { back: true })
  const d = useData()
  const { isAdmin } = useAuth()
  const nav = useNavigate()
  if (!isAdmin) return <div className="empty">เฉพาะแอดมิน</div>
  return (
    <>
      <div className="group" style={{ paddingTop: 8 }}>
        เลือกชนิดหุ่น
      </div>
      <section>
        {d.groups.map((g) => {
          const n = d.lines.filter((l) => l.group_key === g.key && l.active).length
          return (
            <button key={g.key} className="line tap" type="button" onClick={() => nav(`/settings/items/${g.key}`)}>
              <RobotImg img={g.img} />
              <div className="nm">
                {g.name}
                <span>
                  {n} รายการ · สำรอง {g.spare} ชุด
                </span>
              </div>
              <div className="arrow">›</div>
            </button>
          )
        })}
      </section>
    </>
  )
}

const MODE: Record<KitMode, string> = { robot: 'ต่อหุ่น 1 ตัว', trip: 'ต่อครั้ง' }

/** รายการอุปกรณ์ของหุ่น 1 ชนิด */
export function KitPage() {
  const { group = '' } = useParams()
  const d = useData()
  const { isAdmin } = useAuth()
  const g = d.groupByKey.get(group)
  usePageHead('อุปกรณ์ของหุ่น', { back: true })
  const [edit, setEdit] = useState<KitLine | 'new' | null>(null)
  const [spareOpen, setSpareOpen] = useState(false)
  if (!isAdmin) return <div className="empty">เฉพาะแอดมิน</div>
  if (!g) return <div className="empty">ไม่พบชนิดหุ่นนี้</div>
  const robots = d.items.filter((i) => i.group_key === g.key && i.is_robot && i.active)
  const lines = d.lines.filter((l) => l.group_key === g.key && l.active).sort((a, b) => a.sort - b.sort)
  const forName = (code: string | null) => (code ? d.items.find((i) => i.code === code)?.name.replace(/^หุ่น/, '') : null)
  return (
    <>
      <section className="robot-h">
        <RobotImg img={g.img} />
        <div>
          <h2>{g.name}</h2>
          <p>หุ่น 1 ตัว ใช้อุปกรณ์อะไรบ้าง</p>
        </div>
      </section>
      <div className="kit-tip">เพิ่ม แก้ หรือลบอุปกรณ์ที่นี่ที่เดียว แล้วจะเปลี่ยนตามทุกหน้า — สต็อกทุกสำนักงาน, หุ่นของทุกโรงเรียน, {SHOW_TRIPS && 'ไปทดสอบ, '}โอนของ</div>
      {(['robot', 'trip'] as const).map((m) => {
        const list = lines.filter((l) => l.mode === m)
        if (m === 'trip' && !list.length) return null
        return (
          <div key={m}>
            <div className="group">
              {m === 'robot' ? (
                <>
                  คิดต่อหุ่น 1 ตัว <small style={{ fontWeight: 400 }}>· หุ่น 10 ตัว = ×10</small>
                </>
              ) : (
                <>
                  คิดต่อครั้ง <small style={{ fontWeight: 400 }}>· หุ่นกี่ตัวก็ได้เท่านี้</small>
                </>
              )}
            </div>
            <section>
              {m === 'robot' &&
                robots.map((r) => (
                  <div className="line" key={r.id}>
                    <Ico name="robot" />
                    <div className="nm">
                      {r.name}
                      <span>หุ่น 1 ตัวต่อเด็ก 1 คน (แก้ไม่ได้)</span>
                    </div>
                    <div className="per">
                      <b>1</b>ตัว
                    </div>
                  </div>
                ))}
              {list.map((l) => {
                const fn = forName(l.for_code)
                const sub = [robots.length > 1 ? (fn ? `เฉพาะ${fn}` : 'ทั้งสองแบบ') : '', l.note ?? ''].filter(Boolean).join(' · ')
                return (
                  <button key={l.id} className="line tap" type="button" onClick={() => setEdit(l)}>
                    <Ico name={l.icon} />
                    <div className="nm">
                      {l.name}
                      {sub && <span>{sub}</span>}
                    </div>
                    <div className="per">
                      <b>{l.per}</b>
                      {l.unit}
                    </div>
                    <div className="arrow">›</div>
                  </button>
                )
              })}
            </section>
          </div>
        )
      })}
      <button className="add" type="button" onClick={() => setEdit('new')}>
        ＋ เพิ่มอุปกรณ์
      </button>
      {SHOW_TRIPS && (
        <>
          <div className="group" style={{ paddingTop: 4 }}>
            ตอนไปทดสอบ
          </div>
          <section>
            <button className="line tap" type="button" onClick={() => setSpareOpen(true)}>
              <Ico name="robot" />
              <div className="nm">
                ชุดสำรอง<span>พาไปเผื่อเสีย นอกจากที่คำนวณได้</span>
              </div>
              <div className="per">
                <b>{g.spare}</b>ชุด
              </div>
              <div className="arrow">›</div>
            </button>
          </section>
        </>
      )}
      <KitLineSheet group={g.key} line={edit} onClose={() => setEdit(null)} />
      <SpareSheet group={g.key} open={spareOpen} onClose={() => setSpareOpen(false)} />
    </>
  )
}

function Stepper({ value, onChange, min = 0, max = 999, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="stepper">
      <button type="button" aria-label={`ลด ${label}`} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Math.min(max, Math.max(min, parseInt(e.target.value, 10) || 0)))}
      />
      <button type="button" aria-label={`เพิ่ม ${label}`} onClick={() => onChange(Math.min(max, value + 1))}>
        ＋
      </button>
    </div>
  )
}

function KitLineSheet({ group, line, onClose }: { group: string; line: KitLine | 'new' | null; onClose: () => void }) {
  const d = useData()
  const toast = useToast()
  const online = useOnline()
  const isNew = line === 'new'
  const l = line && line !== 'new' ? line : null
  const robots = d.items.filter((i) => i.group_key === group && i.is_robot && i.active)
  const [name, setName] = useState('')
  const [mode, setMode] = useState<KitMode>('robot')
  const [per, setPer] = useState(1)
  const [unit, setUnit] = useState('ชิ้น')
  const [forCode, setForCode] = useState<string>('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    setName(l?.name ?? '')
    setMode(l?.mode ?? 'robot')
    setPer(l?.per ?? 1)
    setUnit(l?.unit ?? 'ชิ้น')
    setForCode(l?.for_code ?? '')
    setNote(l?.note ?? '')
    setErr(null)
    setBusy(false)
  }, [line, l])

  const save = async () => {
    if (!name.trim()) return setErr('กรุณาใส่ชื่ออุปกรณ์')
    setBusy(true)
    setErr(null)
    try {
      await rpc('kit_line_save', {
        p_id: l?.id ?? null, p_group: group, p_name: name, p_unit: unit, p_mode: mode, p_per: per,
        p_for_code: forCode || null, p_note: note,
      })
      await d.reload()
      toast(isNew ? `เพิ่ม "${name.trim()}" แล้ว · ขึ้นทุกสำนักงานและทุกโรงเรียน` : 'บันทึกแล้ว · เปลี่ยนตามทุกหน้า')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!l) return
    const ids = d.items.filter((i) => i.kit_line_id === l.id).map((i) => i.id)
    const inOffices = d.officeStock.filter((s) => ids.includes(s.item_id)).reduce((a, s) => a + s.qty + s.out_qty, 0)
    const inSchools = d.schoolStock.filter((s) => ids.includes(s.item_id)).reduce((a, s) => a + s.qty, 0)
    const warn = inOffices || inSchools
      ? `\n\nตอนนี้ยังมีของนี้อยู่: สำนักงานรวม ${fmt(inOffices)} · โรงเรียนรวม ${fmt(inSchools)}\nลบแล้วจะไม่แสดงในทุกหน้า (ประวัติเดิมยังอยู่)`
      : ''
    if (!window.confirm(`ลบ "${l.name}" ออกจากชุด ${d.groupByKey.get(group)?.name}?${warn}`)) return
    setBusy(true)
    try {
      await rpc('kit_line_delete', { p_id: l.id })
      await d.reload()
      toast('ลบแล้ว · ไม่แสดงในทุกหน้า')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Sheet open={!!line} onClose={onClose} label={isNew ? 'เพิ่มอุปกรณ์' : 'แก้อุปกรณ์'}>
      <div className="sheet-h">{isNew ? 'เพิ่มอุปกรณ์' : 'แก้อุปกรณ์'}</div>
      <label className="fld">
        <span>ชื่ออุปกรณ์</span>
        <input type="text" maxLength={60} value={name} placeholder="เช่น ที่ชาร์จถ่าน" onChange={(e) => { setName(e.target.value); setErr(null) }} />
      </label>
      <div className="fld">
        <span>คิดจำนวนแบบไหน</span>
        <div className="seg" role="radiogroup">
          {(Object.keys(MODE) as KitMode[]).map((m) => (
            <label key={m}>
              <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />
              <span>{MODE[m]}</span>
            </label>
          ))}
        </div>
        <small>
          {mode === 'robot'
            ? 'เช่น สนาม 1 แผ่นต่อหุ่น → พาหุ่น 10 ตัว ได้สนาม 10 แผ่น'
            : 'เช่น ถ่านสำรอง 12 ก้อน → ให้ 10 ชุดหรือ 30 ชุด ก็ได้ 12 ก้อนเท่าเดิม'}
        </small>
      </div>
      <div className="fld">
        <span>{mode === 'robot' ? 'จำนวนต่อหุ่น 1 ตัว' : 'จำนวนต่อครั้ง'}</span>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Stepper value={per} onChange={setPer} min={1} label="จำนวน" />
          <input
            type="text"
            aria-label="หน่วย"
            maxLength={12}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            style={{ width: 80, height: 50, border: 0, borderRadius: 14, background: 'var(--soft)', textAlign: 'center', font: 'inherit' }}
          />
        </div>
      </div>
      {robots.length > 1 && (
        <div className="fld">
          <span>ใช้กับหุ่น{d.groupByKey.get(group)?.name}แบบไหน</span>
          <div className="seg" role="radiogroup">
            {[{ code: '', label: 'ทั้งสองแบบ' }, ...robots.map((r) => ({ code: r.code ?? '', label: r.name.replace(/^หุ่น/, '') }))].map((o) => (
              <label key={o.code}>
                <input type="radio" name="for" checked={forCode === o.code} onChange={() => setForCode(o.code)} />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      <label className="fld">
        <span>หมายเหตุ (ไม่ใส่ก็ได้)</span>
        <input type="text" maxLength={120} value={note} placeholder="เช่น ใส่กล่องเดียวกับหุ่น" onChange={(e) => setNote(e.target.value)} />
      </label>
      {err && <div className="errline" role="alert">{err}</div>}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={onClose}>
          ยกเลิก
        </button>
        <button type="button" className="btn main" disabled={busy || !online} onClick={save}>
          {busy ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
      </div>
      {!isNew && (
        <button type="button" className="del" disabled={busy || !online} onClick={remove}>
          ลบอุปกรณ์นี้
        </button>
      )}
    </Sheet>
  )
}

function SpareSheet({ group, open, onClose }: { group: string; open: boolean; onClose: () => void }) {
  const d = useData()
  const toast = useToast()
  const online = useOnline()
  const g = d.groupByKey.get(group)
  const [n, setN] = useState(g?.spare ?? 2)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setN(g?.spare ?? 2)
      setErr(null)
      setBusy(false)
    }
  }, [open]) // ตั้งค่าเริ่มต้นเฉพาะตอนเปิดแผ่น: ข้อมูลที่ดึงอัตโนมัติต้องไม่ทับเลขที่กำลังแก้
  const save = async () => {
    setBusy(true)
    try {
      await rpc('group_spare_save', { p_group: group, p_spare: n })
      await d.reload()
      toast('บันทึกแล้ว')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Sheet open={open} onClose={onClose} label="ชุดสำรอง">
      <div className="sheet-h">ชุดสำรองตอนไปทดสอบ</div>
      <div className="fld">
        <span>พาไปเผื่อกี่ชุด (ปิดได้ตอนไปทดสอบแต่ละครั้ง)</span>
        <Stepper value={n} onChange={setN} max={50} label="ชุดสำรอง" />
      </div>
      {err && <div className="errline" role="alert">{err}</div>}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={onClose}>
          ยกเลิก
        </button>
        <button type="button" className="btn main" disabled={busy || !online} onClick={save}>
          {busy ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
      </div>
    </Sheet>
  )
}
