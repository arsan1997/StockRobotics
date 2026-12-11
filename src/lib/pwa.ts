/* ติดตั้งแอปบนมือถือ (PWA): เก็บ event beforeinstallprompt ไว้ตั้งแต่เปิดเว็บ (มันมาก่อนหน้าไหนจะพร้อม) */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function capturePwaInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

export const canPromptInstall = () => deferred !== null

export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** เปิดหน้าต่างติดตั้งของมือถือ — คืน true ถ้าผู้ใช้กดติดตั้ง */
export async function promptInstall(): Promise<boolean> {
  const e = deferred
  if (!e) return false
  deferred = null
  notify()
  await e.prompt()
  const choice = await e.userChoice
  return choice.outcome === 'accepted'
}

/** เปิดเป็นแอปที่ติดตั้งแล้วอยู่หรือไม่ */
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
