/* =========================================================
   Stock Hub — สคริปต์ของแบบหน้าจอ (เฉพาะให้เห็นภาพ ไม่ใช่โค้ดจริง)
   - วาดเมนูด้านข้าง / แถบบน / แถบล่างมือถือ ให้เหมือนกันทุกหน้า
   - แถบ "ดูสถานะ" สำหรับสลับ ปกติ / ว่าง / กำลังโหลด / ผิดพลาด และสลับสิทธิ์
   - ตัวช่วย: แท็บ, dialog, ปุ่มแบ่งส่วน, ตัวเพิ่ม-ลดจำนวน, toast
   ========================================================= */

const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  truck: '<path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
  swap: '<path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="1"/><path d="M9 4V3h6v1"/><path d="m9 12 2 2 4-4"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
  school: '<path d="M3 9 12 4l9 5-9 5z"/><path d="M7 11v5c0 1.5 2.5 3 5 3s5-1.5 5-3v-5"/>',
  box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5"/><path d="M12 12v9"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14c2.8 0 5 2.2 5 5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  logout: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 20v-4h-4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.6 9.6 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-3 3.5"/><path d="M6.6 7.6C4.3 9.2 3 12 3 12s4 6 9 6c1.4 0 2.7-.4 3.8-1"/><path d="M9.9 10a3 3 0 0 0 4.2 4.2"/>',
  eye: '<path d="M2.5 12S6.5 6 12 6s9.5 6 9.5 6-4 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.8"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9"/><path d="m17 6 3 3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="1"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5z"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M3 9h18v3H3zM12 9v11"/><path d="M12 9c-2-4-6-3-5 0M12 9c2-4 6-3 5 0"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/>',
  upload: '<path d="M12 20V9"/><path d="m7 14 5-5 5 5"/><path d="M4 4h16"/>',
  arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  building: '<path d="M4 21V5l8-2v18"/><path d="M12 8h8v13"/><path d="M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V4H4v12h4"/>',
  filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>',
};
function icon(name, cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

const NAV_MAIN = [
  { id: 'overview', href: 'overview.html', label: 'ภาพรวม', icon: 'home' },
  { id: 'testing', href: 'testing.html', label: 'ไปทดสอบ', icon: 'truck', count: 2 },
  { id: 'move', href: 'move.html', label: 'ย้ายของ', icon: 'swap' },
  { id: 'count', href: 'count.html', label: 'ตรวจนับ', icon: 'clipboard' },
  { id: 'history', href: 'history.html', label: 'ประวัติ', icon: 'history' },
  { id: 'directory', href: 'directory.html', label: 'โรงเรียน / สำนักงาน', icon: 'school' },
];
const NAV_ADMIN = [
  { id: 'items', href: 'items.html', label: 'จัดการอุปกรณ์', icon: 'box' },
  { id: 'users', href: 'users.html', label: 'จัดการผู้ใช้', icon: 'users' },
];
const ROLES = {
  admin: { label: 'แอดมิน', user: 'ต้นกล้า', initial: 'ต', scope: 'ทุกสำนักงาน' },
  staff: { label: 'เจ้าหน้าที่', user: 'น้ำฝน', initial: 'น', scope: 'เชียงใหม่, ขอนแก่น' },
  viewer: { label: 'ดูอย่างเดียว', user: 'ผู้บริหาร ก.', initial: 'ผ', scope: 'ทุกสำนักงาน' },
};

function navLinks(items, page) {
  return items.map(i => `<a class="nav-link" href="${i.href}"${i.id === page ? ' aria-current="page"' : ''}>${icon(i.icon)}<span>${i.label}</span>${i.count ? `<span class="count" aria-label="${i.count} รายการรอดำเนินการ">${i.count}</span>` : ''}</a>`).join('');
}

function renderShell() {
  const body = document.body;
  const page = body.dataset.page;
  if (!page) return;
  const role = body.dataset.role || 'admin';
  const r = ROLES[role];
  const all = [...NAV_MAIN, ...NAV_ADMIN];
  const current = all.find(i => i.id === page);

  const side = document.getElementById('sidebar');
  if (side) side.innerHTML = `
    <div class="sidebar-logo">
      <img src="assets/school-robotics-logo.webp" alt="School Robotics">
      <div class="app-name">คลังอุปกรณ์กลาง · Stock Hub</div>
    </div>
    <nav aria-label="เมนูหลัก">
      <div class="nav-group">${navLinks(NAV_MAIN, page)}</div>
      <div class="nav-group admin-only">
        <div class="nav-group-title">สำหรับแอดมิน</div>
        ${navLinks(NAV_ADMIN, page)}
      </div>
    </nav>
    <div class="sidebar-foot">
      <div class="who"><span class="avatar">${r.initial}</span><div><strong>${r.user}</strong><br><span style="color:#C9D2EC">${r.label} · ${r.scope}</span></div></div>
      <div style="margin-top:8px"><a href="login.html">ออกจากระบบ</a></div>
    </div>`;

  const top = document.getElementById('topbar');
  if (top) top.innerHTML = `
    <img class="mobile-logo" src="assets/school-robotics-logo.webp" alt="">
    <div class="topbar-title">${current ? current.label : ''}</div>
    <div class="topbar-right">
      <div class="user-chip">
        <span class="name-text" style="text-align:right">${r.user}<span class="role">${r.label} · ${r.scope}</span></span>
        <span class="avatar" title="${r.user} (${r.label})">${r.initial}</span>
      </div>
    </div>`;

  const bottom = document.getElementById('bottomnav');
  if (bottom) {
    const main4 = NAV_MAIN.slice(0, 4);
    const inMore = !main4.some(i => i.id === page);
    bottom.setAttribute('aria-label', 'เมนูหลัก (มือถือ)');
    bottom.innerHTML = main4.map(i => `<a href="${i.href}"${i.id === page ? ' aria-current="page"' : ''}>${icon(i.icon)}<span>${i.label}</span></a>`).join('') +
      `<button type="button" id="more-btn" aria-haspopup="dialog" aria-controls="more-sheet"${inMore ? ' aria-current="page"' : ''}>${icon('menu')}<span>เมนูอื่น</span></button>`;
    const sheet = document.createElement('dialog');
    sheet.className = 'sheet';
    sheet.id = 'more-sheet';
    sheet.setAttribute('aria-label', 'เมนูทั้งหมด');
    sheet.setAttribute('closedby', 'any');
    sheet.innerHTML = `
      <div class="sheet-grip"></div>
      <div style="display:flex;align-items:center;gap:10px;padding:8px 16px 12px;border-bottom:1px solid var(--line)">
        <span class="avatar">${r.initial}</span><div><strong>${r.user}</strong><div class="xs muted">${r.label} · ${r.scope}</div></div>
        <form method="dialog" style="margin-left:auto"><button class="btn btn-ghost icon-btn" aria-label="ปิดเมนู" autofocus>${icon('x')}</button></form>
      </div>
      <nav aria-label="เมนูทั้งหมด" style="padding-bottom:12px">
        <div class="nav-group-title">เมนูหลัก</div>${navLinks(NAV_MAIN, page)}
        <div class="admin-only"><div class="nav-group-title">สำหรับแอดมิน</div>${navLinks(NAV_ADMIN, page)}</div>
        <div style="border-top:1px solid var(--line);margin-top:8px;padding-top:8px"><a class="nav-link" href="login.html">${icon('logout')}<span>ออกจากระบบ</span></a></div>
      </nav>`;
    document.body.appendChild(sheet);
    document.getElementById('more-btn').addEventListener('click', () => sheet.showModal());
  }
}

/* ---------- แถบดูสถานะ (เฉพาะแบบ) ---------- */
function renderDemoBar() {
  const bar = document.getElementById('demo-bar');
  if (!bar) return;
  const states = (bar.dataset.states || 'normal,empty,loading,error').split(',');
  const names = { normal: 'ปกติ', offline: 'ไม่มีเน็ต', empty: 'ยังไม่มีข้อมูล', loading: 'กำลังโหลด', error: 'ผิดพลาด' };
  bar.className = 'demo-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'เครื่องมือดูแบบ');
  bar.innerHTML = `<strong>ดูแบบ (ไม่ใช่ส่วนของเว็บจริง):</strong>
    <span>สถานะ</span><span class="seg" data-demo="state">${states.map(s => `<button type="button" data-v="${s}" aria-pressed="${s === document.body.dataset.state}">${names[s]}</button>`).join('')}</span>
    <span>ดูในฐานะ</span><span class="seg" data-demo="role">${Object.entries(ROLES).map(([k, v]) => `<button type="button" data-v="${k}" aria-pressed="${k === document.body.dataset.role}">${v.label}</button>`).join('')}</span>`;
  bar.querySelectorAll('[data-demo]').forEach(seg => {
    seg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
      document.body.dataset[seg.dataset.demo] = b.dataset.v;
      applyState();
      if (seg.dataset.demo === 'role') { document.getElementById('more-sheet')?.remove(); renderShell(); }
    });
  });
}

function applyState() {
  const st = document.body.dataset.state;
  // หน้าสำหรับแอดมิน: ถ้าดูในฐานะอื่น แสดงข้อความ "ไม่มีสิทธิ์"
  if (document.body.hasAttribute('data-admin-page')) {
    const content = document.querySelector('.content'), admin = document.body.dataset.role === 'admin';
    let lock = document.getElementById('lock-msg');
    if (!lock) {
      lock = document.createElement('div'); lock.id = 'lock-msg'; lock.className = 'card';
      lock.innerHTML = '<div class="empty">' + icon('lock') + '<h3>หน้านี้สำหรับแอดมินเท่านั้น</h3><p>ถ้าต้องการใช้งาน ติดต่อแอดมินของทีม</p><a class="btn" href="overview.html">กลับไปหน้าภาพรวม</a></div>';
      content.appendChild(lock);
    }
    lock.hidden = admin;
    [...content.children].forEach(el => { if (el.id !== 'demo-bar' && el !== lock) el.style.display = admin ? '' : 'none'; });
  }
  document.querySelectorAll('[data-show-state]').forEach(el => { el.hidden = !el.dataset.showState.split(' ').includes(st); });
}

/* ---------- แท็บ ---------- */
function initTabs() {
  document.querySelectorAll('[role="tablist"]').forEach(list => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    // ถ้าทุกแท็บใช้แผงเดียวกัน (เช่น แท็บกรองสถานะ) ไม่ต้องซ่อน/แสดงแผง
    const sharedPanel = new Set(tabs.map(t => t.getAttribute('aria-controls'))).size === 1;
    const select = tab => {
      tabs.forEach(t => {
        const on = t === tab;
        t.setAttribute('aria-selected', on);
        t.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(t.getAttribute('aria-controls'));
        if (panel && !sharedPanel) panel.hidden = !on;
      });
      list.dispatchEvent(new CustomEvent('tabchange', { detail: tab }));
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', e => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); select(n);
      });
    });
    const start = tabs.find(t => t.getAttribute('aria-selected') === 'true') || tabs[0];
    select(start);
  });
}

/* ---------- ปุ่มแบ่งส่วน (เลือกได้ 1 อัน) ---------- */
function initSeg() {
  document.querySelectorAll('.seg:not([data-demo])').forEach(seg => {
    seg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
      seg.dispatchEvent(new CustomEvent('segchange', { detail: b.dataset.v }));
    });
  });
}

/* ---------- dialog ---------- */
function initDialogs() {
  document.addEventListener('click', e => {
    const opener = e.target.closest('[data-open]');
    if (opener) { const d = document.getElementById(opener.dataset.open); if (d) { d._opener = opener; d.showModal(); } }
  });
  // คลิกนอก dialog เพื่อปิด สำหรับเบราว์เซอร์ที่ยังไม่รองรับ closedby
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, d) => { const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
    document.addEventListener('pointerdown', e => { const d = e.target.closest?.('dialog[closedby="any"]'); if (d) d._po = outside(e, d); });
    document.addEventListener('pointerup', e => { const d = e.target.closest?.('dialog[closedby="any"]'); if (d && d._po && outside(e, d)) d.close(); });
  }
}

/* ---------- ตัวเพิ่ม-ลดจำนวน ---------- */
function initSteppers(root = document) {
  root.querySelectorAll('.stepper').forEach(st => {
    if (st._init) return; st._init = true;
    const input = st.querySelector('input');
    st.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const v = Math.max(0, (parseInt(input.value, 10) || 0) + (b.dataset.step === '-' ? -1 : 1));
      input.value = v; input.dispatchEvent(new Event('input', { bubbles: true }));
    }));
  });
}

/* ---------- toast ---------- */
function toast(msg) {
  let area = document.querySelector('.toast-area');
  if (!area) { area = document.createElement('div'); area.className = 'toast-area'; area.setAttribute('role', 'status'); document.body.appendChild(area); }
  const t = document.createElement('div');
  t.className = 'toast'; t.innerHTML = icon('check') + `<span>${msg}</span>`;
  area.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

/* ใส่ไอคอนให้ element ที่มี data-icon */
function fillIcons() {
  document.querySelectorAll('[data-icon]').forEach(el => { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); el.removeAttribute('data-icon'); });
}

document.addEventListener('DOMContentLoaded', () => {
  if (!document.body.dataset.state) document.body.dataset.state = 'normal';
  if (!document.body.dataset.role) document.body.dataset.role = 'admin';
  renderShell(); renderDemoBar(); applyState(); fillIcons(); initTabs(); initSeg(); initDialogs(); initSteppers();
});
