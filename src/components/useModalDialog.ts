import { useEffect, useRef, type MouseEvent } from 'react'

/**
 * เปิด <dialog> แบบ modal ทันทีที่ component ถูกวาง (ใช้กับ dialog ที่วางเฉพาะตอนเปิด)
 * - ปิดแล้วโฟกัสกลับไปที่ปุ่มที่กดเปิด ถ้าปุ่มนั้นหายไปแล้ว ใช้ fallback (หรือเนื้อหาหลัก)
 * - onBackdropClick: คลิกพื้นหลังเพื่อปิด สำหรับเบราว์เซอร์ที่ยังไม่รองรับ closedby="any"
 */
export function useModalDialog(onClosed: () => void, fallbackFocus?: () => HTMLElement | null) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef<Element | null>(null)
  const onClosedRef = useRef(onClosed)
  const fallbackRef = useRef(fallbackFocus)
  useEffect(() => {
    onClosedRef.current = onClosed
    fallbackRef.current = fallbackFocus
  })

  useEffect(() => {
    const d = ref.current
    if (!d) return
    // StrictMode เรียก effect ซ้ำ — จำปุ่มที่เปิดเฉพาะครั้งแรก
    if (!opener.current) opener.current = document.activeElement
    if (!d.open) {
      d.showModal()
      // ใช้ data-autofocus แทน autoFocus ของ React (React โฟกัสก่อน dialog เปิด จึงไม่ได้ผล)
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    const handleClose = () => {
      const back = opener.current
      onClosedRef.current()
      // รอให้หน้าวาดใหม่ก่อน แล้วค่อยย้ายโฟกัส
      requestAnimationFrame(() => {
        if (back instanceof HTMLElement && back.isConnected) back.focus()
        else (fallbackRef.current?.() ?? document.getElementById('main-content'))?.focus()
      })
    }
    d.addEventListener('close', handleClose)
    return () => d.removeEventListener('close', handleClose)
  }, [])

  const close = () => ref.current?.close()
  const onBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) {
      const r = e.currentTarget.getBoundingClientRect()
      const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      if (outside) e.currentTarget.close()
    }
  }
  return { ref, close, onBackdropClick }
}
