-- =====================================================================
-- Stock Hub — ชุดอุปกรณ์ตามชนิดหุ่น แบบใหม่ (ยืนยันกับผู้ใช้ 8 ธ.ค. 2026)
-- รันหลัง 20261208150000_sync_schedule.sql แล้วรัน seed-robotics-kits.sql ซ้ำ
--
-- สิ่งที่เปลี่ยน
--  1. ชนิดหุ่น: แยก "ชื่อใน edu" + "รุ่น" (เช่น Code & Go + ใส่ถ่าน / ชาร์จ), ชุดสำรองตอนไปทดสอบ, รูปหุ่น
--     ชื่อที่แสดง (name) ระบบสร้างให้เองจากชื่อใน edu + รุ่น
--  2. อัตราคำนวณ: เพิ่มแบบ "จำนวนคงที่ต่อครั้ง" (fixed) และ "ใช้ตอน" (ทั้งสองแบบ / ไปทดสอบ / ให้โรงเรียน)
--  3. บรรทัดที่ "เลือกได้หลายแบบ" เช่น สนาม = ไวนิล หรือ แผ่นรองเมาส์ (ตาราง kit_rule_choices)
--  4. ฟังก์ชันให้แอดมินบันทึก/ลบบรรทัดในชุดแบบครบในครั้งเดียว
--  ตอนรันยังไม่มีสต็อก/ประวัติ จึงล้างกติกาเก่า (ข้อมูลตั้งต้น) แล้วใส่ใหม่จาก seed
-- =====================================================================

-- ---------- 1. ชนิดหุ่น ----------
alter table public.robot_types add column edu_name   text;
alter table public.robot_types add column variant    text;
alter table public.robot_types add column spare_sets integer not null default 2 check (spare_sets between 0 and 50);
alter table public.robot_types add column icon       text check (icon in ('code-and-go', 'botley', 'botzees', 'mbot2'));

update public.robot_types set edu_name = name;
update public.robot_types set variant = 'ใส่ถ่าน' where name = 'Code & Go';
-- เรียงใหม่ให้มีที่ว่างสำหรับ Code & Go (ชาร์จ) ต่อจาก Code & Go (ใส่ถ่าน)
update public.robot_types set sort_order = case name
  when 'Code & Go' then 1 when 'Botley' then 3 when 'Botzees' then 4 when 'mBot2' then 5 else sort_order end;
update public.robot_types set icon = case name
  when 'Code & Go' then 'code-and-go' when 'Botley' then 'botley'
  when 'Botzees' then 'botzees' when 'mBot2' then 'mbot2' end;

alter table public.robot_types alter column edu_name set not null;
alter table public.robot_types add constraint robot_types_edu_name_check check (btrim(edu_name) <> '' and char_length(edu_name) <= 60);
alter table public.robot_types add constraint robot_types_variant_check check (variant is null or (btrim(variant) <> '' and char_length(variant) <= 40));
alter table public.robot_types add constraint robot_types_edu_variant_key unique nulls not distinct (edu_name, variant);

alter table public.robot_types drop column name;
alter table public.robot_types add column name text generated always as (
  case when variant is null then edu_name else edu_name || ' (' || variant || ')' end
) stored;

-- ---------- 2. อัตราคำนวณ ----------
-- เปลี่ยน basis เป็นข้อความ (เพิ่มค่า fixed ได้โดยไม่ติดข้อจำกัดของ enum)
alter table public.kit_rules drop constraint if exists kit_rules_check;
alter table public.kit_rules drop constraint if exists kit_rules_robot_type_id_item_id_basis_base_item_id_key;
alter table public.kit_rules alter column basis type text using basis::text;
drop type public.rate_basis;

alter table public.kit_rules alter column item_id drop not null;
alter table public.kit_rules add column label      text;                 -- ชื่อเรียกรวม เมื่อเลือกได้หลายแบบ เช่น "สนาม"
alter table public.kit_rules add column applies_to text not null default 'both';
alter table public.kit_rules add column sort_order integer not null default 0;

alter table public.kit_rules add constraint kit_rules_basis_check check (
  (basis = 'student' and base_item_id is null)
  or (basis = 'fixed' and base_item_id is null)
  or (basis = 'item' and base_item_id is not null and (item_id is null or base_item_id <> item_id))
);
alter table public.kit_rules add constraint kit_rules_applies_to_check check (applies_to in ('both', 'test', 'give'));
-- บรรทัดปกติมี item_id / บรรทัดเลือกได้หลายแบบมี label แทน (อย่างใดอย่างหนึ่ง)
alter table public.kit_rules add constraint kit_rules_item_or_label_check check (
  (item_id is not null and label is null)
  or (item_id is null and label is not null and btrim(label) <> '' and char_length(label) <= 60)
);
alter table public.kit_rules add constraint kit_rules_unique_line
  unique nulls not distinct (robot_type_id, item_id, label, basis, base_item_id, applies_to);

create table public.kit_rule_choices (     -- แบบที่ใช้แทนกันได้ ของบรรทัดที่เลือกได้หลายแบบ
  rule_id    uuid not null references public.kit_rules (id) on delete cascade,
  item_id    uuid not null references public.items (id) on delete cascade,
  sort_order integer not null default 0,
  primary key (rule_id, item_id)
);
create index kit_rule_choices_item_idx on public.kit_rule_choices (item_id);

alter table public.kit_rule_choices enable row level security;
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.kit_rule_choices for select to authenticated using ((select public.is_active_user()));
grant select on public.kit_rule_choices to authenticated;
grant all on public.kit_rule_choices to service_role;
revoke all on public.kit_rule_choices from anon;

-- ล้างกติกาตั้งต้นแบบเก่า (ยังไม่มีสต็อก/ประวัติ) แล้วเปลี่ยนชื่ออุปกรณ์ให้ตรงแบบใหม่ — seed จะใส่ของใหม่ให้
delete from public.kit_rules;
update public.items set name = 'หุ่น Code & Go (ใส่ถ่าน)' where name = 'หุ่น Code & Go';
update public.items set name = 'สนามไวนิล Code & Go'     where name = 'สนาม Code & Go';
update public.items set name = 'สนามไวนิล Botley'        where name = 'สนาม Botley';
update public.items set name = 'สนามไวนิล Botzees'       where name = 'สนาม Botzees';
update public.items set name = 'สนามไวนิล mBot2'         where name = 'สนาม mBot2';
update public.items set name = 'สายชาร์จหุ่น Botzees'    where name = 'สายชาร์จ Botzees';
update public.items set name = 'สายชาร์จหุ่น mBot2'      where name = 'สายชาร์จ mBot2';

-- ชื่อ/หน่วย ต้องไม่ว่าง (กันบันทึกช่องว่าง)
alter table public.items add constraint items_name_check check (btrim(name) <> '' and char_length(name) <= 80);
alter table public.items add constraint items_unit_check check (btrim(unit) <> '' and char_length(unit) <= 20);

-- แอดมินแก้บรรทัดในชุดผ่านฟังก์ชันด้านล่างเท่านั้น (บันทึกบรรทัด + แบบที่เลือกได้ ให้ครบในครั้งเดียว)
drop policy if exists "แอดมินเพิ่ม" on public.kit_rules;
drop policy if exists "แอดมินแก้"   on public.kit_rules;
drop policy if exists "แอดมินลบ"    on public.kit_rules;
revoke insert, update, delete on public.kit_rules from authenticated;

-- ---------- 3. ฟังก์ชันของแอดมิน ----------
-- บันทึกบรรทัดในชุด (เพิ่มเมื่อ p_id เป็น null / แก้เมื่อมี p_id)
-- p_items: อุปกรณ์ 1 รายการ = บรรทัดปกติ / 2 รายการขึ้นไป = เลือกได้หลายแบบ (ต้องมี p_label)
create or replace function public.admin_save_kit_rule(
  p_id uuid, p_robot_type_id uuid, p_items uuid[], p_label text,
  p_basis text, p_base_item_id uuid, p_qty numeric, p_per numeric, p_applies_to text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_items uuid[];
  v_label text;
  v_units int;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมินเท่านั้น' using errcode = '42501'; end if;

  select array_agg(distinct x) into v_items from unnest(coalesce(p_items, '{}')) x where x is not null;
  if v_items is null then raise exception 'เลือกอุปกรณ์อย่างน้อย 1 รายการ' using errcode = '22023'; end if;
  if (select count(*) from public.items where id = any (v_items)) <> cardinality(v_items) then
    raise exception 'ไม่พบอุปกรณ์ที่เลือก' using errcode = '22023';
  end if;
  if cardinality(v_items) > 1 then
    v_label := nullif(btrim(coalesce(p_label, '')), '');
    if v_label is null then raise exception 'ตั้งชื่อเรียกรวม เช่น "สนาม"' using errcode = '22023'; end if;
    select count(distinct unit) into v_units from public.items where id = any (v_items);
    if v_units > 1 then raise exception 'ทุกแบบต้องใช้หน่วยนับเดียวกัน' using errcode = '22023'; end if;
  end if;
  if p_basis = 'item' then
    if p_base_item_id = any (v_items) then raise exception 'คิดจากรายการตัวเองไม่ได้' using errcode = '22023'; end if;
    -- รายการฐานต้องเป็นบรรทัดปกติที่อยู่ในชุดเดียวกัน (และไม่ใช่บรรทัดที่กำลังแก้)
    if not exists (select 1 from public.kit_rules r where r.robot_type_id = p_robot_type_id
                   and r.item_id = p_base_item_id and r.id is distinct from p_id) then
      raise exception 'รายการที่ใช้คิดต้องอยู่ในชุดนี้ก่อน' using errcode = '22023';
    end if;
  else
    p_base_item_id := null;
  end if;

  if p_id is null then
    insert into public.kit_rules (robot_type_id, item_id, label, basis, base_item_id, qty, per, applies_to, sort_order)
    values (p_robot_type_id,
            case when cardinality(v_items) = 1 then v_items[1] end,
            v_label, p_basis, p_base_item_id, p_qty, coalesce(p_per, 1), coalesce(p_applies_to, 'both'),
            coalesce((select max(sort_order) + 1 from public.kit_rules where robot_type_id = p_robot_type_id), 0))
    returning id into v_id;
  else
    update public.kit_rules set
      item_id = case when cardinality(v_items) = 1 then v_items[1] end,
      label = v_label, basis = p_basis, base_item_id = p_base_item_id,
      qty = p_qty, per = coalesce(p_per, 1), applies_to = coalesce(p_applies_to, 'both')
    where id = p_id and robot_type_id = p_robot_type_id
    returning id into v_id;
    if v_id is null then raise exception 'ไม่พบบรรทัดนี้ (อาจถูกลบไปแล้ว)' using errcode = 'P0002'; end if;
    delete from public.kit_rule_choices where rule_id = v_id;
  end if;

  if cardinality(v_items) > 1 then
    insert into public.kit_rule_choices (rule_id, item_id, sort_order)
    select v_id, x, o::int from unnest(v_items) with ordinality as t(x, o);
  end if;

  -- กันคิดวน: ก คิดจาก ข และ ข คิดจาก ก (ภายในชุดเดียวกัน)
  if exists (
    with recursive walk(item_id, depth) as (
      select r.base_item_id, 1 from public.kit_rules r where r.id = v_id and r.base_item_id is not null
      union all
      select r.base_item_id, w.depth + 1 from walk w
      join public.kit_rules r on r.robot_type_id = p_robot_type_id and r.item_id = w.item_id and r.base_item_id is not null
      where w.depth < 20
    )
    select 1 from walk where item_id = any (v_items)
  ) then
    raise exception 'ตั้งแบบนี้จะคิดวนกันไม่จบ' using errcode = '22023';
  end if;

  return v_id;
end $$;

-- ลบบรรทัดในชุด พร้อมบรรทัดที่คิดต่อจากรายการนี้ (ในชุดเดียวกัน) — คืนจำนวนบรรทัดที่ลบ
create or replace function public.admin_delete_kit_rule(p_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rt uuid;
  v_n int;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมินเท่านั้น' using errcode = '42501'; end if;
  select robot_type_id into v_rt from public.kit_rules where id = p_id;
  if v_rt is null then return 0; end if;
  with recursive doomed(id, item_id) as (
    select id, item_id from public.kit_rules where id = p_id
    union
    select r.id, r.item_id from doomed d
    join public.kit_rules r on r.robot_type_id = v_rt and d.item_id is not null and r.base_item_id = d.item_id
  ), del as (
    delete from public.kit_rules where id in (select id from doomed) returning 1
  )
  select count(*) into v_n from del;
  return v_n;
end $$;

revoke all on function public.admin_save_kit_rule(uuid, uuid, uuid[], text, text, uuid, numeric, numeric, text) from public, anon;
revoke all on function public.admin_delete_kit_rule(uuid) from public, anon;
grant execute on function public.admin_save_kit_rule(uuid, uuid, uuid[], text, text, uuid, numeric, numeric, text) to authenticated;
grant execute on function public.admin_delete_kit_rule(uuid) to authenticated;
