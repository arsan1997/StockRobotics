-- =====================================================================
-- Stock Hub — ข้อมูลตั้งต้น: ชนิดหุ่น, รายการอุปกรณ์, ชุดอุปกรณ์ตามชนิดหุ่น (แบบใหม่ 8 ธ.ค. 2026)
-- รันหลัง migrations ทุกไฟล์ (รันซ้ำได้ ไม่สร้างซ้ำ และไม่ทับค่าที่แอดมินแก้ไว้)
-- ตัวเลขทั้งหมดแก้ภายหลังได้ในหน้า "จัดการอุปกรณ์"
--
-- หลักคิด (ผู้ใช้ยืนยัน)
--  - หุ่น 1 ตัว ต่อเด็ก 1 คน, ของอื่นคิดต่อหุ่น 1 ตัว
--  - ถ่านที่ใส่อยู่ในหุ่น/รีโมทแล้ว ไม่นับแยก / ถ่านชาร์จ = ถ่านสำรอง
--  - Code & Go ใส่ถ่าน: ให้โรงเรียนครั้งละ 12 ก้อน (ไม่ขึ้นกับจำนวนชุด) / ตอนไปทดสอบเจ้าหน้าที่เพิ่มเอง
--  - สนาม เลือกได้ ไวนิล หรือ แผ่นรองเมาส์ / ชุดสำรองตอนไปทดสอบ 2 ชุด
-- =====================================================================

insert into public.robot_types (edu_name, variant, icon, sort_order) values
  ('Code & Go', 'ใส่ถ่าน', 'code-and-go', 1),
  ('Code & Go', 'ชาร์จ',   'code-and-go', 2),
  ('Botley',    null,      'botley',      3),
  ('Botzees',   null,      'botzees',     4),
  ('mBot2',     null,      'mbot2',       5)
on conflict (edu_name, variant) do nothing;

insert into public.items (name, unit, kind, sort_order) values
  ('หุ่น Code & Go (ใส่ถ่าน)',     'ตัว',     'loan', 10),
  ('หุ่น Code & Go (ชาร์จ)',       'ตัว',     'loan', 11),
  ('สายชาร์จ Code & Go',           'เส้น',    'loan', 12),
  ('สนามไวนิล Code & Go',          'แผ่น',    'loan', 13),
  ('สนามแผ่นรองเมาส์ Code & Go',   'แผ่น',    'loan', 14),
  ('หุ่น Botley',                  'ตัว',     'loan', 20),
  ('รีโมท Botley',                 'อัน',     'loan', 21),
  ('สนามไวนิล Botley',             'แผ่น',    'loan', 22),
  ('สนามแผ่นรองเมาส์ Botley',      'แผ่น',    'loan', 23),
  ('หุ่น Botzees',                 'ตัว',     'loan', 30),
  ('สายชาร์จหุ่น Botzees',         'เส้น',    'loan', 31),
  ('สนามไวนิล Botzees',            'แผ่น',    'loan', 32),
  ('สนามแผ่นรองเมาส์ Botzees',     'แผ่น',    'loan', 33),
  ('หุ่น mBot2',                   'ตัว',     'loan', 40),
  ('สายชาร์จหุ่น mBot2',           'เส้น',    'loan', 41),
  ('สนามไวนิล mBot2',              'แผ่น',    'loan', 42),
  ('สนามแผ่นรองเมาส์ mBot2',       'แผ่น',    'loan', 43),
  ('แท็บเล็ต',                     'เครื่อง', 'loan', 50),
  ('สายชาร์จแท็บเล็ต',             'เส้น',    'loan', 51),
  ('ถ่านชาร์จ',                    'ก้อน',    'loan', 60)
on conflict (name) do nothing;

-- บรรทัดปกติ: (ชนิดหุ่น, อุปกรณ์, คิดจาก, อุปกรณ์ฐาน, จำนวน, ต่อ, ใช้ตอน, ลำดับ)
insert into public.kit_rules (robot_type_id, item_id, basis, base_item_id, qty, per, applies_to, sort_order)
select rt.id, i.id, r.basis, b.id, r.qty, r.per, r.applies_to, r.ord
from (values
  ('Code & Go (ใส่ถ่าน)', 'หุ่น Code & Go (ใส่ถ่าน)', 'student', null,                      1,  1, 'both', 1),
  ('Code & Go (ใส่ถ่าน)', 'ถ่านชาร์จ',               'fixed',   null,                      12, 1, 'give', 3),
  ('Code & Go (ชาร์จ)',   'หุ่น Code & Go (ชาร์จ)',   'student', null,                      1,  1, 'both', 1),
  ('Code & Go (ชาร์จ)',   'สายชาร์จ Code & Go',       'item',    'หุ่น Code & Go (ชาร์จ)',   1,  1, 'both', 2),
  ('Botley',              'หุ่น Botley',              'student', null,                      1,  1, 'both', 1),
  ('Botley',              'รีโมท Botley',             'item',    'หุ่น Botley',              1,  1, 'both', 2),
  ('Botzees',             'หุ่น Botzees',             'student', null,                      1,  1, 'both', 1),
  ('Botzees',             'สายชาร์จหุ่น Botzees',     'item',    'หุ่น Botzees',             1,  1, 'both', 2),
  ('Botzees',             'แท็บเล็ต',                 'item',    'หุ่น Botzees',             1,  1, 'both', 3),
  ('Botzees',             'สายชาร์จแท็บเล็ต',         'item',    'แท็บเล็ต',                 1,  1, 'both', 4),
  ('mBot2',               'หุ่น mBot2',               'student', null,                      1,  1, 'both', 1),
  ('mBot2',               'สายชาร์จหุ่น mBot2',       'item',    'หุ่น mBot2',               1,  1, 'both', 2),
  ('mBot2',               'แท็บเล็ต',                 'item',    'หุ่น mBot2',               1,  1, 'both', 3),
  ('mBot2',               'สายชาร์จแท็บเล็ต',         'item',    'แท็บเล็ต',                 1,  1, 'both', 4)
) as r (robot_type, item, basis, base_item, qty, per, applies_to, ord)
join public.robot_types rt on rt.name = r.robot_type
join public.items i on i.name = r.item
left join public.items b on b.name = r.base_item
on conflict on constraint kit_rules_unique_line do nothing;

-- บรรทัดเลือกได้หลายแบบ: สนาม 1 แผ่น ต่อหุ่น 1 ตัว — ไวนิล หรือ แผ่นรองเมาส์
insert into public.kit_rules (robot_type_id, item_id, label, basis, base_item_id, qty, per, applies_to, sort_order)
select rt.id, null, 'สนาม', 'item', b.id, 1, 1, 'both', 9
from (values
  ('Code & Go (ใส่ถ่าน)', 'หุ่น Code & Go (ใส่ถ่าน)'),
  ('Code & Go (ชาร์จ)',   'หุ่น Code & Go (ชาร์จ)'),
  ('Botley',              'หุ่น Botley'),
  ('Botzees',             'หุ่น Botzees'),
  ('mBot2',               'หุ่น mBot2')
) as r (robot_type, base_item)
join public.robot_types rt on rt.name = r.robot_type
join public.items b on b.name = r.base_item
on conflict on constraint kit_rules_unique_line do nothing;

insert into public.kit_rule_choices (rule_id, item_id, sort_order)
select kr.id, i.id, c.ord
from (values
  ('Code & Go (ใส่ถ่าน)', 'สนามไวนิล Code & Go', 1), ('Code & Go (ใส่ถ่าน)', 'สนามแผ่นรองเมาส์ Code & Go', 2),
  ('Code & Go (ชาร์จ)',   'สนามไวนิล Code & Go', 1), ('Code & Go (ชาร์จ)',   'สนามแผ่นรองเมาส์ Code & Go', 2),
  ('Botley',              'สนามไวนิล Botley',    1), ('Botley',              'สนามแผ่นรองเมาส์ Botley',    2),
  ('Botzees',             'สนามไวนิล Botzees',   1), ('Botzees',             'สนามแผ่นรองเมาส์ Botzees',   2),
  ('mBot2',               'สนามไวนิล mBot2',     1), ('mBot2',               'สนามแผ่นรองเมาส์ mBot2',     2)
) as c (robot_type, item, ord)
join public.robot_types rt on rt.name = c.robot_type
join public.kit_rules kr on kr.robot_type_id = rt.id and kr.item_id is null and kr.label = 'สนาม'
join public.items i on i.name = c.item
on conflict (rule_id, item_id) do nothing;
