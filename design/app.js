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
  { id: 'move', href: 'move.html', label: 'โอนของ', icon: 'swap' },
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
  staff: { label: 'เจ้าหน้าที่', user: 'น้ำฝน', initial: 'น', scope: 'ขอนแก่น, ปัตตานี' },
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

/* =========================================================
   ข้อมูลตัวอย่างที่ใช้ร่วมกันหลายหน้า (ภาพรวม / ตรวจนับ / นัดไปทดสอบ)
   ชื่อสำนักงาน โรงเรียน 48 แห่ง และชื่ออุปกรณ์ ตรงกับระบบจริง — ตัวเลขเป็นตัวอย่าง
   ========================================================= */
const DEMO = (() => {
  const OFFICES = ['กรุงเทพฯ', 'ขอนแก่น', 'ปัตตานี', 'สุราษฎร์ธานี', 'หาดใหญ่'];
  const STAFF_OFFICES = ['ขอนแก่น', 'ปัตตานี'];   // สำนักงานที่เจ้าหน้าที่ตัวอย่าง (น้ำฝน) ดูแล
  const ITEMS = {
    cgb: ['หุ่น Code & Go (ใส่ถ่าน)', 'ตัว'], cgc: ['หุ่น Code & Go (ชาร์จ)', 'ตัว'], cgcc: ['สายชาร์จ Code & Go', 'เส้น'],
    cgfv: ['สนามไวนิล Code & Go', 'แผ่น'], cgfm: ['สนามแผ่นรองเมาส์ Code & Go', 'แผ่น'],
    bt: ['หุ่น Botley', 'ตัว'], btr: ['รีโมท Botley', 'อัน'], btfv: ['สนามไวนิล Botley', 'แผ่น'], btfm: ['สนามแผ่นรองเมาส์ Botley', 'แผ่น'],
    bz: ['หุ่น Botzees', 'ตัว'], bzc: ['สายชาร์จหุ่น Botzees', 'เส้น'], bzfv: ['สนามไวนิล Botzees', 'แผ่น'], bzfm: ['สนามแผ่นรองเมาส์ Botzees', 'แผ่น'],
    mb: ['หุ่น mBot2', 'ตัว'], mbc: ['สายชาร์จหุ่น mBot2', 'เส้น'], mbfv: ['สนามไวนิล mBot2', 'แผ่น'], mbfm: ['สนามแผ่นรองเมาส์ mBot2', 'แผ่น'],
    tab: ['แท็บเล็ต', 'เครื่อง'], tabc: ['สายชาร์จแท็บเล็ต', 'เส้น'], bat: ['ถ่านชาร์จ', 'ก้อน'],
  };
  const IMG = { 'Code & Go': 'code-and-go', Botley: 'botley', Botzees: 'botzees', mBot2: 'mbot2' };
  const ITEM_IMG = { cgb: 'code-and-go', cgc: 'code-and-go', bt: 'botley', btr: 'botley-remote', bz: 'botzees', mb: 'mbot2' };
  // ของในชุดของแต่ละชนิดหุ่น (ใช้เลือกว่าต้องนับอะไรที่โรงเรียน)
  const KIT_ITEMS = {
    'Code & Go|ใส่ถ่าน': ['cgb', 'cgfv', 'cgfm', 'bat'], 'Code & Go|ชาร์จ': ['cgc', 'cgcc', 'cgfv', 'cgfm'],
    Botley: ['bt', 'btr', 'btfv', 'btfm'], Botzees: ['bz', 'bzc', 'tab', 'tabc', 'bzfv', 'bzfm'], mBot2: ['mb', 'mbc', 'tab', 'tabc', 'mbfv', 'mbfm'],
  };
  // ชนิดหุ่น: C = Code & Go (ยังไม่เลือกรุ่น), Cb = ใส่ถ่าน, Cc = ชาร์จ, B / Z / M = Botley / Botzees / mBot2, อื่นๆ = ชนิดที่ยังไม่มีในเว็บคลัง
  const T = { C: ['Code & Go'], Cb: ['Code & Go', 'ใส่ถ่าน'], Cc: ['Code & Go', 'ชาร์จ'], B: ['Botley'], Z: ['Botzees'], M: ['mBot2'] };
  const S = (office, list) => list.map(([name, code, kids]) => {
    const types = [], variant = {};
    code.split('+').forEach(c => { const [t, v] = T[c] || [c]; types.push(t); if (v) variant[t] = v; });
    return { name: 'โรงเรียน' + name, office, types, variant, kids };
  });
  const SCHOOLS = [
    ...S('กรุงเทพฯ', [['วัดบางนาใน', 'C', 312], ['สายน้ำทิพย์', 'M+Z', 248], ['วัดหัวลำโพง', 'Matatalab', 96], ['วัดธาตุทอง', 'Cc', 410], ['วัดสะพาน', 'B', 205],
      ['บ้านบางกะปิ', 'Cb', 188], ['วัดยานนาวา', 'Z', 264], ['ประชาอุทิศ', 'Cc+B', 330], ['วัดดอกไม้', 'M', 241]]),
    ...S('ขอนแก่น', [['กรุณาศึกษา', 'Cc', 389], ['เทศบาลวัดกลาง', 'C+B', 122], ['อนุบาลขอนแก่น', 'B', 75], ['บ้านหนองแวง', 'Cb', 0], ['บ้านโนนทัน', 'Cc', 85],
      ['เทศบาลบ้านสามเหลี่ยม', 'Cb', 412], ['บ้านศิลา', 'B', 268], ['บ้านโคกน้อย', 'Cb', 154], ['บ้านเหล่านาดี', 'Z', 296], ['บ้านหนองไผ่', 'Cc', 210],
      ['บ้านท่าพระ', 'B', 330], ['เทศบาลโนนชัย', 'Cc+M', 455], ['บ้านดอนหญ้านาง', 'Cb', 120], ['บ้านแดงใหญ่', 'M', 504]]),
    ...S('ปัตตานี', [['เทศบาล 1 (บ้านจะบังติกอ)', 'C', 58], ['บ้านตะลุโบะ', 'Z', 46], ['บ้านปะกาฮะรัง', 'Cb', 312], ['อนุบาลปัตตานี', 'Cc+B', 420], ['บ้านบานา', 'B', 285],
      ['บ้านรูสะมิแล', 'Cb', 240], ['บ้านกรือเซะ', 'Z', 198], ['บ้านตันหยงลุโละ', 'Cc', 346]]),
    ...S('สุราษฎร์ธานี', [['อนุบาลสุราษฎร์ธานี', 'B', 126], ['บ้านดอนเกลี้ยง', 'Cc', 0], ['บ้านบางใบไม้', 'Cb', 320], ['วัดโพธาวาส', 'Z', 284], ['บ้านขุนทะเล', 'Cc+B', 410],
      ['บ้านมะขามเตี้ย', 'M', 250], ['บ้านบางกุ้ง', 'Cb', 240]]),
    ...S('หาดใหญ่', [['เทศบาล 4 (บ้านหาดใหญ่)', 'M', 105], ['บ้านคลองแห', 'Cb+Z', 82], ['วัดคูเต่า', 'C+Matatalab', 38], ['บ้านควนลัง', 'Cc', 360], ['บ้านทุ่งลุง', 'B', 290],
      ['วัดโคกสมานคุณ', 'Cb', 410], ['บ้านพรุ', 'Z', 275], ['บ้านน้ำน้อย', 'Cc', 214], ['อนุบาลหาดใหญ่', 'Cc+B', 480], ['บ้านคลองหวะ', 'M', 258]]),
  ];
  // ของที่โรงเรียนมี (school_stock): { รายการ: [ทั้งหมด, เสีย] } — โรงเรียนอื่นยังไม่มีข้อมูล (ข้อมูลเดิมยังไม่ได้ย้ายมา)
  const SCHOOL_STOCK = {
    'โรงเรียนกรุณาศึกษา': { items: { cgc: [20, 2], cgcc: [20, 0], cgfv: [20, 1] }, counted: ['5 ธ.ค. 2569', 'น้ำฝน'] },
    'โรงเรียนบ้านโนนทัน': { items: { cgc: [20, 0], cgfv: [20, 0] } },
    'โรงเรียนอนุบาลขอนแก่น': { items: { bt: [10, 1], btr: [10, 0], btfm: [10, 0] }, counted: ['2 ธ.ค. 2569', 'ภูมิ'] },
    'โรงเรียนอนุบาลปัตตานี': { items: { cgc: [12, 0], cgcc: [12, 1], bt: [10, 0], btr: [10, 0], btfv: [10, 0] }, counted: ['3 ธ.ค. 2569', 'ฟาตีมะห์'] },
    'โรงเรียนบ้านคลองแห': { items: { cgb: [15, 0], cgfm: [15, 0], bat: [12, 0] } },
    'โรงเรียนเทศบาล 4 (บ้านหาดใหญ่)': { items: { mb: [6, 0], tab: [6, 1], tabc: [6, 0] }, counted: ['28 พ.ย. 2569', 'อาร์ม'] },
    'โรงเรียนอนุบาลหาดใหญ่': { items: { cgc: [25, 3], cgcc: [25, 0], cgfv: [25, 0], bt: [15, 0], btr: [14, 0] }, counted: ['30 พ.ย. 2569', 'อาร์ม'] },
    'โรงเรียนสายน้ำทิพย์': { items: { bz: [8, 0], tab: [8, 0], bzfv: [8, 2] }, counted: ['1 ธ.ค. 2569', 'แพรวา'] },
    'โรงเรียนบ้านขุนทะเล': { items: { cgc: [6, 0] } },
  };
  // นัดไปทดสอบที่ยังไม่กลับ
  const TRIPS_OUT = {
    'โรงเรียนกรุณาศึกษา': { text: 'ออกไป 4 ธ.ค. · ควรกลับ 6 ธ.ค.', late: 5, who: 'น้ำฝน', items: { cgc: 22, cgcc: 22, cgfv: 20, cgfm: 2 } },
    'โรงเรียนบ้านคลองแห': { text: 'ออกไป 8 ธ.ค. · ควรกลับ 9 ธ.ค.', late: 2, who: 'อาร์ม', items: { cgb: 16, cgfv: 16, bz: 31, bzc: 31, tab: 31, tabc: 31, bzfv: 20, bzfm: 11, bat: 24 } },
  };
  // ของในสำนักงาน: [ทั้งหมด (ไม่รวมที่ไปทดสอบ), เสีย, ไปทดสอบอยู่]
  const BASE = { cgb: 60, cgc: 70, cgcc: 76, cgfv: 80, cgfm: 50, bt: 72, btr: 70, btfv: 44, btfm: 46, bz: 44, bzc: 46, bzfv: 30, bzfm: 30,
    mb: 30, mbc: 32, mbfv: 22, mbfm: 14, tab: 76, tabc: 80, bat: 600 };
  const W = { 'กรุงเทพฯ': .22, 'ขอนแก่น': .28, 'ปัตตานี': .14, 'สุราษฎร์ธานี': .13, 'หาดใหญ่': .23 };
  const OFFICE_STOCK = {};
  OFFICES.forEach((o, oi) => {
    OFFICE_STOCK[o] = {};
    Object.keys(BASE).forEach((id, ii) => {
      const total = Math.round(BASE[id] * W[o] * (0.8 + ((oi * 7 + ii * 3) % 5) / 10));
      const broken = (oi + ii) % 4 === 0 ? Math.min(3, Math.floor(total / 10)) : 0;
      OFFICE_STOCK[o][id] = [total, broken, 0];
    });
  });
  // ของที่ไปทดสอบอยู่ตามนัดด้านบน
  [['ขอนแก่น', 'โรงเรียนกรุณาศึกษา'], ['หาดใหญ่', 'โรงเรียนบ้านคลองแห']].forEach(([o, s]) => Object.entries(TRIPS_OUT[s].items).forEach(([id, n]) => OFFICE_STOCK[o][id][2] = n));
  return { OFFICES, STAFF_OFFICES, ITEMS, IMG, ITEM_IMG, KIT_ITEMS, SCHOOLS, SCHOOL_STOCK, TRIPS_OUT, OFFICE_STOCK };
})();

const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* รูปหุ่น + ชื่อชนิด + ป้ายรุ่น (Code & Go) — ใช้ร่วมทุกหน้า */
function robotChips(s, size = 20) {
  return `<span class="rchips">${s.types.map(t => {
    const img = DEMO.IMG[t];
    const v = t === 'Code & Go' ? (s.variant[t] ? ` <span class="badge b-info">รุ่น${escHtml(s.variant[t])}</span>` : ' <span class="badge b-warn">ยังไม่เลือกรุ่น</span>') : '';
    return `<span class="rchip">${img ? `<img src="assets/robots/${img}.svg" alt="" width="${size}" height="${size}">` : '<span class="rchip-unknown" aria-hidden="true">?</span>'}${escHtml(t)}${img ? '' : ' <span class="badge b-muted">ยังไม่มีในเว็บคลัง</span>'}${v}</span>`;
  }).join('')}</span>`;
}

/* ---------- ตัวเลือกโรงเรียน: เลือกสำนักงาน → กดดูรายชื่อ หรือพิมพ์ค้นหา ----------
   schoolPicker(element, { office, onPick(school), schools })  คืน { set(name), office() } */
function schoolPicker(root, opt = {}) {
  const p = root.id || 'sp', schools = opt.schools || DEMO.SCHOOLS;
  let office = opt.office || '', picked = null, active = -1, shown = [];
  const count = o => schools.filter(s => !o || s.office === o).length;
  root.classList.add('picker');
  root.innerHTML = `
    <div class="field picker-office"><label for="${p}-off">สำนักงาน</label>
      <select class="input" id="${p}-off"><option value="">ทุกสำนักงาน (${count('')})</option>${DEMO.OFFICES.map(o => `<option value="${o}">${o} (${count(o)})</option>`).join('')}</select></div>
    <div class="field picker-school"><label for="${p}-q" id="${p}-lbl">โรงเรียน</label>
      <div class="combo">
        <span class="combo-ic" aria-hidden="true">${icon('search')}</span>
        <input class="input" id="${p}-q" type="text" role="combobox" aria-expanded="false" aria-controls="${p}-list" aria-autocomplete="list" autocomplete="off" placeholder="แตะเพื่อดูรายชื่อ หรือพิมพ์ค้นหา" aria-describedby="${p}-hint">
        <button type="button" class="combo-btn" id="${p}-btn" tabindex="-1" aria-label="แสดงรายชื่อโรงเรียน">${icon('arrow')}</button>
        <ul class="combo-list" id="${p}-list" role="listbox" aria-labelledby="${p}-lbl" hidden></ul>
      </div>
      <span class="hint" id="${p}-hint"></span></div>`;
  const off = root.querySelector('select'), q = root.querySelector('input'), list = root.querySelector('ul'), btn = root.querySelector('.combo-btn'), hint = root.querySelector('.hint');
  off.value = office;
  const setHint = () => { hint.textContent = office ? `สำนักงาน${office} มี ${count(office)} โรงเรียน — กดช่องโรงเรียนเพื่อดูทั้งหมด` : `ทั้งหมด ${count('')} โรงเรียน — เลือกสำนักงานก่อนจะหาง่ายขึ้น`; };
  function open(show = true) {
    const term = picked && q.value === picked.name ? '' : q.value.trim();
    shown = schools.filter(s => (!office || s.office === office) && (!term || s.name.includes(term)));
    const others = office && term ? schools.filter(s => s.office !== office && s.name.includes(term)).length : 0;
    active = shown.findIndex(s => s === picked);
    list.innerHTML = shown.map((s, i) => `<li role="option" id="${p}-o${i}" aria-selected="${s === picked}" data-i="${i}">
        <span class="o-name">${escHtml(s.name)}</span>
        <span class="o-meta">${office ? '' : escHtml(s.office) + ' · '}${s.types.map(t => DEMO.IMG[t] ? `<img src="assets/robots/${DEMO.IMG[t]}.svg" alt="" width="16" height="16">` : '').join('')} ${escHtml(s.types.join(', '))} · ${s.kids ? `เด็ก ${s.kids.toLocaleString('th-TH')}` : 'ไม่มีข้อมูลเด็ก'}</span></li>`).join('')
      + (shown.length ? '' : `<li class="o-empty" role="presentation">ไม่พบ "${escHtml(term)}"${office ? `ในสำนักงาน${escHtml(office)}` : ''}</li>`)
      + (others ? `<li role="option" id="${p}-all" class="o-all" data-all="1" aria-selected="false">ค้นหาในทุกสำนักงาน (พบอีก ${others} แห่ง)</li>` : '');
    list.hidden = !show; q.setAttribute('aria-expanded', show);
    move(active);
  }
  function close() { list.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); }
  function move(i) {
    const opts = [...list.querySelectorAll('[role=option]')];
    active = Math.max(-1, Math.min(i, opts.length - 1));
    opts.forEach((o, k) => o.classList.toggle('is-active', k === active));
    if (active >= 0) { q.setAttribute('aria-activedescendant', opts[active].id); opts[active].scrollIntoView({ block: 'nearest' }); } else q.removeAttribute('aria-activedescendant');
  }
  function choose(li) {
    if (!li) return;
    if (li.dataset.all) { office = ''; off.value = ''; setHint(); open(); return; }
    picked = shown[+li.dataset.i]; q.value = picked.name; close();
    opt.onPick && opt.onPick(picked);
  }
  off.addEventListener('change', () => {
    office = off.value; setHint();
    if (picked && office && picked.office !== office) { picked = null; q.value = ''; opt.onPick && opt.onPick(null); }
    q.focus(); open();
  });
  q.addEventListener('click', () => open());
  q.addEventListener('input', () => open());
  q.addEventListener('keydown', e => {
    const n = list.querySelectorAll('[role=option]').length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) open(); else move((active + 1) % Math.max(n, 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (!list.hidden) move(active <= 0 ? n - 1 : active - 1); }
    else if (e.key === 'Enter' && !list.hidden) { e.preventDefault(); choose(list.querySelectorAll('[role=option]')[active]); }
    else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); close(); if (picked) q.value = picked.name; }
  });
  q.addEventListener('blur', () => setTimeout(() => { if (!root.contains(document.activeElement)) { close(); if (picked) q.value = picked.name; } }, 120));
  btn.addEventListener('click', () => { if (list.hidden) { q.focus(); open(); } else close(); });
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('click', e => choose(e.target.closest('[role=option]')));
  setHint();
  return {
    set(name) { picked = schools.find(s => s.name === name) || null; q.value = picked ? picked.name : ''; if (picked) { office = picked.office; off.value = office; setHint(); } },
    office: () => office,
  };
}

/* ---------- ตัวกรองรายการตามชนิดหุ่น (ใช้ในตรวจนับ / ภาพรวม / โอนของ) ----------
   กลุ่มมาจากชุดอุปกรณ์ของแต่ละชนิดหุ่น (Code & Go รวมทั้ง 2 รุ่น)
   "อื่นๆ" = ของที่ไม่ได้อยู่ในชุดเดียว เช่น แท็บเล็ต (ใช้ร่วม Botzees/mBot2) และถ่านชาร์จสำรอง
   ของที่ใช้ร่วม (แท็บเล็ต, สายชาร์จแท็บเล็ต) แสดงทั้งใน Botzees, mBot2 และ อื่นๆ */
DEMO.GROUPS = {
  'Code & Go': ['cgb', 'cgc', 'cgcc', 'cgfv', 'cgfm'],
  Botley: ['bt', 'btr', 'btfv', 'btfm'],
  Botzees: ['bz', 'bzc', 'bzfv', 'bzfm', 'tab', 'tabc'],
  mBot2: ['mb', 'mbc', 'mbfv', 'mbfm', 'tab', 'tabc'],
};
DEMO.inGroup = (g, id) => g === 'all' ? true : g === 'other'
  ? Object.values(DEMO.GROUPS).filter(l => l.includes(id)).length !== 1
  : (DEMO.GROUPS[g] || []).includes(id);

/* groupChips(element, { key, label, ids(): รายการที่มีในหน้า, groups(): ชนิดหุ่นที่จะแสดง (ไม่ใส่ = ทุกชนิดที่มีของ),
     done(id): นับแล้วไหม (ไม่ใส่ = แสดงแค่จำนวน), onChange(g) })  คืน { render(), value(), match(id) } */
function groupChips(root, opt) {
  const store = 'stockhub.group.' + opt.key;
  let val = localStorage.getItem(store) || 'all';
  root.classList.add('gchips');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', opt.label || 'กรองตามชนิดหุ่น');
  function render() {
    const ids = opt.ids(), wanted = (opt.groups && opt.groups()) || Object.keys(DEMO.GROUPS);
    const groups = [['all', 'ทั้งหมด'], ...wanted.filter(g => DEMO.GROUPS[g]).map(g => [g, g]), ['other', 'อื่นๆ']]
      .filter(([g]) => ids.some(id => DEMO.inGroup(g, id)));
    if (!groups.some(([g]) => g === val)) val = 'all';
    root.innerHTML = groups.map(([g, label]) => {
      const mine = ids.filter(id => DEMO.inGroup(g, id)), n = mine.length;
      const d = opt.done ? mine.filter(opt.done).length : null;
      const img = DEMO.IMG[g];
      return `<button type="button" data-g="${escHtml(g)}" aria-pressed="${g === val}"${d != null && d === n ? ' class="is-done"' : ''}>
        ${img ? `<img src="assets/robots/${img}.svg" alt="" width="18" height="18">` : ''}<span>${escHtml(label)}</span>
        <span class="gc-n">${d != null ? `${d}/${n}` : n}</span>${d != null ? `<span class="sr-only">${d === n ? ' นับครบแล้ว' : ' รายการนับแล้ว'}</span>` : ''}</button>`;
    }).join('');
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button[data-g]'); if (!b) return;
    val = b.dataset.g; localStorage.setItem(store, val); render();
    root.querySelector(`[data-g="${CSS.escape(val)}"]`).focus();
    opt.onChange && opt.onChange(val);
  });
  render();
  return { render, value: () => val, match: id => DEMO.inGroup(val, id) };
}
