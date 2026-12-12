-- =====================================================================
-- สต็อกหุ่นยนต์ v2 — ฐานข้อมูลชุดใหม่ (แทนตารางสต็อก/นัด/ประวัติของ v1)
-- รันหลัง 20261212090000_v2_role_super.sql
--
-- เก็บไว้จาก v1: profiles, profile_offices, offices, schools, classrooms, sync_runs, robot_types (ใช้ตอนดึง edu)
-- ลบของ v1 (ยังไม่มีข้อมูลจริง — ผู้ใช้ยืนยัน 12 ธ.ค. 2026): items, kit_rules, สต็อก, นัด, ประวัติ, ตรวจนับ และฟังก์ชันบันทึกทั้งหมด
--
-- หลักการ
--   * อ่าน: ผู้ใช้ที่ล็อกอินและบัญชีเปิดใช้งาน อ่านได้ทุกตาราง (RLS)
--   * เขียน: ผ่านฟังก์ชัน (RPC) เท่านั้น ทุกฟังก์ชันตรวจสิทธิ์เองในฐานข้อมูล
--   * ทุกการบันทึกเก็บว่าใครทำ (created_by) ในตาราง logs
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0) ลบของ v1
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  -- ฟังก์ชันใน public ทั้งหมด ยกเว้นตัวช่วยสิทธิ์ที่ใช้ต่อ และฟังก์ชันของ extension
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname not in ('my_role', 'is_active_user', 'is_admin', 'can_edit_office', 'handle_new_user')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('drop function if exists %s cascade', r.sig);
  end loop;
end $$;

drop table if exists public.stock_count_lines, public.stock_counts,
  public.movement_lines, public.movements,
  public.test_trip_items, public.test_trips,
  public.school_stock, public.office_stock,
  public.school_robot_variants, public.kit_rule_choices, public.kit_rules,
  public.items cascade;
drop type if exists public.item_kind, public.rate_basis, public.trip_status, public.movement_kind cascade;

-- ---------------------------------------------------------------------
-- 1) สิทธิ์: แอดมินสูงสุด (super) นับเป็นแอดมินด้วย
-- ---------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() in ('admin', 'super'), false)
$$;

create or replace function public.is_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() = 'super', false)
$$;

create or replace function public.can_edit_office(p_office_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role in ('admin', 'super')
        or (p.role = 'staff' and (
              p.all_offices
              or exists (select 1 from public.profile_offices po
                         where po.user_id = p.id and po.office_id = p_office_id)))
      )
  )
$$;

-- บัญชีแอดมินคนแรก (เจ้าของเว็บ) เป็นแอดมินสูงสุด
update public.profiles set role = 'super' where username = 'system.call' and role = 'admin';

-- ---------------------------------------------------------------------
-- 2) ชนิดหุ่น / อุปกรณ์ / ชุดอุปกรณ์
-- ---------------------------------------------------------------------
create table public.robot_groups (
  key   text primary key check (key ~ '^[a-z0-9_]{1,20}$'),
  name  text not null,
  img   text not null,                                  -- ชื่อไฟล์รูปใน /robots/
  spare integer not null default 2 check (spare between 0 and 50),   -- ชุดสำรองตอนไปทดสอบ
  sort  integer not null default 0
);
comment on table public.robot_groups is 'ชนิดหุ่น 4 กลุ่ม (Code & Go มีหุ่น 2 แบบในกลุ่มเดียว)';

-- บรรทัดในชุดอุปกรณ์ (ตั้งที่หน้า ตั้งค่า → อุปกรณ์ของหุ่น)
create table public.kit_lines (
  id         uuid primary key default gen_random_uuid(),
  group_key  text not null references public.robot_groups (key),
  name       text not null check (length(trim(name)) between 1 and 60),
  unit       text not null default 'ชิ้น' check (length(trim(unit)) between 1 and 12),
  icon       text not null default 'box' check (icon ~ '^[a-z]{1,12}$'),
  mode       text not null default 'robot' check (mode in ('robot', 'trip')),   -- ต่อหุ่น 1 ตัว / ต่อครั้ง
  per        integer not null default 1 check (per between 1 and 999),
  for_code   text,                     -- ใช้กับหุ่นแบบไหน (code ของหุ่น) · null = ทุกแบบ
  note       text check (note is null or length(note) <= 120),
  sort       integer not null default 0,
  active     boolean not null default true,              -- false = ลบแล้ว (ซ่อน)
  created_at timestamptz not null default now()
);

-- ของที่นับสต็อกได้ (หุ่น + อุปกรณ์) · สนาม 1 บรรทัดมี 2 แบบ (ไวนิล / แผ่นรองเมาส์)
create table public.items (
  id          uuid primary key default gen_random_uuid(),
  code        text unique check (code ~ '^[a-z0-9_]{1,30}$'),   -- รหัสคงที่ของของตั้งต้น (ของที่เพิ่มทีหลังเป็น null ได้)
  group_key   text not null references public.robot_groups (key),
  kit_line_id uuid references public.kit_lines (id),
  name        text not null check (length(trim(name)) between 1 and 60),
  unit        text not null default 'ชิ้น',
  icon        text not null default 'box',
  is_robot    boolean not null default false,
  variant     integer not null default 0,     -- สนาม: 1 = ไวนิล (ใช้ก่อน), 2 = แผ่นรองเมาส์
  sort        integer not null default 0,
  active      boolean not null default true
);
create index items_group_idx on public.items (group_key, sort);
create index items_line_idx on public.items (kit_line_id);

-- ---------------------------------------------------------------------
-- 3) สต็อก
-- ---------------------------------------------------------------------
create table public.office_stock (
  office_id  text not null references public.offices (id),
  item_id    uuid not null references public.items (id),
  qty        integer not null default 0 check (qty >= 0),       -- อยู่ที่สำนักงาน
  out_qty    integer not null default 0 check (out_qty >= 0),   -- ไปทดสอบอยู่
  updated_at timestamptz not null default now(),
  primary key (office_id, item_id)
);

create table public.school_stock (
  school_id  uuid not null references public.schools (id),
  item_id    uuid not null references public.items (id),
  qty        integer not null default 0 check (qty >= 0),
  updated_at timestamptz not null default now(),
  primary key (school_id, item_id)
);

-- โรงเรียนที่ "บันทึกหุ่นแล้ว" (แยกจาก 0) — ไม่ยุ่งกับคอลัมน์ที่ดึงจาก edu
alter table public.schools
  add column if not exists robots_recorded_at timestamptz,
  add column if not exists robots_recorded_by uuid references public.profiles (id);

-- ---------------------------------------------------------------------
-- 4) รอบไปทดสอบ
-- ---------------------------------------------------------------------
create table public.trips (
  id            uuid primary key default gen_random_uuid(),
  office_id     text not null references public.offices (id),
  school_id     uuid not null references public.schools (id),
  group_key     text not null references public.robot_groups (key),
  classes       text[] not null default '{}',
  kids          integer not null default 0 check (kids >= 0),
  note          text check (note is null or length(note) <= 300),
  status        text not null default 'out' check (status in ('out', 'back', 'cancelled')),
  created_by    uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),
  closed_by     uuid references public.profiles (id),
  closed_at     timestamptz,
  cancel_reason text,
  out_log_id    bigint
);
create index trips_status_idx on public.trips (status, created_at);

create table public.trip_lines (
  trip_id uuid not null references public.trips (id) on delete cascade,
  item_id uuid not null references public.items (id),
  side    text not null check (side in ('ours', 'school')),   -- ours = จากสำนักงาน, school = ของโรงเรียนที่ใช้ร่วม
  qty     integer not null check (qty > 0),
  primary key (trip_id, item_id, side)
);

-- ---------------------------------------------------------------------
-- 5) ประวัติ (ทุกการบันทึก)
--   kind: count = อัปเดตสต็อก, move = โอนของ, give = ให้โรงเรียน, school = บันทึก/แก้หุ่นโรงเรียน,
--         out = ไปทดสอบ, tripedit = แก้รอบไปทดสอบ, back = หุ่นกลับครบ, cancel = ยกเลิกรายการ
--   log_lines.qty: count/school/tripedit = ตัวเลขใหม่ (before = เดิม) · อื่นๆ = จำนวน · back: before = ที่พาไป
-- ---------------------------------------------------------------------
create table public.logs (
  id            bigint generated always as identity primary key,
  kind          text not null check (kind in ('count', 'move', 'give', 'school', 'out', 'tripedit', 'back', 'cancel')),
  office_id     text references public.offices (id),
  to_office_id  text references public.offices (id),
  school_id     uuid references public.schools (id),
  trip_id       uuid references public.trips (id),
  group_key     text references public.robot_groups (key),
  note          text check (note is null or length(note) <= 300),
  first         boolean not null default false,
  ref_log_id    bigint references public.logs (id),
  cancelled_at  timestamptz,
  cancelled_by  uuid references public.profiles (id),
  cancel_reason text,
  created_by    uuid not null references public.profiles (id),
  created_at    timestamptz not null default now()
);
create index logs_created_idx on public.logs (created_at desc);
create index logs_office_idx on public.logs (office_id, created_at desc);
create index logs_to_office_idx on public.logs (to_office_id, created_at desc);

create table public.log_lines (
  log_id  bigint not null references public.logs (id) on delete cascade,
  item_id uuid not null references public.items (id),
  side    text not null default 'ours' check (side in ('ours', 'school')),
  qty     integer not null,
  before  integer,
  primary key (log_id, item_id, side)
);

alter table public.trips add constraint trips_out_log_fk foreign key (out_log_id) references public.logs (id);

-- ---------------------------------------------------------------------
-- 6) RLS + สิทธิ์ตาราง (อ่านอย่างเดียว · เขียนผ่านฟังก์ชัน)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['robot_groups','kit_lines','items','office_stock','school_stock','trips','trip_lines','logs','log_lines']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.%I for select to authenticated using ((select public.is_active_user()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------
-- 7) ตัวช่วยภายใน (เรียกจากหน้าเว็บไม่ได้)
-- ---------------------------------------------------------------------
create function public._fail(p_msg text) returns void
language plpgsql as $$ begin raise exception using message = p_msg, errcode = 'P0001'; end $$;

create function public._me() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null or not public.is_active_user() then perform public._fail('กรุณาเข้าสู่ระบบใหม่'); end if;
  return v;
end $$;

create function public._require_office(p_office text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._me();
  if p_office is null or not exists (select 1 from public.offices where id = p_office) then
    perform public._fail('ไม่พบสำนักงาน');
  end if;
  if not public.can_edit_office(p_office) then
    perform public._fail('บัญชีนี้บันทึกของสำนักงานนี้ไม่ได้');
  end if;
end $$;

create function public._clean_note(p_note text) returns text
language sql immutable as $$ select nullif(left(trim(coalesce(p_note, '')), 300), '') $$;

-- จองแถวสต็อกสำนักงาน (สร้างถ้ายังไม่มี) แล้วล็อกไว้กันบันทึกชนกัน
create function public._office_row(p_office text, p_item uuid) returns public.office_stock
language plpgsql security definer set search_path = '' as $$
declare r public.office_stock;
begin
  insert into public.office_stock (office_id, item_id) values (p_office, p_item) on conflict do nothing;
  select * into r from public.office_stock where office_id = p_office and item_id = p_item for update;
  return r;
end $$;

create function public._school_row(p_school uuid, p_item uuid) returns public.school_stock
language plpgsql security definer set search_path = '' as $$
declare r public.school_stock;
begin
  insert into public.school_stock (school_id, item_id) values (p_school, p_item) on conflict do nothing;
  select * into r from public.school_stock where school_id = p_school and item_id = p_item for update;
  return r;
end $$;

-- แปลง [{"item":"<uuid>","qty":N,...}] เป็นแถว · ตรวจว่าเป็นของที่มีจริง ตัวเลขไม่ติดลบ ไม่ซ้ำ
create function public._lines(p_lines jsonb)
returns table (item_id uuid, qty integer, before integer, back integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then perform public._fail('ข้อมูลรายการไม่ถูกต้อง'); end if;
  if jsonb_array_length(p_lines) > 200 then perform public._fail('รายการมากเกินไป'); end if;
  return query
    select (e ->> 'item')::uuid,
           (e ->> 'qty')::integer,
           (e ->> 'before')::integer,
           (e ->> 'back')::integer
    from jsonb_array_elements(p_lines) e;
exception when invalid_text_representation or numeric_value_out_of_range then
  perform public._fail('ข้อมูลรายการไม่ถูกต้อง');
end $$;

create function public._check_lines(p_lines jsonb, p_group text default null) returns void
language plpgsql stable security definer set search_path = '' as $$
declare bad int;
begin
  select count(*) into bad from public._lines(p_lines) l
  left join public.items i on i.id = l.item_id
  where i.id is null or l.qty is null or l.qty < 0 or l.qty > 100000
     or (p_group is not null and i.group_key <> p_group);
  if bad > 0 then perform public._fail('มีรายการของที่ไม่ถูกต้อง'); end if;
  select count(*) - count(distinct item_id) into bad from public._lines(p_lines);
  if bad > 0 then perform public._fail('มีของซ้ำในรายการ'); end if;
end $$;

-- ---------------------------------------------------------------------
-- 8) อัปเดตสต็อก (แก้ตัวเลขตรงๆ · ส่ง before มาด้วย กันบันทึกทับคนอื่น)
--    p_lines: [{"item":uuid,"qty":ใหม่,"before":เดิมที่เห็นบนจอ}]
-- ---------------------------------------------------------------------
create function public.stock_update(p_office text, p_lines jsonb, p_note text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := public._me(); l record; r public.office_stock; v_log bigint; v_groups text[]; n int := 0;
begin
  perform public._require_office(p_office);
  perform public._check_lines(p_lines);
  select array_agg(distinct i.group_key) into v_groups from public._lines(p_lines) x join public.items i on i.id = x.item_id;
  insert into public.logs (kind, office_id, group_key, note, created_by)
  values ('count', p_office, case when cardinality(v_groups) = 1 then v_groups[1] end, public._clean_note(p_note), me)
  returning id into v_log;
  for l in select * from public._lines(p_lines) loop
    r := public._office_row(p_office, l.item_id);
    if l.before is null or r.qty <> l.before then
      perform public._fail('ตัวเลขในระบบเปลี่ยนไปแล้ว (มีคนบันทึกระหว่างนี้) กรุณาโหลดหน้าใหม่แล้วกรอกอีกครั้ง');
    end if;
    if l.qty <> r.qty then
      update public.office_stock set qty = l.qty, updated_at = now() where office_id = p_office and item_id = l.item_id;
      insert into public.log_lines (log_id, item_id, qty, before) values (v_log, l.item_id, l.qty, r.qty);
      n := n + 1;
    end if;
  end loop;
  if n = 0 then perform public._fail('ยังไม่ได้แก้ตัวเลข'); end if;
  return v_log;
end $$;

-- ---------------------------------------------------------------------
-- 9) โอนของ (เข้าปลายทางทันที)   p_lines: [{"item":uuid,"qty":N}]
-- ---------------------------------------------------------------------
create function public.stock_move(p_from text, p_to text, p_lines jsonb, p_note text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := public._me(); l record; r public.office_stock; v_log bigint; v_groups text[]; n int := 0;
begin
  perform public._require_office(p_from);
  if p_to is null or p_to = p_from or not exists (select 1 from public.offices where id = p_to and active) then
    perform public._fail('เลือกสำนักงานปลายทางให้ถูกต้อง');
  end if;
  perform public._check_lines(p_lines);
  select array_agg(distinct i.group_key) into v_groups from public._lines(p_lines) x join public.items i on i.id = x.item_id where x.qty > 0;
  insert into public.logs (kind, office_id, to_office_id, group_key, note, created_by)
  values ('move', p_from, p_to, case when cardinality(v_groups) = 1 then v_groups[1] end, public._clean_note(p_note), me)
  returning id into v_log;
  for l in select * from public._lines(p_lines) where qty > 0 loop
    r := public._office_row(p_from, l.item_id);
    if r.qty < l.qty then
      perform public._fail(format('ของไม่พอ: %s มี %s', (select name from public.items where id = l.item_id), r.qty));
    end if;
    perform public._office_row(p_to, l.item_id);
    update public.office_stock set qty = qty - l.qty, updated_at = now() where office_id = p_from and item_id = l.item_id;
    update public.office_stock set qty = qty + l.qty, updated_at = now() where office_id = p_to and item_id = l.item_id;
    insert into public.log_lines (log_id, item_id, qty) values (v_log, l.item_id, l.qty);
    n := n + 1;
  end loop;
  if n = 0 then perform public._fail('ยังไม่ได้กรอกจำนวน'); end if;
  return v_log;
end $$;

-- ---------------------------------------------------------------------
-- 10) อัปเดตหุ่นโรงเรียน (+ ให้ของจากสต็อกสำนักงาน)
--     p_lines: [{"item":uuid,"qty":ใหม่,"before":เดิม}] · p_give = เพิ่มขึ้นแล้วตัดจากสต็อกสำนักงานของโรงเรียน
-- ---------------------------------------------------------------------
create function public.school_update(p_school uuid, p_lines jsonb, p_give boolean default false, p_note text default null)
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
  update public.schools set robots_recorded_at = now(), robots_recorded_by = me where id = p_school;
  return coalesce(v_give, v_rec);
end $$;

-- ---------------------------------------------------------------------
-- 11) ไปทดสอบ: ออกเดินทาง   p_lines: [{"item":uuid,"qty":N}] (ของจากสำนักงาน รวมชุดสำรองแล้ว)
--     ของโรงเรียนที่ใช้ร่วม = ตามที่บันทึกไว้ของหุ่นกลุ่มนี้ (แก้ในหน้านี้ไม่ได้)
-- ---------------------------------------------------------------------
create function public.trip_start(p_office text, p_school uuid, p_group text, p_classes text[], p_kids integer,
                                  p_lines jsonb, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := public._me(); l record; r public.office_stock; v_trip uuid; v_log bigint; n int := 0;
begin
  perform public._require_office(p_office);
  if not exists (select 1 from public.schools where id = p_school) then perform public._fail('ไม่พบโรงเรียน'); end if;
  if not exists (select 1 from public.robot_groups where key = p_group) then perform public._fail('ไม่พบชนิดหุ่น'); end if;
  perform public._check_lines(p_lines, p_group);
  if not exists (select 1 from public._lines(p_lines) x join public.items i on i.id = x.item_id where i.is_robot and x.qty > 0) then
    perform public._fail('ยังไม่ได้กรอกจำนวนหุ่น');
  end if;

  insert into public.trips (office_id, school_id, group_key, classes, kids, note, created_by)
  values (p_office, p_school, p_group, coalesce(p_classes, '{}'), greatest(coalesce(p_kids, 0), 0), public._clean_note(p_note), me)
  returning id into v_trip;
  insert into public.logs (kind, office_id, school_id, trip_id, group_key, note, created_by)
  values ('out', p_office, p_school, v_trip, p_group, public._clean_note(p_note), me) returning id into v_log;
  update public.trips set out_log_id = v_log where id = v_trip;

  for l in select * from public._lines(p_lines) where qty > 0 loop
    r := public._office_row(p_office, l.item_id);
    if r.qty < l.qty then
      perform public._fail(format('ของไม่พอ: %s มี %s', (select name from public.items where id = l.item_id), r.qty));
    end if;
    update public.office_stock set qty = qty - l.qty, out_qty = out_qty + l.qty, updated_at = now()
    where office_id = p_office and item_id = l.item_id;
    insert into public.trip_lines (trip_id, item_id, side, qty) values (v_trip, l.item_id, 'ours', l.qty);
    insert into public.log_lines (log_id, item_id, side, qty) values (v_log, l.item_id, 'ours', l.qty);
    n := n + 1;
  end loop;

  -- ของโรงเรียนที่ใช้ร่วม
  insert into public.trip_lines (trip_id, item_id, side, qty)
  select v_trip, ss.item_id, 'school', ss.qty from public.school_stock ss join public.items i on i.id = ss.item_id
  where ss.school_id = p_school and i.group_key = p_group and ss.qty > 0;
  insert into public.log_lines (log_id, item_id, side, qty)
  select v_log, item_id, 'school', qty from public.trip_lines where trip_id = v_trip and side = 'school';
  return v_trip;
end $$;

-- รอบที่กำลังไป + ตรวจสิทธิ์
create function public._open_trip(p_trip uuid) returns public.trips
language plpgsql security definer set search_path = '' as $$
declare t public.trips;
begin
  select * into t from public.trips where id = p_trip for update;
  if t.id is null then perform public._fail('ไม่พบรอบไปทดสอบ'); end if;
  if t.status <> 'out' then perform public._fail('รอบนี้ปิดไปแล้ว'); end if;
  perform public._require_office(t.office_id);
  return t;
end $$;

-- ---------------------------------------------------------------------
-- 12) แก้ไขรอบนี้ (แก้เฉพาะจำนวนที่พาไป · ปรับสต็อกตามส่วนต่าง)
-- ---------------------------------------------------------------------
create function public.trip_edit(p_trip uuid, p_lines jsonb, p_classes text[], p_kids integer, p_note text default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := public._me(); t public.trips; x record; r public.office_stock; v_log bigint; d int; n int := 0;
begin
  t := public._open_trip(p_trip);
  perform public._check_lines(p_lines, t.group_key);
  if not exists (select 1 from public._lines(p_lines) l join public.items i on i.id = l.item_id where i.is_robot and l.qty > 0) then
    perform public._fail('ต้องมีหุ่นอย่างน้อย 1 ตัว (ถ้าไม่ได้ไป ใช้ ยกเลิกรอบนี้)');
  end if;
  insert into public.logs (kind, office_id, school_id, trip_id, group_key, note, created_by)
  values ('tripedit', t.office_id, t.school_id, t.id, t.group_key, public._clean_note(p_note), me) returning id into v_log;

  for x in
    select coalesce(nw.item_id, od.item_id) as item_id, coalesce(nw.qty, 0) as new_q, coalesce(od.qty, 0) as old_q
    from (select item_id, qty from public._lines(p_lines)) nw
    full join (select item_id, qty from public.trip_lines where trip_id = t.id and side = 'ours') od on od.item_id = nw.item_id
  loop
    d := x.new_q - x.old_q;
    if d = 0 then continue; end if;
    r := public._office_row(t.office_id, x.item_id);
    if d > 0 and r.qty < d then
      perform public._fail(format('ของไม่พอ: %s มีเพิ่มได้อีก %s', (select name from public.items where id = x.item_id), r.qty));
    end if;
    update public.office_stock set qty = qty - d, out_qty = out_qty + d, updated_at = now()
    where office_id = t.office_id and item_id = x.item_id;
    if x.new_q = 0 then
      delete from public.trip_lines where trip_id = t.id and item_id = x.item_id and side = 'ours';
    else
      insert into public.trip_lines (trip_id, item_id, side, qty) values (t.id, x.item_id, 'ours', x.new_q)
      on conflict (trip_id, item_id, side) do update set qty = excluded.qty;
    end if;
    insert into public.log_lines (log_id, item_id, qty, before) values (v_log, x.item_id, x.new_q, x.old_q);
    n := n + 1;
  end loop;

  if n = 0 and public._clean_note(p_note) is not distinct from t.note
     and coalesce(p_classes, '{}') = t.classes then
    perform public._fail('ยังไม่ได้แก้อะไร');
  end if;
  update public.trips set classes = coalesce(p_classes, '{}'), kids = greatest(coalesce(p_kids, 0), 0),
         note = public._clean_note(p_note) where id = t.id;
  return v_log;
end $$;

-- ---------------------------------------------------------------------
-- 13) หุ่นกลับครบ / มีของขาด   p_lines = null → กลับครบทุกอย่าง · [{"item":uuid,"back":N}] → กลับเท่าที่นับได้
-- ---------------------------------------------------------------------
create function public.trip_back(p_trip uuid, p_lines jsonb default null, p_note text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := public._me(); t public.trips; x record; v_log bigint; v_back int; v_note text := public._clean_note(p_note);
begin
  t := public._open_trip(p_trip);
  if p_lines is not null then
    if exists (select 1 from public._lines(p_lines) l
               left join public.trip_lines tl on tl.trip_id = t.id and tl.item_id = l.item_id and tl.side = 'ours'
               where tl.item_id is null or l.back is null or l.back < 0 or l.back > tl.qty) then
      perform public._fail('จำนวนที่กลับมาไม่ถูกต้อง');
    end if;
  end if;
  insert into public.logs (kind, office_id, school_id, trip_id, group_key, note, created_by)
  values ('back', t.office_id, t.school_id, t.id, t.group_key, v_note, me) returning id into v_log;
  for x in select * from public.trip_lines where trip_id = t.id and side = 'ours' loop
    v_back := x.qty;
    if p_lines is not null then
      select coalesce(l.back, x.qty) into v_back from public._lines(p_lines) l where l.item_id = x.item_id;
      v_back := coalesce(v_back, x.qty);
    end if;
    perform public._office_row(t.office_id, x.item_id);
    update public.office_stock set qty = qty + v_back, out_qty = greatest(out_qty - x.qty, 0), updated_at = now()
    where office_id = t.office_id and item_id = x.item_id;
    insert into public.log_lines (log_id, item_id, side, qty, before) values (v_log, x.item_id, 'ours', v_back, x.qty);
  end loop;
  insert into public.log_lines (log_id, item_id, side, qty)
  select v_log, item_id, 'school', qty from public.trip_lines where trip_id = t.id and side = 'school';
  update public.trips set status = 'back', closed_by = me, closed_at = now() where id = t.id;
  return v_log;
end $$;

-- ---------------------------------------------------------------------
-- 14) ยกเลิกรอบนี้ (ไม่ได้ไปจริง) — ของทั้งหมดกลับเข้าสต็อก · รายการไปทดสอบเดิมขีดฆ่า
-- ---------------------------------------------------------------------
create function public.trip_cancel(p_trip uuid, p_reason text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := public._me(); t public.trips; x record; v_log bigint; v_reason text := public._clean_note(p_reason);
begin
  if v_reason is null then perform public._fail('กรุณาใส่เหตุผล'); end if;
  t := public._open_trip(p_trip);
  for x in select * from public.trip_lines where trip_id = t.id and side = 'ours' loop
    perform public._office_row(t.office_id, x.item_id);
    update public.office_stock set qty = qty + x.qty, out_qty = greatest(out_qty - x.qty, 0), updated_at = now()
    where office_id = t.office_id and item_id = x.item_id;
  end loop;
  update public.trips set status = 'cancelled', closed_by = me, closed_at = now(), cancel_reason = v_reason where id = t.id;
  update public.logs set cancelled_at = now(), cancelled_by = me, cancel_reason = v_reason where id = t.out_log_id;
  insert into public.logs (kind, office_id, school_id, trip_id, group_key, note, ref_log_id, created_by)
  values ('cancel', t.office_id, t.school_id, t.id, t.group_key, v_reason, t.out_log_id, me) returning id into v_log;
  insert into public.log_lines (log_id, item_id, side, qty)
  select v_log, item_id, 'ours', qty from public.trip_lines where trip_id = t.id and side = 'ours';
  return v_log;
end $$;

-- ---------------------------------------------------------------------
-- 15) ยกเลิกรายการในประวัติ (อัปเดตสต็อก / โอนของ) — ทำกลับด้าน ขีดฆ่าของเดิม ต้องใส่เหตุผล
--     แอดมิน: ทุกรายการ · เจ้าหน้าที่: เฉพาะของตัวเอง ภายในวันเดียวกัน (เวลาไทย)
-- ---------------------------------------------------------------------
create function public.log_cancel(p_log bigint, p_reason text) returns bigint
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
  select v_log, item_id, qty, before from public.log_lines where log_id = g.id;
  return v_log;
end $$;

-- ---------------------------------------------------------------------
-- 16) ตั้งค่าชุดอุปกรณ์ (แอดมิน) — เพิ่ม/แก้/ลบที่เดียว เปลี่ยนตามทุกหน้า
-- ---------------------------------------------------------------------
create function public.kit_line_save(p_id uuid, p_group text, p_name text, p_unit text, p_mode text, p_per integer,
                                     p_for_code text default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text := trim(coalesce(p_name, '')); v_unit text := trim(coalesce(p_unit, '')); k public.kit_lines;
begin
  perform public._me();
  if not public.is_admin() then perform public._fail('เฉพาะแอดมิน'); end if;
  if v_name = '' or length(v_name) > 60 then perform public._fail('กรุณาใส่ชื่ออุปกรณ์ (ไม่เกิน 60 ตัวอักษร)'); end if;
  if v_unit = '' then v_unit := 'ชิ้น'; end if;
  if length(v_unit) > 12 then perform public._fail('หน่วยยาวเกินไป'); end if;
  if p_mode not in ('robot', 'trip') then perform public._fail('เลือกแบบคิดจำนวน'); end if;
  if p_per is null or p_per < 1 or p_per > 999 then perform public._fail('จำนวนต้องอยู่ระหว่าง 1–999'); end if;
  if p_for_code is not null and not exists (select 1 from public.items where code = p_for_code and is_robot and group_key = p_group) then
    perform public._fail('เลือกแบบหุ่นให้ถูกต้อง');
  end if;

  if p_id is null then
    if not exists (select 1 from public.robot_groups where key = p_group) then perform public._fail('ไม่พบชนิดหุ่น'); end if;
    if exists (select 1 from public.items where group_key = p_group and active and name = v_name) then
      perform public._fail('มีอุปกรณ์ชื่อนี้อยู่แล้ว');
    end if;
    insert into public.kit_lines (group_key, name, unit, mode, per, for_code, note, sort)
    values (p_group, v_name, v_unit, p_mode, p_per, p_for_code, public._clean_note(p_note),
            coalesce((select max(sort) + 1 from public.kit_lines where group_key = p_group), 1))
    returning id into v_id;
    insert into public.items (group_key, kit_line_id, name, unit, icon, sort)
    values (p_group, v_id, v_name, v_unit, 'box', coalesce((select max(sort) + 1 from public.items where group_key = p_group), 1));
    return v_id;
  end if;

  select * into k from public.kit_lines where id = p_id and active for update;
  if k.id is null then perform public._fail('ไม่พบอุปกรณ์นี้'); end if;
  if exists (select 1 from public.items where group_key = k.group_key and active and name = v_name
             and kit_line_id is distinct from k.id) then
    perform public._fail('มีอุปกรณ์ชื่อนี้อยู่แล้ว');
  end if;
  update public.kit_lines set name = v_name, unit = v_unit, mode = p_mode, per = p_per, for_code = p_for_code,
         note = public._clean_note(p_note) where id = k.id;
  -- ของที่นับสต็อก: บรรทัดที่มีของชิ้นเดียว เปลี่ยนชื่อ+หน่วยตาม · สนาม (2 แบบ) เปลี่ยนแค่หน่วย
  if (select count(*) from public.items where kit_line_id = k.id) = 1 then
    update public.items set name = v_name, unit = v_unit where kit_line_id = k.id;
  else
    update public.items set unit = v_unit where kit_line_id = k.id;
  end if;
  return k.id;
end $$;

create function public.kit_line_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._me();
  if not public.is_admin() then perform public._fail('เฉพาะแอดมิน'); end if;
  update public.kit_lines set active = false where id = p_id and active;
  if not found then perform public._fail('ไม่พบอุปกรณ์นี้'); end if;
  update public.items set active = false where kit_line_id = p_id;
end $$;

create function public.group_spare_save(p_group text, p_spare integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._me();
  if not public.is_admin() then perform public._fail('เฉพาะแอดมิน'); end if;
  if p_spare is null or p_spare < 0 or p_spare > 50 then perform public._fail('ชุดสำรองต้องอยู่ระหว่าง 0–50'); end if;
  update public.robot_groups set spare = p_spare where key = p_group;
  if not found then perform public._fail('ไม่พบชนิดหุ่น'); end if;
end $$;

-- ---------------------------------------------------------------------
-- 17) สิทธิ์เรียกฟังก์ชัน: ตัวช่วยภายใน (ขึ้นต้น _) เรียกจากหน้าเว็บไม่ได้
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    if r.proname like '\_%' or r.proname = 'handle_new_user' then
      execute format('revoke all on function %s from authenticated', r.sig);
    else
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
  end loop;
end $$;
