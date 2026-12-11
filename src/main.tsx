import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App.tsx'
import { capturePwaInstall } from './lib/pwa'

capturePwaInstall()

// service worker (PWA) ใช้เฉพาะเว็บที่ build แล้ว — ตอนพัฒนาไม่ใช้ จะได้ไม่ติดไฟล์เก่า
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
