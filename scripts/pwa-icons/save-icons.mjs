// ทำไอคอน PWA ใหม่ (รันจากโฟลเดอร์โปรเจกต์):
//   chrome --headless=new --user-data-dir=<โฟลเดอร์ชั่วคราว> --virtual-time-budget=3000 --dump-dom file:///<โปรเจกต์>/scripts/pwa-icons/render.html | node scripts/pwa-icons/save-icons.mjs
// render.html วาด favicon (หุ่นยนต์บนพื้นส้ม) ลง canvas แล้วพิมพ์ PNG เป็น base64 — ไฟล์นี้แปลงเป็นไฟล์ใน public/icons/
import fs from 'node:fs'
const html = fs.readFileSync(0, 'utf8')
const m = html.match(/<pre id="out">(\{.*?\})<\/pre>/s)
if (!m) { console.error('no output'); process.exit(1) }
const out = JSON.parse(m[1].replace(/&quot;/g, '"'))
for (const [name, b64] of Object.entries(out)) { fs.writeFileSync(`public/icons/${name}.png`, Buffer.from(b64, 'base64')); console.log(name) }
