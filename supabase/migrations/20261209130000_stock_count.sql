-- =====================================================================
-- Stock Hub — บันทึกผลตรวจนับ
-- นับของที่อยู่ในสำนักงานตอนนี้: "ทั้งหมด" (รวมของเสีย) กับ "เสีย" ต่อรายการ (ของที่ไปทดสอบอยู่ไม่ต้องนับ)
-- บันทึกแล้วระบบปรับตัวเลขในสำนักงานตามที่นับได้ทันที และเก็บประวัติ (ใครนับ เมื่อไร ต่างจากระบบเท่าไร)
-- client_ref: เลขอ้างอิงจากเครื่อง กันบันทึกซ้ำตอนส่งใหม่ (เช่น เน็ตหลุดแล้วกดอีกครั้ง / ส่งทีหลังตอนออฟไลน์)
-- =====================================================================

alter table public.stock_counts add column client_ref uuid unique;
alter table public.stock_counts add constraint stock_counts_note_check check (note is null or char_length(note) <= 500);
alter table public.movements add column stock_count_id uuid references public.stock_counts (id);

create or replace function public.submit_stock_count(
  p_office_id text, p_lines jsonb, p_note text default null, p_client_ref uuid default null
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

  for v_line in select * from jsonb_array_elements(p_lines) loop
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

revoke all on function public.submit_stock_count(text, jsonb, text, uuid) from public, anon;
grant execute on function public.submit_stock_count(text, jsonb, text, uuid) to authenticated;
