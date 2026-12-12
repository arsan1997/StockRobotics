-- =====================================================================
-- v2 ปรับความปลอดภัยตามรายงาน security-auditor (12 ธ.ค. 2026) — รันซ้ำได้
-- =====================================================================

-- 1) ตารางเดิมของ v1: ถอนสิทธิ์ที่ค้างจากค่าตั้งต้น (TRUNCATE/REFERENCES/TRIGGER/MAINTAIN) เหลืออ่านอย่างเดียว
revoke truncate, references, trigger, maintain on
  public.profiles, public.profile_offices, public.offices, public.schools, public.classrooms,
  public.sync_runs, public.robot_types
from authenticated, anon;

-- 2) robot_types ใช้แค่ตอนดึงข้อมูล edu — หน้าเว็บ v2 ไม่แก้ตารางนี้แล้ว
revoke insert, update, delete on public.robot_types from authenticated;
drop policy if exists "แอดมินเพิ่ม" on public.robot_types;
drop policy if exists "แอดมินแก้" on public.robot_types;

-- 3) จำกัดขนาดข้อมูลรอบไปทดสอบ
alter table public.trips drop constraint if exists trips_size_chk;
alter table public.trips add constraint trips_size_chk
  check (cardinality(classes) <= 60 and length(array_to_string(classes, ',')) <= 2000 and kids <= 10000);

-- 4) ไอคอนของ items ต้องเป็นชื่อสั้นๆ ตัวอักษรเท่านั้น
alter table public.items drop constraint if exists items_icon_chk;
alter table public.items add constraint items_icon_chk check (icon ~ '^[a-z]{1,12}$');

-- 5) ของที่ลบแล้ว (active = false) ใช้บันทึกไม่ได้
create or replace function public._check_lines(p_lines jsonb, p_group text default null) returns void
language plpgsql stable security definer set search_path = '' as $$
declare bad int;
begin
  select count(*) into bad from public._lines(p_lines) l
  left join public.items i on i.id = l.item_id
  where i.id is null or not i.active or l.qty is null or l.qty < 0 or l.qty > 100000
     or (p_group is not null and i.group_key <> p_group);
  if bad > 0 then perform public._fail('มีรายการของที่ไม่ถูกต้อง (หรือถูกลบไปแล้ว) กรุณาโหลดหน้าใหม่'); end if;
  select count(*) - count(distinct item_id) into bad from public._lines(p_lines);
  if bad > 0 then perform public._fail('มีของซ้ำในรายการ'); end if;
end $$;

-- 6) kit_line_save: ตรวจแบบหุ่นกับกลุ่มจริงของบรรทัด · mode ว่าง · หมายเหตุไม่เกิน 120
create or replace function public.kit_line_save(p_id uuid, p_group text, p_name text, p_unit text, p_mode text, p_per integer,
                                     p_for_code text default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text := trim(coalesce(p_name, '')); v_unit text := trim(coalesce(p_unit, ''));
        v_note text := nullif(left(trim(coalesce(p_note, '')), 120), ''); v_group text := p_group; k public.kit_lines;
begin
  perform public._me();
  if not public.is_admin() then perform public._fail('เฉพาะแอดมิน'); end if;
  if v_name = '' or length(v_name) > 60 then perform public._fail('กรุณาใส่ชื่ออุปกรณ์ (ไม่เกิน 60 ตัวอักษร)'); end if;
  if v_unit = '' then v_unit := 'ชิ้น'; end if;
  if length(v_unit) > 12 then perform public._fail('หน่วยยาวเกินไป'); end if;
  if p_mode is null or p_mode not in ('robot', 'trip') then perform public._fail('เลือกแบบคิดจำนวน'); end if;
  if p_per is null or p_per < 1 or p_per > 999 then perform public._fail('จำนวนต้องอยู่ระหว่าง 1–999'); end if;

  if p_id is not null then
    select * into k from public.kit_lines where id = p_id and active for update;
    if k.id is null then perform public._fail('ไม่พบอุปกรณ์นี้'); end if;
    v_group := k.group_key;
  end if;
  if p_for_code is not null and not exists (select 1 from public.items where code = p_for_code and is_robot and group_key = v_group) then
    perform public._fail('เลือกแบบหุ่นให้ถูกต้อง');
  end if;

  if p_id is null then
    if not exists (select 1 from public.robot_groups where key = v_group) then perform public._fail('ไม่พบชนิดหุ่น'); end if;
    if exists (select 1 from public.items where group_key = v_group and active and name = v_name) then
      perform public._fail('มีอุปกรณ์ชื่อนี้อยู่แล้ว');
    end if;
    insert into public.kit_lines (group_key, name, unit, mode, per, for_code, note, sort)
    values (v_group, v_name, v_unit, p_mode, p_per, p_for_code, v_note,
            coalesce((select max(sort) + 1 from public.kit_lines where group_key = v_group), 1))
    returning id into v_id;
    insert into public.items (group_key, kit_line_id, name, unit, icon, sort)
    values (v_group, v_id, v_name, v_unit, 'box', coalesce((select max(sort) + 1 from public.items where group_key = v_group), 1));
    return v_id;
  end if;

  if exists (select 1 from public.items where group_key = k.group_key and active and name = v_name
             and kit_line_id is distinct from k.id) then
    perform public._fail('มีอุปกรณ์ชื่อนี้อยู่แล้ว');
  end if;
  update public.kit_lines set name = v_name, unit = v_unit, mode = p_mode, per = p_per, for_code = p_for_code, note = v_note
  where id = k.id;
  if (select count(*) from public.items where kit_line_id = k.id) = 1 then
    update public.items set name = v_name, unit = v_unit where kit_line_id = k.id;
  else
    update public.items set unit = v_unit where kit_line_id = k.id;
  end if;
  return k.id;
end $$;

-- สิทธิ์เรียกฟังก์ชันที่สร้างใหม่ (create or replace คงสิทธิ์เดิมไว้ แต่ย้ำอีกครั้ง)
revoke all on function public._check_lines(jsonb, text) from public, anon, authenticated;
revoke all on function public.kit_line_save(uuid, text, text, text, text, integer, text, text) from public, anon;
grant execute on function public.kit_line_save(uuid, text, text, text, text, integer, text, text) to authenticated;
