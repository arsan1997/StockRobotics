-- =====================================================================
-- v2 แก้ตามรายงาน tester (12 ธ.ค. 2026) — รันซ้ำได้
--   * ประวัติ ให้โรงเรียน/หุ่นโรงเรียน: ใส่ชนิดหุ่น (group_key)
--   * ยกเลิกอัปเดตสต็อก: บรรทัดของรายการยกเลิกเก็บเป็น ก่อนยกเลิก → หลังยกเลิก (ไม่กลับทิศ)
-- =====================================================================
create or replace function public.school_update(p_school uuid, p_lines jsonb, p_give boolean default false, p_note text default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := public._me(); s public.schools; l record; r public.school_stock; o public.office_stock;
        v_give bigint; v_rec bigint; v_first boolean; n int := 0;
begin
  select * into s from public.schools where id = p_school for update;
  if s.id is null then perform public._fail('ไม่พบโรงเรียน'); end if;
  if s.office_id is null then perform public._fail('โรงเรียนนี้ยังไม่มีสำนักงาน'); end if;
  perform public._require_office(s.office_id);
  perform public._check_lines(p_lines);
  v_first := s.robots_recorded_at is null;

  for l in select * from public._lines(p_lines) loop
    r := public._school_row(p_school, l.item_id);
    if l.before is null or r.qty <> l.before then
      perform public._fail('ตัวเลขของโรงเรียนเปลี่ยนไปแล้ว (มีคนบันทึกระหว่างนี้) กรุณาโหลดหน้าใหม่');
    end if;
    if l.qty = r.qty then continue; end if;
    if coalesce(p_give, false) and l.qty > r.qty then
      -- ให้ของ: ตัดจากสต็อกสำนักงาน
      o := public._office_row(s.office_id, l.item_id);
      if o.qty < l.qty - r.qty then
        perform public._fail(format('สำนักงานมีของไม่พอ: %s มี %s', (select name from public.items where id = l.item_id), o.qty));
      end if;
      update public.office_stock set qty = qty - (l.qty - r.qty), updated_at = now() where office_id = s.office_id and item_id = l.item_id;
      if v_give is null then
        insert into public.logs (kind, office_id, school_id, note, created_by)
        values ('give', s.office_id, p_school, public._clean_note(p_note), me) returning id into v_give;
      end if;
      insert into public.log_lines (log_id, item_id, qty, before) values (v_give, l.item_id, l.qty - r.qty, r.qty);
    else
      if v_rec is null then
        insert into public.logs (kind, office_id, school_id, note, first, created_by)
        values ('school', s.office_id, p_school, public._clean_note(p_note), v_first, me) returning id into v_rec;
      end if;
      insert into public.log_lines (log_id, item_id, qty, before) values (v_rec, l.item_id, l.qty, r.qty);
    end if;
    update public.school_stock set qty = l.qty, updated_at = now() where school_id = p_school and item_id = l.item_id;
    n := n + 1;
  end loop;

  if n = 0 and not v_first then perform public._fail('ยังไม่ได้แก้ตัวเลข'); end if;
  if n = 0 then   -- บันทึกครั้งแรกว่า "ไม่มีหุ่น"
    insert into public.logs (kind, office_id, school_id, note, first, created_by)
    values ('school', s.office_id, p_school, public._clean_note(p_note), true, me) returning id into v_rec;
  end if;
  -- ใส่ชนิดหุ่นให้รายการ (ถ้าเป็นหุ่นกลุ่มเดียว) เพื่อแสดงในประวัติ
  update public.logs lg set group_key = (
    select case when count(distinct i.group_key) = 1 then min(i.group_key) end
    from public.log_lines ll join public.items i on i.id = ll.item_id where ll.log_id = lg.id)
  where lg.id in (v_give, v_rec);
  update public.schools set robots_recorded_at = now(), robots_recorded_by = me where id = p_school;
  return coalesce(v_give, v_rec);
end $$;

-- ---------------------------------------------------------------------

create or replace function public.log_cancel(p_log bigint, p_reason text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := public._me(); g public.logs; x record; r public.office_stock; v_log bigint;
        v_reason text := public._clean_note(p_reason);
begin
  if v_reason is null then perform public._fail('กรุณาใส่เหตุผล'); end if;
  select * into g from public.logs where id = p_log for update;
  if g.id is null then perform public._fail('ไม่พบรายการ'); end if;
  if g.kind not in ('count', 'move') then perform public._fail('ยกเลิกรายการชนิดนี้ไม่ได้'); end if;
  if g.cancelled_at is not null then perform public._fail('รายการนี้ยกเลิกไปแล้ว'); end if;
  perform public._require_office(g.office_id);
  if not public.is_admin() and (g.created_by <> me
      or (g.created_at at time zone 'Asia/Bangkok')::date <> (now() at time zone 'Asia/Bangkok')::date) then
    perform public._fail('เจ้าหน้าที่ยกเลิกได้เฉพาะรายการของตัวเองภายในวันเดียวกัน');
  end if;

  for x in select * from public.log_lines where log_id = g.id loop
    if g.kind = 'count' then
      r := public._office_row(g.office_id, x.item_id);
      if r.qty <> x.qty then
        perform public._fail('ตัวเลขเปลี่ยนไปแล้วหลังรายการนี้ ใช้ "อัปเดตสต็อก" แก้แทน');
      end if;
      update public.office_stock set qty = x.before, updated_at = now() where office_id = g.office_id and item_id = x.item_id;
    else
      r := public._office_row(g.to_office_id, x.item_id);
      if r.qty < x.qty then
        perform public._fail('ปลายทางใช้หรือโอนของชุดนี้ต่อไปแล้ว ให้โอนกลับเท่าที่มีแทน');
      end if;
      perform public._office_row(g.office_id, x.item_id);
      update public.office_stock set qty = qty - x.qty, updated_at = now() where office_id = g.to_office_id and item_id = x.item_id;
      update public.office_stock set qty = qty + x.qty, updated_at = now() where office_id = g.office_id and item_id = x.item_id;
    end if;
  end loop;

  update public.logs set cancelled_at = now(), cancelled_by = me, cancel_reason = v_reason where id = g.id;
  insert into public.logs (kind, office_id, to_office_id, group_key, note, ref_log_id, created_by)
  values ('cancel', g.office_id, g.to_office_id, g.group_key, v_reason, g.id, me) returning id into v_log;
  insert into public.log_lines (log_id, item_id, qty, before)
  -- อัปเดตสต็อก: บันทึกเป็น ใหม่(ก่อนยกเลิก) → กลับเป็นค่าเดิม · โอนของ: จำนวนเท่าเดิม
  select v_log, item_id,
         case when g.kind = 'count' then coalesce(before, 0) else qty end,
         case when g.kind = 'count' then qty else before end
  from public.log_lines where log_id = g.id;
  return v_log;
end $$;

-- ---------------------------------------------------------------------
