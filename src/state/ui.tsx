// ส่วนกลางของหน้าจอ: หัวหน้า (ชื่อ/ปุ่มกลับ/เลือกสำนักงาน), ข้อความแจ้งสั้น (toast), สถานะอินเทอร์เน็ต
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

export type OfficeMode = 'all' | 'edit' | 'none'
export interface PageHead {
  title: string
  /** แสดงปุ่มกลับ (หน้าย่อย) */
  back?: boolean
  /** ช่องเลือกสำนักงาน: all = มีทุกสำนักงาน · edit = เฉพาะที่บันทึกได้ · none = ไม่แสดง */
  offices?: OfficeMode
}

interface UiValue {
  head: PageHead
  setHead: (h: PageHead) => void
  toast: (msg: string) => void
  online: boolean
  /** มีตัวเลขที่กรอกแล้วยังไม่บันทึก */
  setDirty: (d: boolean) => void
  /** ถามก่อนทิ้งตัวเลขที่ยังไม่บันทึก → true = ไปต่อได้ */
  confirmLeave: () => boolean
}

const UiContext = createContext<UiValue | null>(null)

export function useUi(): UiValue {
  const v = useContext(UiContext)
  if (!v) throw new Error('useUi ต้องใช้ภายใน <UiProvider>')
  return v
}

/** ตั้งหัวหน้าของหน้านี้ */
export function usePageHead(title: string, opts: Omit<PageHead, 'title'> = {}) {
  const { setHead } = useUi()
  const { back, offices } = opts
  useLayoutEffect(() => {
    setHead({ title, back, offices })
    document.title = title === 'สต็อกหุ่นยนต์' ? title : `${title} — สต็อกหุ่นยนต์`
  }, [setHead, title, back, offices])
}

export const useToast = () => useUi().toast

/** บอกว่าหน้านี้มีตัวเลขที่ยังไม่บันทึก (ออกจากหน้า/เปลี่ยนสำนักงานจะถามก่อน) */
export function useDirty(dirty: boolean) {
  const { setDirty } = useUi()
  useEffect(() => {
    setDirty(dirty)
  }, [dirty, setDirty])
  useEffect(() => () => setDirty(false), [setDirty])
}
export const useOnline = () => useUi().online

export function UiProvider({ children }: { children: ReactNode }) {
  const [head, setHeadState] = useState<PageHead>({ title: 'สต็อกหุ่นยนต์' })
  const [msg, setMsg] = useState<{ text: string; n: number } | null>(null)
  const [show, setShow] = useState(false)
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const timer = useRef<number | undefined>(undefined)
  const dirtyRef = useRef(false)
  const setDirty = useCallback((d: boolean) => {
    dirtyRef.current = d
  }, [])
  const confirmLeave = useCallback(() => {
    if (!dirtyRef.current) return true
    if (!window.confirm('ตัวเลขที่กรอกไว้ยังไม่ได้บันทึก ออกจากหน้านี้เลยไหม?')) return false
    dirtyRef.current = false
    return true
  }, [])
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [])

  const setHead = useCallback((h: PageHead) => {
    setHeadState((old) => (old.title === h.title && old.back === h.back && old.offices === h.offices ? old : h))
  }, [])

  const toast = useCallback((text: string) => {
    setMsg((m) => ({ text, n: (m?.n ?? 0) + 1 }))
    setShow(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setShow(false)
      window.setTimeout(() => setMsg(null), 400) // ล้างข้อความ ไม่ให้ค้างในโปรแกรมอ่านหน้าจอ
    }, 2200)
  }, [])

  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  useEffect(() => {
    document.body.classList.toggle('offline', !online)
  }, [online])

  const value = useMemo(() => ({ head, setHead, toast, online, setDirty, confirmLeave }), [head, setHead, toast, online, setDirty, confirmLeave])
  return (
    <UiContext.Provider value={value}>
      {children}
      <div className={`toast${show ? ' show' : ''}`} role="status" aria-live="polite">
        {msg?.text}
      </div>
    </UiContext.Provider>
  )
}
