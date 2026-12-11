-- =====================================================================
-- StockRobotics — ตรวจนับสต็อกของโรงเรียน (ยืนยันกับผู้ใช้ 11 ธ.ค. 2026)
-- - นับที่หน้างาน: "ทั้งหมด" (รวมเสีย) + "เสีย" ต่อรายการ → ปรับตัวเลขของโรงเรียน (school_stock) ตามที่นับ
-- - แอดมินนับได้ทุกโรงเรียน / เจ้าหน้าที่เฉพาะโรงเรียนในสำนักงานที่ดูแล / ดูอย่างเดียวนับไม่ได้
-- - เก็บประวัติ: stock_counts (school_id) + movements kind 'count' (school_id)
-- - กันทับ: ส่ง seen_total / seen_broken ต่อบรรทัด (ตัวเลขที่เห็นตอนนับ) ถ้าไม่ตรง → 40001
-- - กันส่งซ้ำ: client_ref (ใช้ร่วมกับตรวจนับสำนักงาน)
-- =====================================================================

alter table public.stock_counts add column school_id uuid references public.schools (id);
create index stock_counts_school_idx on public.stock_counts (school_id, created_at desc);

create or replace function public.submit_school_count(
  p_school_id uuid, p_lines jsonb, p_note text default null, p_client_ref uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_office text;
  v_count_id uuid;
  v_move_id bigint;
  v_line jsonb;
  v_item uuid;
  v_total int;
  v_broken int;
  v_seen_total int;
  v_seen_broken int;
  v_sys_total int;
  v_sys_broken int;
  v_seen uuid[] := '{}';
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select office_id into v_office from public.schools where id = p_school_id and active;
  if not found then raise exception 'ไม่พบโรงเรียนนี้' using errcode = 'P0002'; end if;
  if not public.can_edit_office(v_office) then
    raise exception 'ไม่มีสิทธิ์ตรวจนับโรงเรียนของสำนักงานนี้' using errcode = '42501';
  end if;

  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtext(p_client_ref::text));
    select id into v_count_id from public.stock_counts where client_ref = p_client_ref;
    if v_count_id is not null then return v_count_id; end if;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'ยังไม่ได้กรอกตัวเลขที่นับ' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 500 then raise exception 'รายการมากเกินไป' using errcode = '22023'; end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'เหตุผลยาวเกิน 500 ตัวอักษร' using errcode = '22023';
  end if;

  insert into public.stock_counts (office_id, school_id, note, created_by, client_ref)
  values (v_office, p_school_id, v_note, auth.uid(), p_client_ref)
  returning id into v_count_id;

  insert into public.movements (kind, school_id, note, created_by, stock_count_id)
  values ('count', p_school_id, v_note, auth.uid(), v_count_id)
  returning id into v_move_id;

  for v_line in select e from jsonb_array_elements(p_lines) e order by (e ->> 'item_id') loop
    begin
      v_item := (v_line ->> 'item_id')::uuid;
      v_total := (v_line ->> 'total')::int;
      v_broken := (v_line ->> 'broken')::int;
      v_seen_total := (v_line ->> 'seen_total')::int;
      v_seen_broken := (v_line ->> 'seen_broken')::int;
    exception when others then
      raise exception 'ตัวเลขที่นับไม่ถูกต้อง' using errcode = '22023';
    end;
    if v_item is null or v_total is null or v_broken is null
       or v_total < 0 or v_broken < 0 or v_broken > v_total or v_total > 1000000 then
      raise exception 'ตัวเลขที่นับไม่ถูกต้อง (เสียต้องไม่มากกว่าทั้งหมด)' using errcode = '22023';
    end if;
    if v_item = any (v_seen) then raise exception 'มีรายการซ้ำในผลตรวจนับ' using errcode = '22023'; end if;
    v_seen := v_seen || v_item;
    if not exists (select 1 from public.items where id = v_item and active) then
      raise exception 'ไม่พบรายการอุปกรณ์ (อาจถูกซ่อนไปแล้ว) — โหลดหน้าใหม่แล้วนับอีกครั้ง' using errcode = '22023';
    end if;

    insert into public.school_stock (school_id, item_id) values (p_school_id, v_item)
    on conflict (school_id, item_id) do nothing;
    -- school_stock: qty = ทั้งหมด (รวมเสีย), broken = เสีย
    select qty, broken into v_sys_total, v_sys_broken
    from public.school_stock where school_id = p_school_id and item_id = v_item for update;

    if v_seen_total is not null and (v_sys_total <> v_seen_total or v_sys_broken <> coalesce(v_seen_broken, v_sys_broken)) then
      raise exception 'ตัวเลขในระบบเปลี่ยนหลังจากเวลาที่นับ — กรุณาตรวจนับรายการนี้ใหม่' using errcode = '40001';
    end if;

    update public.school_stock set qty = v_total, broken = v_broken, updated_at = now()
    where school_id = p_school_id and item_id = v_item;

    insert into public.stock_count_lines (count_id, item_id, system_total, system_broken, counted_total, counted_broken)
    values (v_count_id, v_item, v_sys_total, v_sys_broken, v_total, v_broken);

    if v_total <> v_sys_total or v_broken <> v_sys_broken then
      insert into public.movement_lines (movement_id, item_id, qty, broken_qty)
      values (v_move_id, v_item, v_total - v_sys_total, v_broken - v_sys_broken);
    end if;
  end loop;

  return v_count_id;
end $$;

revoke all on function public.submit_school_count(uuid, jsonb, text, uuid) from public, anon;
grant execute on function public.submit_school_count(uuid, jsonb, text, uuid) to authenticated;
