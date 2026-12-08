-- =====================================================================
-- Stock Hub — แก้ลำดับ "แบบที่เลือกได้" ให้เรียงตามที่หน้าเว็บส่งมา (เช่น ไวนิล ก่อน แผ่นรองเมาส์)
-- เดิม array_agg(distinct ...) เรียงตาม id ทำให้ลำดับสลับ
-- =====================================================================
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

  select array_agg(x order by o) into v_items
  from (select x, min(o) as o from unnest(coalesce(p_items, '{}')) with ordinality as t(x, o)
        where x is not null group by x) s;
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
