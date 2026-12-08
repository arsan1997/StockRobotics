-- =====================================================================
-- Stock Hub — ข้อมูลตั้งต้น: ชนิดหุ่น, รายการอุปกรณ์, อัตราคำนวณ (ชุดอุปกรณ์ต่อชนิดหุ่น)
-- รันหลังไฟล์ migrations/20261208120000_init.sql  (รันซ้ำได้ ไม่สร้างซ้ำ)
-- ตัวเลขทั้งหมดแก้ภายหลังได้ในหน้า "จัดการอุปกรณ์"
-- ชื่อชนิดหุ่นต้องตรงกับที่ edu ส่งมา (เช็กอีกครั้งตอนดึงข้อมูลครั้งแรก)
-- =====================================================================

insert into public.robot_types (name, sort_order) values
  ('Code & Go', 1), ('Botley', 2), ('Botzees', 3), ('mBot2', 4)
on conflict (name) do nothing;

insert into public.items (name, unit, kind, sort_order) values
  ('หุ่น Code & Go',     'ตัว',    'loan', 10),
  ('สนาม Code & Go',     'แผ่น',   'loan', 11),
  ('หุ่น Botley',        'ตัว',    'loan', 20),
  ('รีโมท Botley',       'อัน',    'loan', 21),
  ('สนาม Botley',        'แผ่น',   'loan', 22),
  ('หุ่น Botzees',       'ตัว',    'loan', 30),
  ('สนาม Botzees',       'แผ่น',   'loan', 31),
  ('สายชาร์จ Botzees',   'เส้น',   'loan', 32),
  ('หุ่น mBot2',         'ตัว',    'loan', 40),
  ('สนาม mBot2',         'แผ่น',   'loan', 41),
  ('สายชาร์จ mBot2',     'เส้น',   'loan', 42),
  ('แท็บเล็ต',           'เครื่อง', 'loan', 50),
  ('สายชาร์จแท็บเล็ต',   'เส้น',   'loan', 51),
  ('ถ่านชาร์จ',          'ก้อน',   'loan', 60)
on conflict (name) do nothing;

-- กติกา: (ชนิดหุ่น, อุปกรณ์, คิดต่อ, อุปกรณ์ฐาน, จำนวน, ต่อ)
insert into public.kit_rules (robot_type_id, item_id, basis, base_item_id, qty, per)
select rt.id, i.id, r.basis::public.rate_basis, b.id, r.qty, r.per
from (values
  -- Code & Go: หุ่น 1/เด็ก, ถ่าน 3/หุ่น, สนาม 1/หุ่น
  ('Code & Go', 'หุ่น Code & Go',   'student', null,             1, 1),
  ('Code & Go', 'ถ่านชาร์จ',        'item',    'หุ่น Code & Go', 3, 1),
  ('Code & Go', 'สนาม Code & Go',   'item',    'หุ่น Code & Go', 1, 1),
  -- Botley: หุ่น 1/เด็ก, ถ่าน 3/หุ่น, รีโมท 1/หุ่น, ถ่าน 2/รีโมท, สนาม 1/หุ่น
  ('Botley',    'หุ่น Botley',      'student', null,             1, 1),
  ('Botley',    'ถ่านชาร์จ',        'item',    'หุ่น Botley',    3, 1),
  ('Botley',    'รีโมท Botley',     'item',    'หุ่น Botley',    1, 1),
  ('Botley',    'ถ่านชาร์จ',        'item',    'รีโมท Botley',   2, 1),
  ('Botley',    'สนาม Botley',      'item',    'หุ่น Botley',    1, 1),
  -- Botzees: หุ่น 1/เด็ก, สายชาร์จ 1/หุ่น, แท็บเล็ต 1/หุ่น, สนาม 1/หุ่น
  ('Botzees',   'หุ่น Botzees',     'student', null,             1, 1),
  ('Botzees',   'สายชาร์จ Botzees', 'item',    'หุ่น Botzees',   1, 1),
  ('Botzees',   'แท็บเล็ต',         'item',    'หุ่น Botzees',   1, 1),
  ('Botzees',   'สนาม Botzees',     'item',    'หุ่น Botzees',   1, 1),
  -- mBot2: หุ่น 1/เด็ก, สนาม 1/หุ่น, สายชาร์จ 1/หุ่น, แท็บเล็ต 1/หุ่น, สายชาร์จแท็บเล็ต 1/แท็บเล็ต
  ('mBot2',     'หุ่น mBot2',       'student', null,             1, 1),
  ('mBot2',     'สนาม mBot2',       'item',    'หุ่น mBot2',     1, 1),
  ('mBot2',     'สายชาร์จ mBot2',   'item',    'หุ่น mBot2',     1, 1),
  ('mBot2',     'แท็บเล็ต',         'item',    'หุ่น mBot2',     1, 1),
  ('mBot2',     'สายชาร์จแท็บเล็ต', 'item',    'แท็บเล็ต',       1, 1)
) as r (robot_type, item, basis, base_item, qty, per)
join public.robot_types rt on rt.name = r.robot_type
join public.items i on i.name = r.item
left join public.items b on b.name = r.base_item
on conflict (robot_type_id, item_id, basis, base_item_id) do nothing;
