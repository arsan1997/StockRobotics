-- =====================================================================
-- Stock Hub — ย้ายของ: ระหว่างสำนักงาน / ให้ของโรงเรียน / เปลี่ยนหุ่นเสียให้โรงเรียน
-- ทุกฟังก์ชัน: ตรวจสิทธิ์สำนักงานต้นทาง, ตัดได้เฉพาะของ "พร้อมใช้" (good), เก็บประวัติว่าใครทำ
-- client_ref: เลขอ้างอิงจากเครื่อง กันบันทึกซ้ำเมื่อกดส่งซ้ำ
-- =====================================================================

alter table public.movements add column client_ref uuid unique;
alter table public.movements add constraint movements_note_check check (note is null or char_length(note) <= 500);

-- ตัวช่วยภายใน: ตรวจรายการ [{item_id, qty}] แล้วคืนเป็นตาราง (รวมไม่ซ้ำ, จำนวนเต็มบวก)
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
  for v_line in select * from jsonb_array_elements(p_lines) loop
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

-- ตัวช่วยภายใน: ตัดของพร้อมใช้ออกจากสำนักงาน (ไม่พอ = แจ้งชื่อรายการ)
create or replace function public._take_good(p_office_id text, p_item_id uuid, p_qty int)
returns void
language plpgsql set search_path = '' as $$
declare
  v_good int;
  v_name text;
begin
  select good into v_good from public.office_stock
  where office_id = p_office_id and item_id = p_item_id for update;
  if coalesce(v_good, 0) < p_qty then
    select name into v_name from public.items where id = p_item_id;
    raise exception '% พร้อมใช้ไม่พอ (มี % ต้องการ %)', coalesce(v_name, 'รายการนี้'), coalesce(v_good, 0), p_qty
      using errcode = '22023';
  end if;
  update public.office_stock set good = good - p_qty, updated_at = now()
  where office_id = p_office_id and item_id = p_item_id;
end $$;

revoke all on function public._parse_move_lines(jsonb) from public, anon, authenticated;
revoke all on function public._take_good(text, uuid, int) from public, anon, authenticated;

-- ตรวจร่วม: สิทธิ์ + สำนักงานใช้งาน + รายการอุปกรณ์ยังใช้งาน
create or replace function public._check_move(p_office_id text, p_note text)
returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_edit_office(p_office_id) then
    raise exception 'ไม่มีสิทธิ์บันทึกของสำนักงานนี้' using errcode = '42501';
  end if;
  if not exists (select 1 from public.offices where id = p_office_id and active) then
    raise exception 'ไม่พบสำนักงานนี้' using errcode = 'P0002';
  end if;
  if char_length(coalesce(p_note, '')) > 500 then
    raise exception 'หมายเหตุยาวเกิน 500 ตัวอักษร' using errcode = '22023';
  end if;
end $$;
revoke all on function public._check_move(text, text) from public, anon, authenticated;

-- ---------- 1. ย้ายระหว่างสำนักงาน ----------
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

-- ---------- 2. ให้ของโรงเรียน (ของโรงเรียนถาวร) ----------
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

-- ---------- 3. เปลี่ยนหุ่นเสียให้โรงเรียน ----------
-- ของใหม่ออกจากสำนักงาน (good -qty) / โรงเรียนจำนวนเท่าเดิม
-- ตัวที่เสีย: 'repair' = เอากลับมาเข้าสำนักงานเป็น "เสีย" / 'discard' = ตัดออกจากระบบ (บันทึกเป็นสูญหาย/ทิ้ง)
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

revoke all on function public.move_transfer(text, text, jsonb, text, uuid) from public, anon;
revoke all on function public.move_give_school(text, uuid, jsonb, text, uuid) from public, anon;
revoke all on function public.move_replace_broken(text, uuid, uuid, int, text, text, uuid) from public, anon;
grant execute on function public.move_transfer(text, text, jsonb, text, uuid) to authenticated;
grant execute on function public.move_give_school(text, uuid, jsonb, text, uuid) to authenticated;
grant execute on function public.move_replace_broken(text, uuid, uuid, int, text, text, uuid) to authenticated;
