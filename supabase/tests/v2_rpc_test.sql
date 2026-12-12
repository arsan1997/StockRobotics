-- ทดสอบฟังก์ชันบันทึกของ v2 (สวมบทผู้ใช้แต่ละระดับ) — ทั้งหมดอยู่ใน transaction แล้ว rollback ไม่ทิ้งข้อมูล
-- รัน: npx supabase@3.5.0 db query --remote=<ref> --yes -f supabase/tests/v2_rpc_test.sql
-- ผ่าน = แถวสุดท้ายขึ้น "ALL PASSED" · ไม่ผ่าน = error บอกข้อที่พัง
begin;

create temp table _t (n int generated always as identity, name text, ok boolean, info text) on commit drop;
grant all on _t to authenticated, anon;

create or replace function pg_temp.as_user(p_username text) returns void language plpgsql as $$
declare v uuid;
begin
  reset role;
  select id into v from public.profiles where username = p_username;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function pg_temp.chk(p_name text, p_ok boolean, p_info text default null) returns void language plpgsql as $$
begin insert into _t (name, ok, info) values (p_name, coalesce(p_ok, false), p_info); end $$;

-- เตรียม: tester เป็นเจ้าหน้าที่ของสำนักงานแรก (ชั่วคราว)
do $$
declare o1 text; o2 text;
begin
  select id into o1 from public.offices where active order by id limit 1;
  select id into o2 from public.offices where active and id <> o1 order by id limit 1;
  perform set_config('t.o1', o1, true); perform set_config('t.o2', o2, true);
  perform set_config('t.super', (select id::text from public.profiles where username = 'system.call'), true);
  update public.profiles set role = 'staff', all_offices = false where username = 'tester';
  insert into public.profile_offices (user_id, office_id) select id, o1 from public.profiles where username = 'tester';
end $$;

do $$
declare
  o1 text := current_setting('t.o1'); o2 text := current_setting('t.o2');
  bat uuid; fieldv uuid; batt uuid; sch uuid; sch2 uuid; trip uuid; lg bigint; q int; err text; line uuid;
begin
  select id into bat from public.items where code = 'cg_bat';
  select id into fieldv from public.items where code = 'cg_field_v';
  select id into batt from public.items where code = 'cg_batt';
  select id into sch from public.schools where office_id = o1 and active order by name limit 1;
  select id into sch2 from public.schools where office_id = o2 and active order by name limit 1;

  -- ===== แอดมินสูงสุด =====
  perform pg_temp.as_user('system.call');
  perform pg_temp.chk('super is_admin', public.is_admin());
  perform pg_temp.chk('super is_super', public.is_super());

  lg := public.stock_update(o1, jsonb_build_array(
          jsonb_build_object('item', bat, 'qty', 40, 'before', 0),
          jsonb_build_object('item', fieldv, 'qty', 40, 'before', 0),
          jsonb_build_object('item', batt, 'qty', 24, 'before', 0)), 'ของใหม่');
  select qty into q from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('stock_update sets qty', q = 40, q::text);

  begin
    perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 50, 'before', 0)));
    perform pg_temp.chk('stock_update stale before rejected', false);
  exception when others then perform pg_temp.chk('stock_update stale before rejected', sqlerrm like 'ตัวเลขในระบบเปลี่ยน%', sqlerrm); end;

  begin
    perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', -1, 'before', 40)));
    perform pg_temp.chk('negative qty rejected', false);
  exception when others then perform pg_temp.chk('negative qty rejected', true, sqlerrm); end;

  -- โอนของ
  perform public.stock_move(o1, o2, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 5)), null);
  select qty into q from public.office_stock where office_id = o2 and item_id = bat;
  perform pg_temp.chk('move adds to destination', q = 5, q::text);
  begin
    perform public.stock_move(o1, o2, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 999)));
    perform pg_temp.chk('move over stock rejected', false);
  exception when others then perform pg_temp.chk('move over stock rejected', sqlerrm like 'ของไม่พอ%', sqlerrm); end;

  -- ยกเลิกโอนของ
  select id into lg from public.logs where kind = 'move' order by id desc limit 1;
  perform public.log_cancel(lg, 'กรอกผิด');
  select qty into q from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('cancel move returns stock', q = 40, q::text);
  begin
    perform public.log_cancel(lg, 'ซ้ำ');
    perform pg_temp.chk('cancel twice rejected', false);
  exception when others then perform pg_temp.chk('cancel twice rejected', true, sqlerrm); end;

  -- หุ่นโรงเรียน: บันทึกครั้งแรก (ไม่ตัดสต็อก) แล้วให้ของ (ตัดสต็อก)
  perform public.school_update(sch, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 10, 'before', 0)), false, null);
  perform pg_temp.chk('school first record', (select robots_recorded_at is not null from public.schools where id = sch));
  perform public.school_update(sch, jsonb_build_array(
            jsonb_build_object('item', bat, 'qty', 15, 'before', 10),
            jsonb_build_object('item', batt, 'qty', 12, 'before', 0)), true, null);
  select qty into q from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('give deducts office robots', q = 35, q::text);
  select qty into q from public.office_stock where office_id = o1 and item_id = batt;
  perform pg_temp.chk('give deducts office batteries', q = 12, q::text);
  perform pg_temp.chk('give log written', exists (select 1 from public.logs where kind = 'give' and school_id = sch));

  -- ไปทดสอบ → แก้รอบ → หุ่นกลับครบ
  trip := public.trip_start(o1, sch, 'cg', array['ป.1/1'], 30, jsonb_build_array(
            jsonb_build_object('item', bat, 'qty', 17), jsonb_build_object('item', fieldv, 'qty', 17)), null);
  select qty into q from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('trip_start deducts', q = 18, q::text);
  select out_qty into q from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('trip_start out_qty', q = 17, q::text);
  select qty into q from public.trip_lines where trip_id = trip and item_id = bat and side = 'school';
  perform pg_temp.chk('trip records school robots', q = 15, coalesce(q::text, 'null'));

  perform public.trip_edit(trip, jsonb_build_array(
            jsonb_build_object('item', bat, 'qty', 20), jsonb_build_object('item', fieldv, 'qty', 17)), array['ป.1/1'], 30, null);
  select qty into q from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('trip_edit takes 3 more', q = 15, q::text);
  begin
    perform public.trip_edit(trip, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 999)), '{}', 0, null);
    perform pg_temp.chk('trip_edit over stock rejected', false);
  exception when others then perform pg_temp.chk('trip_edit over stock rejected', sqlerrm like 'ของไม่พอ%', sqlerrm); end;

  perform public.trip_back(trip, jsonb_build_array(jsonb_build_object('item', bat, 'back', 19)), 'หาย 1');
  select qty, out_qty into q, err from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('trip_back adds returned only', q = 34 and err = '0', q || '/' || err);
  perform pg_temp.chk('trip closed', (select status = 'back' from public.trips where id = trip));

  -- ยกเลิกรอบ
  trip := public.trip_start(o1, sch, 'cg', '{}', 0, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 4)), null);
  begin
    perform public.trip_cancel(trip, '  ');
    perform pg_temp.chk('trip_cancel needs reason', false);
  exception when others then perform pg_temp.chk('trip_cancel needs reason', true, sqlerrm); end;
  perform public.trip_cancel(trip, 'เลื่อนนัด');
  select qty into q from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('trip_cancel returns all', q = 34, q::text);
  perform pg_temp.chk('out log struck', (select cancelled_at is not null from public.logs l join public.trips t on t.out_log_id = l.id where t.id = trip));

  -- ตั้งค่าอุปกรณ์
  line := public.kit_line_save(null, 'botley', 'กล่องเก็บหุ่น', 'ใบ', 'trip', 1, null, null);
  perform pg_temp.chk('kit_line_save creates item', exists (select 1 from public.items where kit_line_id = line and name = 'กล่องเก็บหุ่น'));
  perform public.kit_line_save(line, 'botley', 'กล่องใส่หุ่น', 'ใบ', 'trip', 1, null, null);
  perform pg_temp.chk('kit_line rename follows item', exists (select 1 from public.items where kit_line_id = line and name = 'กล่องใส่หุ่น'));
  begin
    perform public.kit_line_save(null, 'botley', 'รีโมท', 'ชิ้น', 'robot', 1, null, null);
    perform pg_temp.chk('duplicate kit name rejected', false);
  exception when others then perform pg_temp.chk('duplicate kit name rejected', true, sqlerrm); end;
  perform public.kit_line_delete(line);
  perform pg_temp.chk('kit_line_delete hides', (select not active from public.items where kit_line_id = line));
  perform public.group_spare_save('cg', 3);
  perform pg_temp.chk('spare saved', (select spare = 3 from public.robot_groups where key = 'cg'));

  -- ===== เจ้าหน้าที่ (tester ดูแลเฉพาะ o1) =====
  perform pg_temp.as_user('tester');
  perform pg_temp.chk('staff not admin', not public.is_admin());
  perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 33, 'before', 34)), null);
  perform pg_temp.chk('staff can update own office', true);
  begin
    perform public.stock_update(o2, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 1, 'before', 5)));
    perform pg_temp.chk('staff blocked other office', false);
  exception when others then perform pg_temp.chk('staff blocked other office', sqlerrm like 'บัญชีนี้บันทึก%', sqlerrm); end;
  begin
    perform public.kit_line_save(null, 'cg', 'ของใหม่', 'ชิ้น', 'robot', 1, null, null);
    perform pg_temp.chk('staff blocked kit settings', false);
  exception when others then perform pg_temp.chk('staff blocked kit settings', sqlerrm = 'เฉพาะแอดมิน', sqlerrm); end;
  if sch2 is not null then
    begin
      perform public.school_update(sch2, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 1, 'before', 0)), false, null);
      perform pg_temp.chk('staff blocked other office school', false);
    exception when others then perform pg_temp.chk('staff blocked other office school', true, sqlerrm); end;
  end if;
  -- เจ้าหน้าที่ยกเลิกรายการของคนอื่นไม่ได้
  select id into lg from public.logs where kind = 'count' and created_by = current_setting('t.super')::uuid order by id limit 1;
  begin
    perform public.log_cancel(lg, 'ลอง');
    perform pg_temp.chk('staff cannot cancel others log', false);
  exception when others then perform pg_temp.chk('staff cannot cancel others log', sqlerrm like 'เจ้าหน้าที่ยกเลิกได้เฉพาะ%', sqlerrm); end;
  -- ยกเลิกของตัวเองได้
  select id into lg from public.logs where kind = 'count' order by id desc limit 1;
  perform public.log_cancel(lg, 'ลองยกเลิก');
  select qty into q from public.office_stock where office_id = o1 and item_id = bat;
  perform pg_temp.chk('staff cancel own count restores', q = 34, q::text);

  -- ===== ดูอย่างเดียว =====
  reset role;
  update public.profiles set role = 'viewer' where username = 'tester';
  perform pg_temp.as_user('tester');
  begin
    perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 1, 'before', 34)));
    perform pg_temp.chk('viewer blocked', false);
  exception when others then perform pg_temp.chk('viewer blocked', true, sqlerrm); end;
  -- เรียกตัวช่วยภายในตรงๆ ไม่ได้
  begin
    perform public._office_row(o1, bat);
    perform pg_temp.chk('internal helper not callable', false);
  exception when insufficient_privilege then perform pg_temp.chk('internal helper not callable', true);
  end;
  -- เขียนตารางตรงไม่ได้
  begin
    update public.office_stock set qty = 999;
    perform pg_temp.chk('direct table write blocked', false);
  exception when insufficient_privilege then perform pg_temp.chk('direct table write blocked', true);
  end;
  reset role;
end $$;

-- ===== กรณีเพิ่มเติม (ตามรายงาน security-auditor) =====
do $$
declare
  o1 text := current_setting('t.o1'); o2 text := current_setting('t.o2');
  bat uuid; line uuid; litem uuid; trip uuid; sch uuid;
begin
  select id into bat from public.items where code = 'cg_bat';
  select id into sch from public.schools where office_id = o2 and active order by name limit 1;

  -- แอดมิน (ไม่ใช่ super)
  reset role; update public.profiles set role = 'admin', active = true where username = 'tester';
  perform pg_temp.as_user('tester');
  perform pg_temp.chk('admin is_admin', public.is_admin());
  perform pg_temp.chk('admin not super', not public.is_super());
  perform pg_temp.chk('admin can edit any office', public.can_edit_office(o2));

  -- jsonb ผิดรูปแบบ
  begin perform public.stock_update(o1, '{}'::jsonb); perform pg_temp.chk('non-array rejected', false);
  exception when others then perform pg_temp.chk('non-array rejected', true, sqlerrm); end;
  begin perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', 'abc', 'qty', 1, 'before', 0))); perform pg_temp.chk('bad uuid rejected', false);
  exception when others then perform pg_temp.chk('bad uuid rejected', true, sqlerrm); end;
  begin perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 'x', 'before', 0))); perform pg_temp.chk('text qty rejected', false);
  exception when others then perform pg_temp.chk('text qty rejected', true, sqlerrm); end;
  begin perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 1, 'before', 0), jsonb_build_object('item', bat, 'qty', 2, 'before', 0))); perform pg_temp.chk('duplicate item rejected', false);
  exception when others then perform pg_temp.chk('duplicate item rejected', sqlerrm = 'มีของซ้ำในรายการ', sqlerrm); end;
  begin perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 100001, 'before', 0))); perform pg_temp.chk('huge qty rejected', false);
  exception when others then perform pg_temp.chk('huge qty rejected', true, sqlerrm); end;
  begin perform public.stock_move(o1, o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 1))); perform pg_temp.chk('move to same office rejected', false);
  exception when others then perform pg_temp.chk('move to same office rejected', true, sqlerrm); end;

  -- ของที่ลบแล้วใช้ไม่ได้
  line := public.kit_line_save(null, 'botley', 'ของทดสอบลบ', 'ชิ้น', 'robot', 1, null, null);
  select id into litem from public.items where kit_line_id = line;
  perform public.kit_line_delete(line);
  begin perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', litem, 'qty', 1, 'before', 0))); perform pg_temp.chk('inactive item rejected', false);
  exception when others then perform pg_temp.chk('inactive item rejected', true, sqlerrm); end;
  begin perform public.kit_line_save(null, 'botley', 'x', 'ชิ้น', null, 1, null, null); perform pg_temp.chk('null mode rejected', false);
  exception when others then perform pg_temp.chk('null mode rejected', sqlerrm = 'เลือกแบบคิดจำนวน', sqlerrm); end;

  -- กลับเกินที่พาไป
  perform public.stock_update(o2, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 10, 'before', coalesce((select qty from public.office_stock where office_id = o2 and item_id = bat), 0))));
  trip := public.trip_start(o2, sch, 'cg', '{}', 0, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 3)), null);
  begin perform public.trip_back(trip, jsonb_build_array(jsonb_build_object('item', bat, 'back', 4))); perform pg_temp.chk('back more than taken rejected', false);
  exception when others then perform pg_temp.chk('back more than taken rejected', true, sqlerrm); end;
  begin perform public.trip_start(o2, sch, 'cg', '{}', 0, jsonb_build_array(jsonb_build_object('item', (select id from public.items where code = 'botley'), 'qty', 1)), null); perform pg_temp.chk('other group item rejected', false);
  exception when others then perform pg_temp.chk('other group item rejected', true, sqlerrm); end;

  -- เจ้าหน้าที่ของ o1 แตะรอบของ o2 ไม่ได้
  reset role; update public.profiles set role = 'staff' where username = 'tester';
  perform pg_temp.as_user('tester');
  begin perform public.trip_back(trip, null); perform pg_temp.chk('staff cannot close other office trip', false);
  exception when others then perform pg_temp.chk('staff cannot close other office trip', true, sqlerrm); end;
  begin perform public.trip_cancel(trip, 'x'); perform pg_temp.chk('staff cannot cancel other office trip', false);
  exception when others then perform pg_temp.chk('staff cannot cancel other office trip', true, sqlerrm); end;
  begin perform public.kit_line_delete(line); perform pg_temp.chk('staff cannot delete kit', false);
  exception when others then perform pg_temp.chk('staff cannot delete kit', true, sqlerrm); end;
  begin perform public.group_spare_save('cg', 5); perform pg_temp.chk('staff cannot set spare', false);
  exception when others then perform pg_temp.chk('staff cannot set spare', true, sqlerrm); end;

  -- บัญชีที่ถูกปิด
  reset role; update public.profiles set active = false where username = 'tester';
  perform pg_temp.as_user('tester');
  begin perform public.stock_update(o1, jsonb_build_array(jsonb_build_object('item', bat, 'qty', 1, 'before', 0))); perform pg_temp.chk('inactive user blocked', false);
  exception when others then perform pg_temp.chk('inactive user blocked', true, sqlerrm); end;
  perform pg_temp.chk('inactive user reads nothing', (select count(*) = 0 from public.items));

  -- ไม่ได้ล็อกอิน (anon)
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  begin perform public.stock_update(o1, '[]'::jsonb); perform pg_temp.chk('anon cannot call rpc', false);
  exception when insufficient_privilege then perform pg_temp.chk('anon cannot call rpc', true); end;
  begin perform count(*) from public.items; perform pg_temp.chk('anon cannot read', false);
  exception when insufficient_privilege then perform pg_temp.chk('anon cannot read', true); end;
  reset role;
end $$;

-- ===== ความเป็นส่วนตัวของบัญชี =====
do $$
declare n_all int;
begin
  reset role; update public.profiles set role = 'viewer', active = true where username = 'tester';
  select count(*) into n_all from public.profiles;
  perform pg_temp.as_user('tester');
  perform pg_temp.chk('viewer sees only own profile', (select count(*) = 1 from public.profiles));
  perform pg_temp.chk('viewer sees no other profile_offices', (select count(*) = 0 from public.profile_offices po where po.user_id <> auth.uid()));
  perform pg_temp.chk('people_names lists everyone', (select count(*) = n_all from public.people_names()));
  perform pg_temp.chk('people_names has no username column', not exists (
    select 1 from information_schema.columns where table_schema = 'public' and table_name = 'people_names'));
  perform pg_temp.as_user('system.call');
  perform pg_temp.chk('super sees all profiles', (select count(*) = n_all from public.profiles));
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  begin perform count(*) from public.people_names(); perform pg_temp.chk('anon cannot list names', false);
  exception when insufficient_privilege then perform pg_temp.chk('anon cannot list names', true); end;
  reset role;
end $$;

select n, name, ok, info from _t where not ok
union all
select null, case when exists (select 1 from _t where not ok) then 'SOME FAILED' else 'ALL PASSED (' || (select count(*) from _t) || ' checks)' end, null, null;

rollback;
