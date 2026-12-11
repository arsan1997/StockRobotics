-- =====================================================================
-- Stock Hub — เสริมความปลอดภัย/ความถูกต้อง ตามผลตรวจ security-auditor (9 ธ.ค. 2026)
--  M4: ผลตรวจนับที่ส่งช้า (ออฟไลน์) ห้ามทับตัวเลขที่เปลี่ยนไปหลังเวลานับ → p_counted_at
--  L6: กันส่งซ้ำพร้อมกัน (client_ref) ด้วย advisory lock
--  L7: ล็อกแถวสต็อกเรียงตาม item_id เสมอ กัน deadlock
--  L8: trip_save ตรวจขนาด plan / ห้องต้องเป็นของโรงเรียนนั้น
-- ฟังก์ชันเดิมถูกแทนที่ (หน้าเว็บเดิมยังเรียกได้ เพราะพารามิเตอร์ใหม่มีค่าเริ่มต้น)
-- =====================================================================

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------- ตรวจนับ ----------
drop function if exists public.submit_stock_count(text, jsonb, text, uuid);
create or replace function public.submit_stock_count(
  p_office_id text, p_lines jsonb, p_note text default null, p_client_ref uuid default null,
  p_counted_at timestamptz default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_count_id uuid;
  v_move_id bigint;
  v_line jsonb;
  v_item uuid;
  v_total int;
  v_broken int;
  v_sys_good int;
  v_sys_broken int;
  v_seen uuid[] := '{}';
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.can_edit_office(p_office_id) then
    raise exception 'ไม่มีสิทธิ์บันทึกของสำนักงานนี้' using errcode = '42501';
  end if;
  if not exists (select 1 from public.offices where id = p_office_id and active) then
    raise exception 'ไม่พบสำนักงานนี้' using errcode = 'P0002';
  end if;

  -- ส่งซ้ำด้วยเลขอ้างอิงเดิม = บันทึกไปแล้ว คืนรายการเดิม (ไม่ปรับตัวเลขซ้ำ)
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtext(p_client_ref::text));
    select id into v_count_id from public.stock_counts where client_ref = p_client_ref;
    if v_count_id is not null then return v_count_id; end if;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'ยังไม่ได้กรอกตัวเลขที่นับ' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 500 then
    raise exception 'รายการมากเกินไป' using errcode = '22023';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'เหตุผลยาวเกิน 500 ตัวอักษร' using errcode = '22023';
  end if;

  insert into public.stock_counts (office_id, note, created_by, client_ref)
  values (p_office_id, v_note, auth.uid(), p_client_ref)
  returning id into v_count_id;

  insert into public.movements (kind, to_office_id, note, created_by, stock_count_id)
  values ('count', p_office_id, v_note, auth.uid(), v_count_id)
  returning id into v_move_id;

  for v_line in select e from jsonb_array_elements(p_lines) e order by (e ->> 'item_id') loop
    begin
      v_item := (v_line ->> 'item_id')::uuid;
      v_total := (v_line ->> 'total')::int;
      v_broken := (v_line ->> 'broken')::int;
    exception when others then
      raise exception 'ตัวเลขที่นับไม่ถูกต้อง' using errcode = '22023';
    end;
    if v_item is null or v_total is null or v_broken is null
       or v_total < 0 or v_broken < 0 or v_broken > v_total or v_total > 1000000 then
      raise exception 'ตัวเลขที่นับไม่ถูกต้อง (เสียต้องไม่มากกว่าทั้งหมด)' using errcode = '22023';
    end if;
    if v_item = any (v_seen) then
      raise exception 'มีรายการซ้ำในผลตรวจนับ' using errcode = '22023';
    end if;
    v_seen := v_seen || v_item;
    if not exists (select 1 from public.items where id = v_item and active) then
      raise exception 'ไม่พบรายการอุปกรณ์ (อาจถูกซ่อนไปแล้ว) — โหลดหน้าใหม่แล้วนับอีกครั้ง' using errcode = '22023';
    end if;

    insert into public.office_stock (office_id, item_id) values (p_office_id, v_item)
    on conflict (office_id, item_id) do nothing;
    select good, broken into v_sys_good, v_sys_broken
    from public.office_stock where office_id = p_office_id and item_id = v_item for update;
    -- นับไว้ก่อนแล้วส่งช้า แต่ตัวเลขในระบบเปลี่ยนหลังเวลานับ (เช่น มีของออกไปทดสอบ) → ไม่ทับ ให้นับใหม่
    if p_counted_at is not null and exists (select 1 from public.office_stock
        where office_id = p_office_id and item_id = v_item and updated_at > p_counted_at) then
      raise exception 'ตัวเลขในระบบเปลี่ยนหลังจากเวลาที่นับ — กรุณาตรวจนับรายการนี้ใหม่' using errcode = '40001';
    end if;

    update public.office_stock
    set good = v_total - v_broken, broken = v_broken, updated_at = now()
    where office_id = p_office_id and item_id = v_item;

    insert into public.stock_count_lines (count_id, item_id, system_total, system_broken, counted_total, counted_broken)
    values (v_count_id, v_item, v_sys_good + v_sys_broken, v_sys_broken, v_total, v_broken);

    if v_total <> v_sys_good + v_sys_broken or v_broken <> v_sys_broken then
      insert into public.movement_lines (movement_id, item_id, qty, broken_qty)
      values (v_move_id, v_item, v_total - (v_sys_good + v_sys_broken), v_broken - v_sys_broken);
    end if;
  end loop;

  return v_count_id;
end $$;

revoke all on function public.submit_stock_count(text, jsonb, text, uuid, timestamptz) from public, anon;
grant execute on function public.submit_stock_count(text, jsonb, text, uuid, timestamptz) to authenticated;

-- ---------- รายการย้ายของ: เรียงตาม item_id เสมอ ----------
create or replace function public._parse_move_lines(p_lines jsonb)
returns table (item_id uuid, qty int)
language plpgsql immutable set search_path = '' as $$
declare
  v_line jsonb;
  v_item uuid;
  v_qty int;
  v_seen uuid[] := '{}';
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'ยังไม่ได้ใส่จำนวนของ' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 200 then
    raise exception 'รายการมากเกินไป' using errcode = '22023';
  end if;
  for v_line in select e from jsonb_array_elements(p_lines) e order by (e ->> 'item_id') loop
    begin
      v_item := (v_line ->> 'item_id')::uuid;
      v_qty := (v_line ->> 'qty')::int;
    exception when others then
      raise exception 'จำนวนไม่ถูกต้อง' using errcode = '22023';
    end;
    if v_item is null or v_qty is null or v_qty <= 0 or v_qty > 100000 then
      raise exception 'จำนวนต้องเป็นจำนวนเต็มมากกว่า 0' using errcode = '22023';
    end if;
    if v_item = any (v_seen) then
      raise exception 'มีรายการซ้ำ' using errcode = '22023';
    end if;
    v_seen := v_seen || v_item;
    item_id := v_item; qty := v_qty;
    return next;
  end loop;
end $$;

create or replace function public.move_transfer(
  p_from_office_id text, p_to_office_id text, p_lines jsonb, p_note text default null, p_client_ref uuid default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  r record;
begin
  perform public._check_move(p_from_office_id, p_note);
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtext(p_client_ref::text));
    select id into v_id from public.movements where client_ref = p_client_ref;
    if v_id is not null then return v_id; end if;
  end if;
  if p_to_office_id is null or p_to_office_id = p_from_office_id then
    raise exception 'สำนักงานปลายทางต้องเป็นคนละแห่งกับต้นทาง' using errcode = '22023';
  end if;
  if not exists (select 1 from public.offices where id = p_to_office_id and active) then
    raise exception 'ไม่พบสำนักงานปลายทาง' using errcode = 'P0002';
  end if;

  insert into public.movements (kind, from_office_id, to_office_id, note, created_by, client_ref)
  values ('transfer', p_from_office_id, p_to_office_id, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), p_client_ref)
  returning id into v_id;

  for r in select * from public._parse_move_lines(p_lines) loop
    if not exists (select 1 from public.items where id = r.item_id and active) then
      raise exception 'ไม่พบรายการอุปกรณ์ (อาจถูกซ่อนไปแล้ว)' using errcode = '22023';
    end if;
    perform public._take_good(p_from_office_id, r.item_id, r.qty);
    insert into public.office_stock (office_id, item_id, good) values (p_to_office_id, r.item_id, r.qty)
    on conflict (office_id, item_id) do update set good = public.office_stock.good + excluded.good, updated_at = now();
    insert into public.movement_lines (movement_id, item_id, qty) values (v_id, r.item_id, r.qty);
  end loop;
  return v_id;
end $$;

create or replace function public.move_give_school(
  p_from_office_id text, p_school_id uuid, p_lines jsonb, p_note text default null, p_client_ref uuid default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  r record;
begin
  perform public._check_move(p_from_office_id, p_note);
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtext(p_client_ref::text));
    select id into v_id from public.movements where client_ref = p_client_ref;
    if v_id is not null then return v_id; end if;
  end if;
  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'ไม่พบโรงเรียนนี้' using errcode = 'P0002';
  end if;

  insert into public.movements (kind, from_office_id, school_id, note, created_by, client_ref)
  values ('give_school', p_from_office_id, p_school_id, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), p_client_ref)
  returning id into v_id;

  for r in select * from public._parse_move_lines(p_lines) loop
    if not exists (select 1 from public.items where id = r.item_id and active) then
      raise exception 'ไม่พบรายการอุปกรณ์ (อาจถูกซ่อนไปแล้ว)' using errcode = '22023';
    end if;
    perform public._take_good(p_from_office_id, r.item_id, r.qty);
    insert into public.school_stock (school_id, item_id, qty) values (p_school_id, r.item_id, r.qty)
    on conflict (school_id, item_id) do update set qty = public.school_stock.qty + excluded.qty, updated_at = now();
    insert into public.movement_lines (movement_id, item_id, qty) values (v_id, r.item_id, r.qty);
  end loop;
  return v_id;
end $$;

create or replace function public.move_replace_broken(
  p_from_office_id text, p_school_id uuid, p_item_id uuid, p_qty int, p_broken_action text,
  p_note text default null, p_client_ref uuid default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
begin
  perform public._check_move(p_from_office_id, p_note);
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtext(p_client_ref::text));
    select id into v_id from public.movements where client_ref = p_client_ref;
    if v_id is not null then return v_id; end if;
  end if;
  if p_qty is null or p_qty <= 0 or p_qty > 100000 then
    raise exception 'จำนวนต้องเป็นจำนวนเต็มมากกว่า 0' using errcode = '22023';
  end if;
  if p_broken_action not in ('repair', 'discard') then
    raise exception 'เลือกว่าตัวที่เสียทำอย่างไร' using errcode = '22023';
  end if;
  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'ไม่พบโรงเรียนนี้' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.items where id = p_item_id and active and kind = 'loan') then
    raise exception 'เปลี่ยนได้เฉพาะของชนิด "ยืมแล้วกลับ"' using errcode = '22023';
  end if;
  -- ไม่บังคับว่าโรงเรียนต้องมีของในระบบก่อน: ของที่ให้โรงเรียนก่อนมีเว็บคลังยังไม่ได้ย้ายข้อมูลเข้ามา
  -- (จำนวนของโรงเรียนไม่เปลี่ยนอยู่แล้ว เพราะเอาของใหม่ไปแทนตัวเสีย)

  insert into public.movements (kind, from_office_id, school_id, note, created_by, client_ref)
  values ('replace_broken', p_from_office_id, p_school_id, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), p_client_ref)
  returning id into v_id;

  perform public._take_good(p_from_office_id, p_item_id, p_qty);
  if p_broken_action = 'repair' then
    update public.office_stock set broken = broken + p_qty, updated_at = now()
    where office_id = p_from_office_id and item_id = p_item_id;
    insert into public.movement_lines (movement_id, item_id, qty, broken_qty) values (v_id, p_item_id, p_qty, p_qty);
  else
    insert into public.movement_lines (movement_id, item_id, qty, lost_qty) values (v_id, p_item_id, p_qty, p_qty);
  end if;
  return v_id;
end $$;

create or replace function public.trip_save(
  p_id uuid, p_office_id text, p_school_id uuid, p_scheduled_date date, p_expected_return_date date,
  p_mode text, p_classroom_ids uuid[], p_student_basis int, p_plan jsonb, p_items jsonb,
  p_note text default null, p_client_ref uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_status public.trip_status;
  v_old_office text;
begin
  perform public._check_move(p_office_id, p_note);
  if pg_column_size(p_plan) > 65536 or cardinality(coalesce(p_classroom_ids, '{}')) > 200 then
    raise exception 'ข้อมูลใหญ่เกินไป' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_classroom_ids, '{}')) c
             where not exists (select 1 from public.classrooms r where r.id = c and r.school_id = p_school_id)) then
    raise exception 'ห้องที่เลือกไม่ใช่ของโรงเรียนนี้' using errcode = '22023';
  end if;
  if p_id is null and p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtext(p_client_ref::text));
    select id into v_id from public.test_trips where client_ref = p_client_ref;
    if v_id is not null then return v_id; end if;
  end if;
  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'ไม่พบโรงเรียนนี้' using errcode = 'P0002';
  end if;
  if p_scheduled_date is null then raise exception 'เลือกวันที่ไปทดสอบ' using errcode = '22023'; end if;
  if p_expected_return_date is not null and p_expected_return_date < p_scheduled_date then
    raise exception 'วันที่ควรกลับต้องไม่ก่อนวันไปทดสอบ' using errcode = '22023';
  end if;
  if coalesce(p_mode, 'largest_room') not in ('largest_room', 'all_rooms') then
    raise exception 'วิธีคำนวณไม่ถูกต้อง' using errcode = '22023';
  end if;
  if coalesce(p_student_basis, 0) < 0 or coalesce(p_student_basis, 0) > 100000 then
    raise exception 'จำนวนเด็กไม่ถูกต้อง' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.test_trips (school_id, office_id, scheduled_date, expected_return_date, mode, classroom_ids,
      student_basis, plan, note, created_by, client_ref)
    values (p_school_id, p_office_id, p_scheduled_date, p_expected_return_date, coalesce(p_mode, 'largest_room'),
      coalesce(p_classroom_ids, '{}'), coalesce(p_student_basis, 0), coalesce(p_plan, '{}'::jsonb),
      nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), p_client_ref)
    returning id into v_id;
  else
    select status, office_id into v_status, v_old_office from public.test_trips where id = p_id for update;
    if v_status is null then raise exception 'ไม่พบนัดนี้' using errcode = 'P0002'; end if;
    if v_status <> 'scheduled' then raise exception 'แก้ได้เฉพาะนัดที่ยังไม่ออกเดินทาง' using errcode = '22023'; end if;
    if not public.can_edit_office(v_old_office) then
      raise exception 'ไม่มีสิทธิ์แก้นัดของสำนักงานนี้' using errcode = '42501';
    end if;
    update public.test_trips set school_id = p_school_id, office_id = p_office_id, scheduled_date = p_scheduled_date,
      expected_return_date = p_expected_return_date, mode = coalesce(p_mode, 'largest_room'),
      classroom_ids = coalesce(p_classroom_ids, '{}'), student_basis = coalesce(p_student_basis, 0),
      plan = coalesce(p_plan, '{}'::jsonb), note = nullif(btrim(coalesce(p_note, '')), '')
    where id = p_id returning id into v_id;
    delete from public.test_trip_items where trip_id = v_id;
  end if;

  insert into public.test_trip_items (trip_id, item_id, needed, school_has, planned)
  select v_id, t.item_id, t.needed, t.school_has, t.planned from public._parse_trip_items(p_items) t;
  if exists (select 1 from public.test_trip_items ti left join public.items i on i.id = ti.item_id
             where ti.trip_id = v_id and (i.id is null or not i.active)) then
    raise exception 'มีรายการอุปกรณ์ที่ถูกซ่อนไปแล้ว — โหลดหน้าใหม่แล้วคำนวณอีกครั้ง' using errcode = '22023';
  end if;
  return v_id;
end $$;
