import type { FormEvent, ReactNode } from 'react'
import { useModalDialog } from './useModalDialog'

// closedby ยังไม่มีใน type ของ React
const closedBy = (v: 'any' | 'closerequest') => ({ closedby: v }) as Record<string, string>

type FocusFallback = () => HTMLElement | null

/** หน้าต่างยืนยันทั่วไป (ปุ่มยกเลิกได้โฟกัสก่อน) — ปุ่มยืนยันสีแดง ยกเว้นตั้ง okClass */
export interface ConfirmSpec {
  title: string
  body: ReactNode
  ok: string
  cancel?: string
  onConfirm: () => void
  fallbackFocus?: FocusFallback
  /** คลาสของปุ่มยืนยัน (ค่าเริ่มต้น btn-danger) */
  okClass?: string
}

export function ConfirmDialog({ spec, onClosed }: { spec: ConfirmSpec; onClosed: () => void }) {
  const { ref, close, onBackdropClick } = useModalDialog(onClosed, spec.fallbackFocus)
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    close()
    spec.onConfirm()
  }
  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="cf-title"
      aria-describedby="cf-body"
      onClick={onBackdropClick}
      {...closedBy('any')}
    >
      <div className="dlg-head">
        <h1 id="cf-title">{spec.title}</h1>
      </div>
      <form onSubmit={onSubmit}>
        <div className="dlg-body" id="cf-body">
          {spec.body}
        </div>
        <div className="dlg-foot">
          <button className="btn" type="button" onClick={close} data-autofocus>
            {spec.cancel ?? 'ยกเลิก'}
          </button>
          <button className={`btn ${spec.okClass ?? 'btn-danger'}`} type="submit">
            {spec.ok}
          </button>
        </div>
      </form>
    </dialog>
  )
}
