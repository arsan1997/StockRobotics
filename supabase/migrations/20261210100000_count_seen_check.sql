-- =====================================================================
-- StockRobotics — แก้บั๊กตรวจนับ (10 ธ.ค. 2026)
-- บั๊ก: การเช็ก "ตัวเลขเปลี่ยนหลังเวลาที่นับ" ด้วยเวลา (updated_at > p_counted_at) ทำให้รายการที่ยังไม่มีแถวสต็อก
--       บันทึกไม่ได้เลย (แถวใหม่ถูกสร้างตอนนั้น = เวลาใหม่กว่าเสมอ) และขึ้นกับนาฬิกาเครื่อง
-- แก้: เทียบด้วย "ตัวเลขที่คนนับเห็นตอนนับ" แทน — แต่ละบรรทัดส่ง seen_total / seen_broken มาด้วย (ไม่บังคับ)
--      ถ้าตัวเลขในระบบตอนบันทึกไม่ตรงกับที่เห็น = มีคนเปลี่ยนระหว่างนั้น → ไม่ทับ ให้นับใหม่ (รหัส 40001)
--      p_counted_at ยังรับไว้ (หน้าเว็บเดิมเรียกได้) แต่ไม่ใช้แล้ว
-- =====================================================================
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
  v_seen_total int;
  v_seen_broken int;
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
      v_seen_total := (v_line ->> 'seen_total')::int;
      v_seen_broken := (v_line ->> 'seen_broken')::int;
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
    -- นับไว้ก่อนแล้วส่งช้า / มีคนอื่นบันทึกระหว่างนั้น: ตัวเลขในระบบตอนนี้ไม่ตรงกับที่คนนับเห็น → ไม่ทับ
    if v_seen_total is not null and (v_sys_good + v_sys_broken <> v_seen_total or v_sys_broken <> coalesce(v_seen_broken, v_sys_broken)) then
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
