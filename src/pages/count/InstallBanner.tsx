import { useEffect, useState } from 'react'
import { Icon } from '../../components/Icon'
import { canPromptInstall, isIos, isStandalone, onInstallChange, promptInstall } from '../../lib/pwa'

const DISMISS_KEY = 'stockhub.installDismissed'
const MOBILE = '(max-width: 860px)'

function readDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

/** แถบชวนติดตั้งแอป — เฉพาะจอมือถือ, ยังไม่ได้ติดตั้ง, ยังไม่เคยกดปิด */
export function InstallBanner() {
  const [can, setCan] = useState(canPromptInstall)
  const [mobile, setMobile] = useState(() => window.matchMedia(MOBILE).matches)
  const [dismissed, setDismissed] = useState(readDismissed)

  useEffect(() => onInstallChange(() => setCan(canPromptInstall())), [])
  useEffect(() => {
    const mq = window.matchMedia(MOBILE)
    const on = () => setMobile(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  // iPhone/iPad ไม่มีหน้าต่างติดตั้ง — แสดงวิธีเพิ่มเองแทน
  const iosHint = !can && isIos()
  if (!mobile || dismissed || isStandalone() || (!can && !iosHint)) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* เก็บไม่ได้ก็ไม่เป็นไร */
    }
  }

  return (
    <div className="install" role="region" aria-label="ติดตั้งแอปบนมือถือ">
      <img src="/icons/icon-192.png" alt="" width={40} height={40} />
      <div style={{ flex: 1 }}>
        <strong>ติดตั้งแอปบนมือถือ</strong>
        <div className="xs muted">
          {iosHint ? 'กดปุ่มแชร์ → "เพิ่มไปยังหน้าจอโฮม"' : 'เปิดหน้าตรวจนับได้จากหน้าจอโทรศัพท์ทันที'}
        </div>
      </div>
      {!iosHint && (
        <button
          className="btn btn-primary btn-sm"
          type="button"
          onClick={async () => {
            if (await promptInstall()) dismiss()
          }}
        >
          ติดตั้ง
        </button>
      )}
      <button className="btn btn-ghost icon-btn" type="button" aria-label="ปิดแถบติดตั้งแอป" onClick={dismiss}>
        <Icon name="x" />
      </button>
    </div>
  )
}
