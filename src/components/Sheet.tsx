// แผ่นที่เลื่อนขึ้นจากด้านล่าง (จอคอม = กล่องกลางจอ) — ใช้ <dialog> ของเบราว์เซอร์
import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  open: boolean
  onClose: () => void
  children: ReactNode
  /** ชื่อของแผ่น (อ่านโดยโปรแกรมอ่านหน้าจอ) */
  label?: string
}

export function Sheet({ open, onClose, children, label }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      d.scrollTop = 0
      d.querySelector<HTMLElement>('#sheetForm')?.focus({ preventScroll: true })
    }
    if (!open && d.open) d.close()
  }, [open])
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onCancel = (e: Event) => {
      e.preventDefault()
      onClose()
    }
    d.addEventListener('cancel', onCancel)
    return () => d.removeEventListener('cancel', onCancel)
  }, [onClose])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClick={(e) => {
        if (e.target === ref.current) onClose() // แตะพื้นหลังเพื่อปิด
      }}
    >
      {open && (
        <div id="sheetForm" tabIndex={-1}>
          <div className="grab" />
          {children}
        </div>
      )}
    </dialog>
  )
}
