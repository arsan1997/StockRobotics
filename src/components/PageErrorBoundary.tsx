import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Icon } from './Icon'

/** ไฟล์ของหน้าโหลดไม่ได้ (มักเกิดหลังอัปเดตเว็บ แล้วแท็บเก่าขอไฟล์ที่ไม่มีแล้ว) */
export function isChunkLoadError(e: unknown): boolean {
  const err = e as { name?: string; message?: string } | null
  const msg = String(err?.message ?? '')
  return (
    err?.name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk .* failed/i.test(msg)
  )
}

interface Props {
  /** เปลี่ยนค่านี้ (เช่น path ของหน้า) = ล้างข้อผิดพลาด แล้วลองแสดงหน้าใหม่ */
  resetKey: string
  children: ReactNode
}
interface State {
  error: unknown
  key: string
}

/** ครอบเนื้อหาของแต่ละหน้า: หน้าไหนพัง เมนูยังใช้ได้ */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error ?? new Error('unknown') }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    // เปลี่ยนหน้า → ล้างข้อผิดพลาดเดิม
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('หน้านี้มีปัญหา', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    const chunk = isChunkLoadError(this.state.error)
    return (
      <div className="card" role="alert">
        <div className="empty">
          <Icon name={chunk ? 'refresh' : 'alert'} />
          <h1>{chunk ? 'มีเวอร์ชันใหม่ — โหลดหน้าใหม่' : 'หน้านี้มีปัญหา'}</h1>
          <p>
            {chunk
              ? 'เว็บเพิ่งอัปเดต หน้านี้ต้องโหลดใหม่เพื่อใช้เวอร์ชันล่าสุด'
              : 'เกิดข้อผิดพลาดระหว่างแสดงหน้านี้ ลองโหลดใหม่ หรือเลือกเมนูอื่นได้ตามปกติ'}
          </p>
          <button className="btn btn-primary" type="button" onClick={() => window.location.reload()}>
            <Icon name="refresh" />
            {chunk ? 'โหลดหน้าใหม่' : 'โหลดใหม่'}
          </button>
        </div>
      </div>
    )
  }
}
