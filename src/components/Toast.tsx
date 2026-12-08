import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

interface ToastMsg {
  id: number
  text: string
}

/** ข้อความแจ้งสั้นๆ มุมล่าง (หายเองใน ~3 วินาที) — คืน [ฟังก์ชันแสดง, element ที่ต้องวางในหน้า] */
export function useToast(): [(text: string) => void, ReactNode] {
  const [list, setList] = useState<ToastMsg[]>([])
  const seq = useRef(0)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), [])

  const show = useCallback((text: string) => {
    const id = ++seq.current
    setList((l) => [...l, { id, text }])
    timers.current.push(window.setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3200))
  }, [])

  const node = (
    <div className="toast-area" role="status" aria-live="polite">
      {list.map((t) => (
        <div className="toast" key={t.id}>
          <Icon name="check" />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  )
  return [show, node]
}
