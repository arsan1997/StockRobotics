-- =====================================================================
-- Stock Hub — ไปทดสอบ: นัด → ออกเดินทาง (ตัดสต็อกเป็น "ไปทดสอบอยู่") → หุ่นกลับครบ (บวกคืนเข้าสำนักงาน)
-- หน้าเว็บคำนวณ "ต้องพาไป" จากชุดอุปกรณ์ (src/lib/kitCalc.ts) แล้วส่งมาเป็นรายการ
-- ฐานข้อมูลเก็บผลคำนวณ (plan) ไว้ดูย้อนหลัง และตรวจสต็อกตอนออกเดินทาง/กลับจริง
-- =====================================================================

alter table public.test_trips add column plan       jsonb not null default '{}'::jsonb;   -- ชนิดหุ่น, ชุดสำรอง, ห้องที่ใช้คิด ฯลฯ
alter table public.test_trips add column client_ref uuid unique;
alter table public.test_trips add column cancelled_by uuid references public.profiles (id);
alter table public.test_trips add column cancelled_at timestamptz;
alter table public.test_trips add constraint test_trips_note_check check (note is null or char_length(note) <= 500);
alter table public.test_trips add constraint test_trips_return_date_check
  check (expected_return_date is null or expected_return_date >= scheduled_date);

-- ตัวช่วยภายใน: ตรวจรายการแผน [{item_id, needed, school_has, planned}]
create or replace function public._parse_trip_items(p_items jsonb)
returns table (item_id uuid, needed int, school_has int, planned int)
language plpgsql immutable set search_path = '' as $$
declare
  v jsonb;
  v_seen uuid[] := '{}';
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'รายการของที่จะพาไปไม่ถูกต้อง' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'รายการมากเกินไป' using errcode = '22023';
  end if;
  for v in select * from jsonb_array_elements(p_items) loop
    begin
      item_id := (v ->> 'item_id')::uuid;
      needed := coalesce((v ->> 'needed')::int, 0);
      school_has := coalesce((v ->> 'school_has')::int, 0);
      planned := coalesce((v ->> 'planned')::int, 0);
    exception when others then
      raise exception 'ตัวเลขไม่ถูกต้อง' using errcode = '22023';
    end;
    if item_id is null or needed < 0 or school_has < 0 or planned < 0
       or needed > 100000 or school_has > 100000 or planned > 100000 then
      raise exception 'ตัวเลขไม่ถูกต้อง' using errcode = '22023';
    end if;
    if item_id = any (v_seen) then raise exception 'มีรายการซ้ำ' using errcode = '22023'; end if;
    v_seen := v_seen || item_id;
    return next;
  end loop;
end $$;
revoke all on function public._parse_trip_items(jsonb) from public, anon, authenticated;

-- ---------- 1. นัดไปทดสอบ / แก้นัด (ก่อนออกเดินทาง) ----------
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
  if p_id is null and p_client_ref is not null then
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

-- ---------- 2. ออกเดินทาง: ตัดของที่พาไปจริงจากสำนักงาน → "ไปทดสอบอยู่" ----------
-- p_taken: [{item_id, qty}] (รายการที่ไม่อยู่ในแผนเพิ่มได้ เช่น ถ่านสำรอง)
create or replace function public.trip_depart(p_trip_id uuid, p_taken jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.test_trips;
  v_move bigint;
  r record;
  v_any boolean := false;
begin
  select * into v_trip from public.test_trips where id = p_trip_id for update;
  if v_trip.id is null then raise exception 'ไม่พบนัดนี้' using errcode = 'P0002'; end if;
  perform public._check_move(v_trip.office_id, null);
  if v_trip.status <> 'scheduled' then
    raise exception 'นัดนี้ออกเดินทางไปแล้ว หรือถูกยกเลิก' using errcode = '22023';
  end if;

  insert into public.movements (kind, from_office_id, school_id, trip_id, created_by)
  values ('test_out', v_trip.office_id, v_trip.school_id, v_trip.id, auth.uid())
  returning id into v_move;

  update public.test_trip_items set taken = 0 where trip_id = p_trip_id;
  for r in select * from public._parse_move_lines(p_taken) loop
    v_any := true;
    if not exists (select 1 from public.items where id = r.item_id and active) then
      raise exception 'ไม่พบรายการอุปกรณ์ (อาจถูกซ่อนไปแล้ว)' using errcode = '22023';
    end if;
    perform public._take_good(v_trip.office_id, r.item_id, r.qty);
    update public.office_stock set testing = testing + r.qty, updated_at = now()
    where office_id = v_trip.office_id and item_id = r.item_id;
    insert into public.test_trip_items (trip_id, item_id, taken) values (p_trip_id, r.item_id, r.qty)
    on conflict (trip_id, item_id) do update set taken = excluded.taken;
    insert into public.movement_lines (movement_id, item_id, qty) values (v_move, r.item_id, r.qty);
  end loop;
  if not v_any then raise exception 'ยังไม่ได้ใส่จำนวนที่พาไป' using errcode = '22023'; end if;

  update public.test_trips set status = 'out', out_by = auth.uid(), out_at = now() where id = p_trip_id;
  return v_move;
end $$;

-- ---------- 3. หุ่นกลับครบ: บวกของกลับเข้าสำนักงาน (ดี / เสีย / หาย) ----------
-- p_lines: [{item_id, good, broken, lost}] ต้องครบทุกรายการที่พาไป และ good+broken+lost = พาไป
create or replace function public.trip_return(p_trip_id uuid, p_lines jsonb, p_note text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.test_trips;
  v_move bigint;
  v jsonb;
  ti record;
  v_good int; v_broken int; v_lost int;
  v_found boolean;
begin
  select * into v_trip from public.test_trips where id = p_trip_id for update;
  if v_trip.id is null then raise exception 'ไม่พบนัดนี้' using errcode = 'P0002'; end if;
  perform public._check_move(v_trip.office_id, p_note);
  if v_trip.status <> 'out' then
    raise exception 'นัดนี้ยังไม่ออกเดินทาง หรือบันทึกกลับแล้ว' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'รายการของที่กลับไม่ถูกต้อง' using errcode = '22023';
  end if;

  insert into public.movements (kind, to_office_id, school_id, trip_id, note, created_by)
  values ('test_return', v_trip.office_id, v_trip.school_id, v_trip.id, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_move;

  for ti in select * from public.test_trip_items where trip_id = p_trip_id and coalesce(taken, 0) > 0 loop
    v_found := false;
    for v in select * from jsonb_array_elements(p_lines) loop
      if (v ->> 'item_id') = ti.item_id::text then
        begin
          v_good := coalesce((v ->> 'good')::int, 0);
          v_broken := coalesce((v ->> 'broken')::int, 0);
          v_lost := coalesce((v ->> 'lost')::int, 0);
        exception when others then
          raise exception 'ตัวเลขไม่ถูกต้อง' using errcode = '22023';
        end;
        v_found := true;
      end if;
    end loop;
    if not v_found then
      raise exception 'ยังไม่ได้กรอกของที่กลับครบทุกรายการ' using errcode = '22023';
    end if;
    if v_good < 0 or v_broken < 0 or v_lost < 0 or v_good + v_broken + v_lost <> ti.taken then
      raise exception 'ดี + เสีย + หาย ต้องเท่ากับที่พาไป (% ชิ้น)', ti.taken using errcode = '22023';
    end if;

    update public.office_stock
    set testing = testing - ti.taken, good = good + v_good, broken = broken + v_broken, updated_at = now()
    where office_id = v_trip.office_id and item_id = ti.item_id;
    update public.test_trip_items set returned_good = v_good, returned_broken = v_broken, lost = v_lost
    where trip_id = p_trip_id and item_id = ti.item_id;
    insert into public.movement_lines (movement_id, item_id, qty, broken_qty, lost_qty)
    values (v_move, ti.item_id, v_good + v_broken, v_broken, v_lost);
  end loop;

  update public.test_trips set status = 'returned', returned_by = auth.uid(), returned_at = now() where id = p_trip_id;
  return v_move;
end $$;

-- ---------- 4. ยกเลิกนัด (ก่อนออกเดินทางเท่านั้น) ----------
create or replace function public.trip_cancel(p_trip_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.test_trips;
begin
  select * into v_trip from public.test_trips where id = p_trip_id for update;
  if v_trip.id is null then raise exception 'ไม่พบนัดนี้' using errcode = 'P0002'; end if;
  perform public._check_move(v_trip.office_id, null);
  if v_trip.status <> 'scheduled' then
    raise exception 'ยกเลิกได้เฉพาะนัดที่ยังไม่ออกเดินทาง' using errcode = '22023';
  end if;
  update public.test_trips set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now() where id = p_trip_id;
end $$;

revoke all on function public.trip_save(uuid, text, uuid, date, date, text, uuid[], int, jsonb, jsonb, text, uuid) from public, anon;
revoke all on function public.trip_depart(uuid, jsonb) from public, anon;
revoke all on function public.trip_return(uuid, jsonb, text) from public, anon;
revoke all on function public.trip_cancel(uuid) from public, anon;
grant execute on function public.trip_save(uuid, text, uuid, date, date, text, uuid[], int, jsonb, jsonb, text, uuid) to authenticated;
grant execute on function public.trip_depart(uuid, jsonb) to authenticated;
grant execute on function public.trip_return(uuid, jsonb, text) to authenticated;
grant execute on function public.trip_cancel(uuid) to authenticated;
