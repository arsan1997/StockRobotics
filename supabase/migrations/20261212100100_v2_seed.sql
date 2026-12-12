-- =====================================================================
-- สต็อกหุ่นยนต์ v2 — ข้อมูลตั้งต้น: ชนิดหุ่น 4 กลุ่ม + ชุดอุปกรณ์ (ตามที่ผู้ใช้ยืนยัน 11–12 ธ.ค. 2026)
-- รันหลัง 20261212100000_v2_schema.sql (รันซ้ำได้ — ข้ามของที่มีแล้ว)
-- =====================================================================
insert into public.robot_groups (key, name, img, spare, sort) values
  ('cg',      'Code & Go', 'code-and-go.svg', 2, 1),
  ('botley',  'Botley',    'botley.svg',      2, 2),
  ('botzees', 'Botzees',   'botzees.svg',     2, 3),
  ('mbot2',   'mBot2',     'mbot2.svg',       2, 4)
on conflict (key) do nothing;

-- หุ่น (ไม่อยู่ในชุดอุปกรณ์ — หุ่น 1 ตัวต่อเด็ก 1 คน)
insert into public.items (code, group_key, name, unit, icon, is_robot, sort) values
  ('cg_bat',  'cg',      'หุ่นแบบใส่ถ่าน', 'ตัว', 'robot', true, 1),
  ('cg_chg',  'cg',      'หุ่นแบบชาร์จ',   'ตัว', 'robot', true, 2),
  ('botley',  'botley',  'หุ่น Botley',    'ตัว', 'robot', true, 1),
  ('botzees', 'botzees', 'หุ่น Botzees',   'ตัว', 'robot', true, 1),
  ('mbot2',   'mbot2',   'หุ่น mBot2',     'ตัว', 'robot', true, 1)
on conflict (code) do nothing;

-- ชุดอุปกรณ์: (กลุ่ม, รหัส, ชื่อ, หน่วย, ไอคอน, แบบคิด, จำนวน, ใช้กับหุ่นแบบ, ลำดับ)
do $$
declare
  r record; v_line uuid;
begin
  for r in select * from (values
    ('cg',      'cg_field',          'สนาม',             'แผ่น',   'field',   'robot', 1,  null,     1),
    ('cg',      'cg_cable',          'สาย USB Type-C',   'เส้น',   'cable',   'robot', 1,  'cg_chg', 2),
    ('cg',      'cg_batt',           'ถ่านสำรอง',        'ก้อน',   'battery', 'trip',  12, 'cg_bat', 3),
    ('cg',      'cg_charger',        'ที่ชาร์จถ่าน',     'อัน',    'charger', 'trip',  1,  'cg_bat', 4),
    ('botley',  'botley_remote',     'รีโมท',            'ชิ้น',   'remote',  'robot', 1,  null,     1),
    ('botley',  'botley_field',      'สนาม',             'แผ่น',   'field',   'robot', 1,  null,     2),
    ('botzees', 'botzees_cable',     'สายชาร์จหุ่น',     'เส้น',   'cable',   'robot', 1,  null,     1),
    ('botzees', 'botzees_tab',       'แท็บเล็ต',         'เครื่อง', 'tablet', 'robot', 1,  null,     2),
    ('botzees', 'botzees_tabcable',  'สายชาร์จแท็บเล็ต', 'เส้น',   'cable',   'robot', 1,  null,     3),
    ('botzees', 'botzees_field',     'สนาม',             'แผ่น',   'field',   'robot', 1,  null,     4),
    ('mbot2',   'mbot2_cable',       'สายชาร์จหุ่น',     'เส้น',   'cable',   'robot', 1,  null,     1),
    ('mbot2',   'mbot2_tab',         'แท็บเล็ต',         'เครื่อง', 'tablet', 'robot', 1,  null,     2),
    ('mbot2',   'mbot2_tabcable',    'สายชาร์จแท็บเล็ต', 'เส้น',   'cable',   'robot', 1,  null,     3),
    ('mbot2',   'mbot2_field',       'สนาม',             'แผ่น',   'field',   'robot', 1,  null,     4)
  ) as t(grp, code, name, unit, icon, mode, per, for_code, sort)
  loop
    if exists (select 1 from public.items where code = r.code or code = r.code || '_v') then continue; end if;
    insert into public.kit_lines (group_key, name, unit, icon, mode, per, for_code, sort)
    values (r.grp, r.name, r.unit, r.icon, r.mode, r.per, r.for_code, r.sort) returning id into v_line;
    if r.icon = 'field' then
      insert into public.items (code, group_key, kit_line_id, name, unit, icon, variant, sort) values
        (r.code || '_v', r.grp, v_line, 'สนามไวนิล',       r.unit, 'field', 1, 10 + r.sort * 2),
        (r.code || '_m', r.grp, v_line, 'สนามแผ่นรองเมาส์', r.unit, 'field', 2, 11 + r.sort * 2);
    else
      insert into public.items (code, group_key, kit_line_id, name, unit, icon, sort)
      values (r.code, r.grp, v_line, r.name, r.unit, r.icon, 10 + r.sort * 2);
    end if;
  end loop;
end $$;
