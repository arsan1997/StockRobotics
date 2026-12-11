/* StockRobotics — service worker (เขียนเอง เล็กที่สุดเท่าที่จำเป็น)
   - เก็บหน้าแอป (index.html) ไว้ เปิดแอปได้แม้เน็ตหลุด
   - หน้า (navigation): ลองเน็ตก่อน ไม่ได้ค่อยใช้ index.html ที่เก็บไว้
   - ไฟล์ของเว็บ (/assets, ไอคอน, รูปหุ่น) และฟอนต์ Google: ใช้ของที่เก็บไว้ก่อน แล้วอัปเดตเบื้องหลัง
   - ไม่เก็บ Supabase (โดเมนอื่น) และไม่เก็บคำขอที่ไม่ใช่ GET เด็ดขาด */
const VERSION = 'v1'
const SHELL = `stockhub-shell-${VERSION}`
const STATIC = `stockhub-static-${VERSION}`
const FONT_ORIGINS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.add(new Request('/index.html', { cache: 'reload' }))))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('stockhub-') && k !== SHELL && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const isStatic = (url) =>
  (url.origin === self.location.origin &&
    (url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/icons/') ||
      url.pathname.startsWith('/robots/') ||
      /^\/(favicon\.svg|school-robotics-logo\.webp|manifest\.webmanifest)$/.test(url.pathname))) ||
  FONT_ORIGINS.includes(url.origin)

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // หน้าเว็บ: เน็ตก่อน → ถ้าไม่ได้ใช้ index.html ที่เก็บไว้ (แอปหน้าเดียว ทุก path ใช้ไฟล์เดียวกัน)
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(SHELL).then((c) => c.put('/index.html', copy))
          }
          return res
        })
        .catch(() => caches.match('/index.html', { cacheName: SHELL }).then((r) => r || Response.error())),
    )
    return
  }

  if (!isStatic(url)) return // อย่างอื่น (รวม Supabase) ปล่อยผ่าน ไม่เก็บ

  event.respondWith(
    caches.open(STATIC).then(async (cache) => {
      const cached = await cache.match(req)
      const network = fetch(req)
        .then((res) => {
          // เก็บเฉพาะคำตอบที่สำเร็จ (ฟอนต์ข้ามโดเมนเป็น opaque/cors ก็เก็บได้)
          if (res.ok || res.type === 'opaque') cache.put(req, res.clone())
          return res
        })
        .catch(() => cached || Response.error())
      if (cached) {
        event.waitUntil(network.catch(() => {}))
        return cached
      }
      return network
    }),
  )
})
