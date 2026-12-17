// ประวัติทุกการบันทึก: กรองชนิด · ดูใครทำ เดิม→ใหม่ · ยกเลิกรายการ (ทำกลับด้าน) · ดาวน์โหลด Excel
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/context'
import { useData, type DataValue } from '../state/data'
import { SHOW_TRIPS } from '../lib/features'
import { useOnline, usePageHead, useToast } from '../state/ui'
import { supabase } from '../lib/supabase'
import { errMsg, rpc } from '../lib/errors'
import { dayLabel, fmt, hhmm, isToday, shortOffice, whenLabel } from '../lib/format'
import type { Log, LogKind } from '../lib/types'
import { Svg } from '../components/Icon'
import { Sheet } from '../components/Sheet'
import { Loading } from '../components/parts'

const KIND: Record<LogKind, { label: string; color: string; bg: string; icon: string }> = {
  count: { label: 'อัปเดตสต็อก', color: '#6B7280', bg: '#F1F2F4', icon: 'edit' },
  move: { label: 'โอนของ', color: '#3F5AA8', bg: '#EEF1FA', icon: 'move' },
  give: { label: 'ให้โรงเรียน', color: '#C2410C', bg: '#FFF1EC', icon: 'gift' },
  school: { label: 'บันทึกหุ่นโรงเรียน', color: '#8A5CF6', bg: '#F3EEFE', icon: 'school' },
  out: { label: 'ไปทดสอบ', color: '#E8542A', bg: '#FFF1EC', icon: 'go' },
  tripedit: { label: 'แก้รอบไปทดสอบ', color: '#E8542A', bg: '#FFF1EC', icon: 'edit' },
  back: { label: 'หุ่นกลับครบ', color: '#0E8C8C', bg: '#E6F5F5', icon: 'back' },
  cancel: { label: 'ยกเลิกรายการ', color: '#6B7280', bg: '#F1F2F4', icon: 'undo' },
}
const TRIP_KINDS = ['out', 'tripedit', 'back']
const ALL_FILTERS: [string, string][] = [
  ['all', 'ทั้งหมด'], ['count', 'อัปเดตสต็อก'], ['move', 'โอนของ'], ['give', 'ให้โรงเรียน'], ['school', 'หุ่นโรงเรียน'],
  ['out', 'ไปทดสอบ'], ['tripedit', 'แก้รอบ'], ['back', 'หุ่นกลับครบ'], ['cancel', 'ยกเลิก'],
]
const FILTERS = ALL_FILTERS.filter(([k]) => SHOW_TRIPS || !TRIP_KINDS.includes(k))
const PAGE = 200

function titleOf(e: Log, d: DataValue, refKind?: LogKind) {
  const sch = e.school_id ? d.schoolById.get(e.school_id)?.name ?? 'โรงเรียน' : ''
  switch (e.kind) {
    case 'cancel':
      return `ยกเลิก: ${refKind ? KIND[refKind].label : 'รายการ'}`
    case 'move':
      return `โอนของ ${shortOffice(d.officeName(e.office_id))} → ${shortOffice(d.officeName(e.to_office_id))}`
    case 'school':
      return `${e.first ? 'บันทึกหุ่นครั้งแรก' : 'แก้หุ่นโรงเรียน'} · ${sch}`
    case 'back': {
      const miss = e.log_lines.filter((l) => l.side === 'ours').reduce((t, l) => t + Math.max(0, (l.before ?? l.qty) - l.qty), 0)
      return `${miss ? `หุ่นกลับ (ขาด ${miss})` : KIND.back.label} · ${sch}`
    }
    case 'out':
    case 'give':
    case 'tripedit':
      return `${KIND[e.kind].label} · ${sch}`
    default:
      return `${KIND[e.kind].label}${d.office === 'all' ? ` · ${shortOffice(d.officeName(e.office_id))}` : ''}`
  }
}

const robotLines = (e: Log, d: DataValue, side: 'ours' | 'school' = 'ours') =>
  e.log_lines.filter((l) => l.side === side && d.itemById.get(l.item_id)?.is_robot)

/** ยกเลิกได้ไหม → null = ได้ / ข้อความบอกเหตุผล */
function cantCancel(e: Log, d: DataValue, auth: ReturnType<typeof useAuth>): string | null {
  if (auth.role === 'viewer') return 'บัญชีนี้ดูได้อย่างเดียว'
  if (e.cancelled_at) return 'ยกเลิกไปแล้ว'
  if (e.kind === 'out') {
    return d.trips.some((t) => t.id === e.trip_id) ? 'ถ้าไม่ได้ไปแล้ว ใช้ "ยกเลิกรอบนี้" ในเมนูทดสอบ' : 'รอบนี้ปิดไปแล้ว'
  }
  if (e.kind === 'back' || e.kind === 'tripedit') return 'ถ้าบันทึกผิด ใช้ "อัปเดตสต็อก" แก้ตัวเลข'
  if (e.kind === 'school' || e.kind === 'give') return 'ถ้าบันทึกผิด แก้ใหม่ที่หน้าอัปเดตหุ่นโรงเรียน (และใช้อัปเดตสต็อกถ้าต้องคืนของ)'
  if (e.kind === 'cancel') return 'รายการยกเลิก ยกเลิกซ้ำไม่ได้'
  if (!e.office_id || !auth.canEditOffice(e.office_id)) return 'รายการของสำนักงานอื่น ให้คนที่ดูแลหรือแอดมินยกเลิก'
  if (!auth.isAdmin && (e.created_by !== auth.user?.id || !isToday(e.created_at))) {
    return 'เจ้าหน้าที่ยกเลิกได้เฉพาะรายการของตัวเองภายในวันเดียวกัน · ถ้าเก่ากว่านั้นให้แอดมินยกเลิก'
  }
  return null
}

function csvCell(v: string | number | null | undefined) {
  let s = v === null || v === undefined ? '' : String(v)
  // กันสูตร Excel (formula injection): ข้อความที่ขึ้นต้นด้วย = + - @ แท็บ หรือ CR ใส่ ' นำหน้า (ตัวเลขจริงไม่แตะ)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export default function HistoryPage() {
  usePageHead('ประวัติ', { offices: 'all' })
  const d = useData()
  const auth = useAuth()
  const toast = useToast()
  const [filter, setFilter] = useState('all')
  const [logs, setLogs] = useState<Log[] | null>(null)
  const [more, setMore] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [refKinds, setRefKinds] = useState<Map<number, LogKind>>(new Map())
  const [open, setOpen] = useState<Log | null>(null)
  const office = d.office

  /** อ่านประวัติตามตัวกรอง 1 หน้า (ใหม่ → เก่า) */
  const fetchPage = useCallback(
    async (before?: string, size = PAGE) => {
      let q = supabase!.from('logs').select('*, log_lines(item_id, side, qty, before)').order('created_at', { ascending: false }).limit(size)
      if (office !== 'all') q = q.or(`office_id.eq.${office},to_office_id.eq.${office}`)
      if (filter !== 'all') q = q.eq('kind', filter)
      if (before) q = q.lt('created_at', before)
      const { data, error } = await q
      if (error) throw error
      return (data ?? []) as Log[]
    },
    [office, filter],
  )

  // เลขคำขอล่าสุด: ผลของคำขอเก่า (เช่น ตัวกรองก่อนหน้า) ไม่เอามาแสดงทับ
  const req = useRef(0)
  const loading = useRef(false)
  const load = useCallback(
    /** keep = จำนวนแถวที่แสดงอยู่ (อัปเดตเบื้องหลัง: ไม่หุบรายการ ไม่แสดง error) */
    async (before?: string, keep = 0) => {
      if (!supabase) return
      const id = ++req.current
      const size = Math.min(Math.max(PAGE, keep), 1000)
      loading.current = true
      try {
        const rows = await fetchPage(before, size)
        if (id !== req.current) return
        // ชนิดของรายการที่ถูกยกเลิก (ไว้แสดงหัวข้อ "ยกเลิก: …") — โหลดก่อนแสดง
        const ids = rows.filter((r) => r.ref_log_id).map((r) => r.ref_log_id!)
        if (ids.length) {
          const { data: refs } = await supabase.from('logs').select('id, kind').in('id', ids)
          setRefKinds((m) => {
            const n = new Map(m)
            for (const r of (refs ?? []) as { id: number; kind: LogKind }[]) n.set(r.id, r.kind)
            return n
          })
        }
        if (id !== req.current) return
        setErr(null)
        // แสดงอยู่เกิน 1,000 แถว: อัปเดตแถวใหม่สุด 1,000 แถว แล้วต่อด้วยแถวเก่าที่โหลดไว้แล้ว
        const partial = keep > size && rows.length === size
        if (!partial) setMore(rows.length === size)
        setLogs((old) => {
          if (before && old) return [...old, ...rows]
          if (partial && old) return [...rows, ...old.filter((o) => o.created_at < rows[rows.length - 1].created_at)]
          return rows
        })
      } catch (e) {
        if (id === req.current && !keep) setErr(errMsg(e, 'โหลดประวัติไม่สำเร็จ'))
      } finally {
        if (id === req.current) loading.current = false
      }
    },
    [fetchPage],
  )

  useEffect(() => {
    setLogs(null)
    void load()
  }, [load])

  // ข้อมูลกลางเพิ่งอัปเดต (อัตโนมัติ/ปุ่มรีเฟรช) → อัปเดตประวัติตาม
  const seen = useRef(d.loadedAt)
  useEffect(() => {
    if (seen.current === d.loadedAt) return
    seen.current = d.loadedAt
    if (!loading.current) void load(undefined, logs?.length)
  }, [d.loadedAt, load, logs?.length])

  const [dl, setDl] = useState(false)
  const download = async () => {
    if (!logs?.length || dl) return
    // ดาวน์โหลดครบตามตัวกรอง (ไม่ใช่แค่ที่โหลดบนจอ) สูงสุด 20,000 รายการ
    setDl(true)
    let all: Log[] = []
    try {
      for (let i = 0; i < 100; i++) {
        const page = await fetchPage(all.length ? all[all.length - 1].created_at : undefined)
        all = all.concat(page)
        if (page.length < PAGE) break
      }
    } catch (e) {
      setDl(false)
      toast(errMsg(e, 'ดาวน์โหลดไม่สำเร็จ ลองใหม่อีกครั้ง'))
      return
    }
    setDl(false)
    const head = ['วันที่', 'เวลา', 'ชนิด', 'สำนักงาน', 'ไปที่ / โรงเรียน', 'ชนิดหุ่น', 'ของ', 'จำนวน (ใหม่)', 'เดิม', 'ฝั่ง', 'โดย', 'หมายเหตุ', 'ยกเลิกแล้ว']
    const rows: (string | number | null)[][] = [head]
    for (const e of all) {
      const lines = e.log_lines.length ? e.log_lines : [null]
      for (const l of lines) {
        rows.push([
          new Date(e.created_at).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' }),
          hhmm(e.created_at),
          e.kind === 'cancel' && e.ref_log_id && refKinds.get(e.ref_log_id) ? `ยกเลิก: ${KIND[refKinds.get(e.ref_log_id)!].label}` : KIND[e.kind].label,
          d.officeName(e.office_id),
          e.to_office_id ? d.officeName(e.to_office_id) : e.school_id ? d.schoolById.get(e.school_id)?.name ?? '' : '',
          e.group_key ? d.groupByKey.get(e.group_key)?.name ?? '' : '',
          l ? d.itemById.get(l.item_id)?.name ?? '' : '',
          l ? l.qty : '',
          l?.before ?? '',
          l ? (l.side === 'school' ? 'ของโรงเรียน' : 'สำนักงาน') : '',
          d.personName(e.created_by),
          e.note ?? '',
          e.cancelled_at ? `ยกเลิก (${e.cancel_reason ?? ''})` : '',
        ])
      }
    }
    const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `ประวัติสต็อกหุ่นยนต์-${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' })}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const sign = (e: Log): '−' | '+' | '' => {
    if (e.kind === 'move') return office === e.office_id ? '−' : office === e.to_office_id ? '+' : ''
    if (e.kind === 'out' || e.kind === 'give') return '−'
    if (e.kind === 'back') return '+'
    return ''
  }
  const right = (e: Log) => {
    if (e.cancelled_at) return <span className="tag">ยกเลิกแล้ว</span>
    if (e.kind === 'cancel') return null
    if (e.kind === 'count' || e.kind === 'school' || e.kind === 'tripedit') {
      const net = e.first || e.kind === 'tripedit' ? 0 : robotLines(e, d).reduce((a, l) => a + l.qty - (l.before ?? 0), 0)
      return net ? (
        <div className="hq" style={{ color: net < 0 ? '#D33A2C' : '#2E9E5B' }}>
          {net > 0 ? '+' : '−'}
          {Math.abs(net)}
          <small>ตัว</small>
        </div>
      ) : (
        <div className="hq" style={{ fontSize: 13, color: 'var(--muted)' }}>
          {e.first ? 'บันทึก' : 'แก้'} {e.log_lines.length} บรรทัด
        </div>
      )
    }
    const n = robotLines(e, d).reduce((a, l) => a + l.qty, 0)
    if (!n) return null
    const sg = sign(e)
    return (
      <div className="hq" style={{ color: sg === '−' ? '#D33A2C' : sg === '+' ? '#2E9E5B' : 'var(--ink)' }}>
        {sg}
        {n}
        <small>ตัว</small>
      </div>
    )
  }

  let day = ''
  return (
    <>
      <div className="hbar">
        <div className="fchips">
          {FILTERS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={k === filter} className={k === filter ? 'on' : ''} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="count-line" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        {logs ? `${fmt(logs.length)}${more ? '+' : ''} รายการ` : ''}
        <button className="link" type="button" onClick={() => void download()} disabled={!logs?.length || dl}>
          {dl ? 'กำลังเตรียมไฟล์…' : '⤓ ดาวน์โหลด Excel'}
        </button>
      </div>
      {err && (
        <div className="errline" role="alert">
          {err}{' '}
          <button className="link" type="button" onClick={() => void load()}>
            ลองใหม่
          </button>
        </div>
      )}
      {!logs ? (
        !err && <Loading />
      ) : !logs.length ? (
        <div className="empty">ยังไม่มีรายการ</div>
      ) : (
        logs.map((e) => {
          const t = KIND[e.kind]
          const dl = dayLabel(e.created_at)
          const header = dl !== day ? <div className="office-h">{dl}</div> : null
          day = dl
          const schoolN = robotLines(e, d, 'school').reduce((a, l) => a + l.qty, 0)
          return (
            <div key={e.id}>
              {header}
              <button className={`hrow${e.cancelled_at ? ' struck' : ''}`} type="button" onClick={() => setOpen(e)}>
                <span className="hico" style={{ background: t.bg, color: t.color }}>
                  <Svg name={t.icon} />
                </span>
                <div className="t">
                  <b>{titleOf(e, d, e.ref_log_id ? refKinds.get(e.ref_log_id) : undefined)}</b>
                  <span>
                    {e.group_key ? `${d.groupByKey.get(e.group_key)?.name} · ` : ''}
                    {schoolN ? `ของโรงเรียน ${schoolN} ตัว` : `${e.log_lines.length} รายการ`}
                    {e.kind === 'cancel' && e.note ? ` · ${e.note}` : ''}
                  </span>
                  <span className="by">
                    โดย {d.personName(e.created_by)} · {hhmm(e.created_at)} น.
                  </span>
                </div>
                {right(e)}
              </button>
            </div>
          )
        })
      )}
      {more && logs && (
        <button className="add" type="button" onClick={() => void load(logs[logs.length - 1].created_at)}>
          โหลดเพิ่ม
        </button>
      )}
      <LogSheet
        log={open}
        refKind={open?.ref_log_id ? refKinds.get(open.ref_log_id) : undefined}
        onClose={() => setOpen(null)}
        onDone={async () => {
          setOpen(null)
          await Promise.all([d.reload(), load()])
        }}
        cant={open ? cantCancel(open, d, auth) : null}
        sign={open ? sign(open) : ''}
      />
    </>
  )
}

function LogSheet({
  log: e, refKind, onClose, onDone, cant, sign,
}: {
  log: Log | null
  refKind?: LogKind
  onClose: () => void
  onDone: () => Promise<void>
  cant: string | null
  sign: string
}) {
  const d = useData()
  const toast = useToast()
  const online = useOnline()
  const [undo, setUndo] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    setUndo(false)
    setReason('')
    setErr(null)
    setBusy(false)
  }, [e?.id])
  const lines = useMemo(() => {
    if (!e) return { ours: [], school: [] }
    const sorted = [...e.log_lines].sort(
      (a, b) =>
        Number(d.itemById.get(b.item_id)?.is_robot) - Number(d.itemById.get(a.item_id)?.is_robot) ||
        (d.itemById.get(a.item_id)?.sort ?? 0) - (d.itemById.get(b.item_id)?.sort ?? 0),
    )
    return { ours: sorted.filter((l) => l.side === 'ours'), school: sorted.filter((l) => l.side === 'school') }
  }, [e, d.itemById])
  if (!e) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const t = KIND[e.kind]
  const adj = e.kind === 'count' || e.kind === 'school' || e.kind === 'tripedit' || (e.kind === 'cancel' && refKind === 'count')
  const missBack = e.kind === 'back' ? e.log_lines.filter((l) => l.side === 'ours').reduce((t, l) => t + Math.max(0, (l.before ?? l.qty) - l.qty), 0) : 0
  const where =
    e.kind === 'move'
      ? `${shortOffice(d.officeName(e.office_id))} → ${shortOffice(d.officeName(e.to_office_id))}`
      : `${d.officeName(e.office_id)}${e.school_id ? ` · ${d.schoolById.get(e.school_id)?.name ?? ''}` : ''}`
  const person = (role: string, id: string | null, when: string | null) => (
    <div className="line">
      <div className="avatar">{d.personName(id).slice(0, 1)}</div>
      <div className="nm">
        {d.personName(id)}
        <span>
          {role}
          {when ? ` · ${whenLabel(when)}` : ''}
        </span>
      </div>
    </div>
  )
  const name = (id: string) => d.itemById.get(id)?.name ?? '—'

  const doCancel = async () => {
    if (!reason.trim()) return setErr('กรุณาใส่เหตุผล')
    setBusy(true)
    setErr(null)
    try {
      await rpc('log_cancel', { p_log: e.id, p_reason: reason })
      toast('ยกเลิกรายการแล้ว')
      await onDone()
    } catch (x) {
      setErr((x as Error).message)
      setBusy(false)
    }
  }

  if (undo) {
    const effect =
      e.kind === 'move'
        ? `ของกลับเข้า${d.officeName(e.office_id)} และหักออกจาก${d.officeName(e.to_office_id)}`
        : 'ตัวเลขกลับเป็นค่าก่อนอัปเดต'
    return (
      <Sheet open onClose={onClose} label="ยกเลิกรายการ">
        <div className="sheet-h">ยกเลิกรายการนี้?</div>
        <p style={{ color: 'var(--muted)', fontSize: 15 }}>
          {titleOf(e, d)} · โดย {d.personName(e.created_by)}
        </p>
        <div className="effect">
          <b>สิ่งที่จะเกิดขึ้น</b>
          <span>• {effect}</span>
          {e.kind === 'move' && lines.ours.map((l) => <span key={l.item_id}>• {name(l.item_id)} +{l.qty}</span>)}
          {e.kind === 'count' &&
            lines.ours.map((l) => (
              <span key={l.item_id}>
                • {name(l.item_id)} {l.qty} → {l.before}
              </span>
            ))}
          <span>• รายการเดิมยังอยู่ในประวัติ (มีขีดฆ่า) และบันทึกว่าใครยกเลิก</span>
        </div>
        <label className="fld">
          <span>เหตุผลที่ยกเลิก (ต้องใส่)</span>
          <input type="text" maxLength={300} value={reason} placeholder="เช่น กรอกผิด พิมพ์ 200 แทน 20" onChange={(x) => setReason(x.target.value)} />
        </label>
        {err && <div className="errline" role="alert">{err}</div>}
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => setUndo(false)}>
            ไม่ยกเลิก
          </button>
          <button type="button" className="btn main danger" disabled={busy || !online} onClick={doCancel}>
            {busy ? 'กำลังบันทึก…' : 'ยืนยันยกเลิก'}
          </button>
        </div>
        <p className="nocancel">ยกเลิกได้: คนที่ทำรายการ ภายในวันเดียวกัน หรือแอดมิน</p>
      </Sheet>
    )
  }

  const qty = (l: { qty: number; before: number | null }) =>
    adj ? (
      <div className="q" style={{ fontSize: 20 }}>
        {e.first ? '' : <><s style={{ color: 'var(--muted)', fontWeight: 400 }}>{l.before ?? 0}</s> → </>}
        {l.qty}
      </div>
    ) : e.kind === 'back' && l.before !== null && l.before !== l.qty ? (
      <div className="q" style={{ fontSize: 20, color: '#D33A2C' }}>
        {l.qty}/{l.before}
      </div>
    ) : (
      <div className="q" style={{ fontSize: 22 }}>
        {sign}
        {l.qty}
      </div>
    )

  return (
    <Sheet open onClose={onClose} label="รายละเอียดรายการ">
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <span className="hico" style={{ background: t.bg, color: t.color, width: 48, height: 48 }}>
          <Svg name={t.icon} />
        </span>
        <div>
          <div className="sheet-h" style={{ margin: 0 }}>
            {e.kind === 'cancel' ? `ยกเลิก: ${refKind ? KIND[refKind].label : 'รายการ'}` : missBack ? `หุ่นกลับ (ขาด ${missBack})` : t.label}
            {e.group_key ? ` · ${d.groupByKey.get(e.group_key)?.name}` : ''}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: 14 }}>{where}</div>
        </div>
      </div>
      {e.cancelled_at && (
        <div className="cancelled">
          รายการนี้ถูกยกเลิกแล้ว · เหตุผล: {e.cancel_reason}
          <br />
          <small>ยอดของถูกปรับกลับให้แล้ว</small>
        </div>
      )}
      <div className="group">ใครทำ</div>
      {person(
        { count: 'ผู้อัปเดตสต็อก', move: 'ผู้โอน', give: 'ผู้ให้ของ', school: 'ผู้บันทึก', out: 'ผู้พาไปทดสอบ', tripedit: 'ผู้แก้รอบ', back: 'ผู้รับหุ่นกลับ', cancel: 'ผู้ยกเลิก' }[e.kind],
        e.created_by,
        e.created_at,
      )}
      {e.cancelled_at && person('ผู้ยกเลิก', e.cancelled_by, e.cancelled_at)}
      {lines.ours.length > 0 && (
        <>
          <div className="group">
            {adj ? (e.first ? 'ที่บันทึก' : 'เดิม → ใหม่') : e.kind === 'back' ? 'จากสำนักงาน · กลับมา' : lines.school.length ? 'จากสำนักงาน' : 'รายการ'}
          </div>
          {lines.ours.map((l) => (
            <div className="line" key={l.item_id}>
              <div className="nm">{name(l.item_id)}</div>
              {qty(l)}
            </div>
          ))}
        </>
      )}
      {lines.school.length > 0 && (
        <>
          <div className="group">ของโรงเรียนที่ใช้ร่วม · ไม่นับในสต็อก</div>
          {lines.school.map((l) => (
            <div className="line" key={l.item_id}>
              <div className="nm">{name(l.item_id)}</div>
              <div className="q" style={{ fontSize: 22, color: '#8A5CF6' }}>
                {l.qty}
              </div>
            </div>
          ))}
        </>
      )}
      {e.note && (
        <>
          <div className="group">{e.kind === 'cancel' ? 'เหตุผล' : 'หมายเหตุ'}</div>
          <p style={{ padding: '8px 0' }}>{e.note}</p>
        </>
      )}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={onClose}>
          ปิด
        </button>
      </div>
      {e.kind !== 'cancel' &&
        (cant === null ? (
          <button type="button" className="del" onClick={() => setUndo(true)}>
            ยกเลิกรายการนี้
          </button>
        ) : (
          <p className="nocancel">ยกเลิกไม่ได้: {cant}</p>
        ))}
    </Sheet>
  )
}
