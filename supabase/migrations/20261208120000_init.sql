-- =====================================================================
-- Stock Hub — โครงฐานข้อมูลเริ่มต้น (ขั้นที่ 3)
-- รันครั้งเดียวใน Supabase > SQL Editor ของ project ใหม่ของเว็บคลัง
-- ไฟล์นี้: สร้างตาราง + สิทธิ์การอ่าน (RLS) + ฟังก์ชันช่วยตรวจสิทธิ์
-- การ "บันทึก" (ย้ายของ ไปทดสอบ ตรวจนับ ฯลฯ) จะเพิ่มเป็นฟังก์ชันทีละหน้าในขั้นที่ 5
-- =====================================================================

-- ---------- ชนิดข้อมูล ----------
create type public.user_role as enum ('admin', 'staff', 'viewer');      -- แอดมิน / เจ้าหน้าที่ / ดูอย่างเดียว
create type public.item_kind as enum ('loan', 'give');                   -- ยืมแล้วกลับ / ให้แล้วไม่กลับ
create type public.rate_basis as enum ('student', 'item');               -- คิดต่อเด็ก / คิดต่ออุปกรณ์อื่น
create type public.trip_status as enum ('scheduled', 'out', 'returned', 'cancelled');
create type public.movement_kind as enum (
  'transfer',        -- ย้ายของระหว่างสำนักงาน
  'give_school',     -- ให้ของโรงเรียน
  'replace_broken',  -- เปลี่ยนหุ่นเสียให้โรงเรียน
  'test_out',        -- ออกไปทดสอบ
  'test_return',     -- กลับจากทดสอบ
  'count',           -- ตรวจนับ (ปรับตัวเลขตามที่นับได้)
  'receive',         -- รับของใหม่เข้าสำนักงาน
  'adjust'           -- แอดมินแก้ตัวเลข
);

-- ---------- ผู้ใช้ ----------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  display_name text not null check (length(trim(display_name)) > 0),
  role         public.user_role not null default 'viewer',
  all_offices  boolean not null default false,   -- เจ้าหน้าที่ดูแลทุกสำนักงาน
  active       boolean not null default false,   -- บัญชีใหม่ยังใช้ไม่ได้จนแอดมินเปิด
  created_at   timestamptz not null default now()
);
comment on table public.profiles is 'บัญชีผู้ใช้ ล็อกอินด้วยไอดี (อีเมลภายในคือ <ไอดี>@stockhub.local)';

-- ---------- สำนักงาน / โรงเรียน (สำเนาจาก edu) ----------
create table public.offices (
  id        text primary key,          -- office_id จาก edu
  name      text not null,
  active    boolean not null default true,
  synced_at timestamptz
);

create table public.profile_offices (    -- สำนักงานที่เจ้าหน้าที่แต่ละคนดูแล (ได้หลายแห่ง)
  user_id   uuid not null references public.profiles (id) on delete cascade,
  office_id text not null references public.offices (id) on delete cascade,
  primary key (user_id, office_id)
);

create table public.schools (
  id            uuid primary key default gen_random_uuid(),
  edu_school_id text unique,              -- school_id จาก edu
  name          text not null,
  office_id     text references public.offices (id),
  academic_year text,
  term          text,
  student_count integer not null default 0 check (student_count >= 0),
  robot_types   text[] not null default '{}',   -- ชนิดหุ่นที่โรงเรียนใช้ (จาก edu)
  active        boolean not null default true,
  synced_at     timestamptz
);
create index schools_office_idx on public.schools (office_id);

create table public.classrooms (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.schools (id) on delete cascade,
  edu_classroom_id text unique,
  name             text not null,
  student_count    integer not null default 0 check (student_count >= 0),
  active           boolean not null default true
);
create index classrooms_school_idx on public.classrooms (school_id);

create table public.sync_runs (           -- ประวัติการดึงข้อมูลจาก edu
  id           bigint generated always as identity primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text not null default 'running' check (status in ('running', 'success', 'error')),
  message      text,
  office_count integer,
  school_count integer,
  classroom_count integer,
  triggered_by uuid references public.profiles (id)   -- null = ดึงอัตโนมัติตามเวลา
);

-- ---------- อุปกรณ์ / ชุดอุปกรณ์ต่อชนิดหุ่น ----------
create table public.robot_types (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,          -- ต้องตรงกับชื่อใน robot_types ของ edu
  active     boolean not null default true,
  sort_order integer not null default 0
);

create table public.items (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  unit       text not null default 'ชิ้น',
  project    text not null default 'robotics' check (project in ('robotics', 'jinta')),
  kind       public.item_kind not null default 'loan',
  active     boolean not null default true,       -- false = ซ่อน
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- กติกาคำนวณ: ชนิดหุ่นนี้ ใช้อุปกรณ์นี้ qty ชิ้น ต่อ per (เด็ก หรือ อุปกรณ์ base)
-- เช่น Botley: หุ่น 1 ต่อเด็ก 1 / ถ่าน 3 ต่อหุ่น 1 / ถ่าน 2 ต่อรีโมท 1
create table public.kit_rules (
  id            uuid primary key default gen_random_uuid(),
  robot_type_id uuid not null references public.robot_types (id) on delete cascade,
  item_id       uuid not null references public.items (id) on delete cascade,
  basis         public.rate_basis not null,
  base_item_id  uuid references public.items (id) on delete cascade,
  qty           numeric(10, 2) not null check (qty > 0),
  per           numeric(10, 2) not null default 1 check (per > 0),
  check (
    (basis = 'student' and base_item_id is null)
    or (basis = 'item' and base_item_id is not null and base_item_id <> item_id)
  ),
  unique nulls not distinct (robot_type_id, item_id, basis, base_item_id)
);

-- ---------- ตัวเลขสต็อก ----------
-- ของในสำนักงาน: "ทั้งหมด" (ตอนตรวจนับ) = good + broken  /  testing = ออกไปทดสอบอยู่ (ไม่นับตอนตรวจนับ)
create table public.office_stock (
  office_id  text not null references public.offices (id),
  item_id    uuid not null references public.items (id),
  good       integer not null default 0 check (good >= 0),
  broken     integer not null default 0 check (broken >= 0),
  testing    integer not null default 0 check (testing >= 0),
  updated_at timestamptz not null default now(),
  primary key (office_id, item_id)
);

-- ของที่เป็นของโรงเรียนแล้ว (ให้ไปถาวร)
create table public.school_stock (
  school_id  uuid not null references public.schools (id),
  item_id    uuid not null references public.items (id),
  qty        integer not null default 0 check (qty >= 0),
  broken     integer not null default 0 check (broken >= 0),
  updated_at timestamptz not null default now(),
  primary key (school_id, item_id)
);

-- ---------- นัดไปทดสอบ ----------
create table public.test_trips (
  id                   uuid primary key default gen_random_uuid(),
  school_id            uuid not null references public.schools (id),
  office_id            text not null references public.offices (id),
  scheduled_date       date not null,
  expected_return_date date,
  status               public.trip_status not null default 'scheduled',
  mode                 text not null default 'largest_room' check (mode in ('largest_room', 'all_rooms')),
  classroom_ids        uuid[] not null default '{}',
  student_basis        integer not null default 0 check (student_basis >= 0),  -- จำนวนเด็กที่ใช้คำนวณ
  note                 text,
  created_by           uuid not null references public.profiles (id),
  created_at           timestamptz not null default now(),
  out_by               uuid references public.profiles (id),
  out_at               timestamptz,
  returned_by          uuid references public.profiles (id),
  returned_at          timestamptz
);
create index test_trips_status_idx on public.test_trips (status, scheduled_date);

create table public.test_trip_items (
  trip_id         uuid not null references public.test_trips (id) on delete cascade,
  item_id         uuid not null references public.items (id),
  needed          integer not null default 0 check (needed >= 0),   -- ต้องใช้
  school_has      integer not null default 0 check (school_has >= 0),
  planned         integer not null default 0 check (planned >= 0),  -- ต้องพาจากสำนักงาน (แก้ได้)
  taken           integer check (taken >= 0),                       -- พาไปจริง
  returned_good   integer check (returned_good >= 0),
  returned_broken integer check (returned_broken >= 0),
  lost            integer check (lost >= 0),
  primary key (trip_id, item_id)
);

-- ---------- ประวัติการเคลื่อนไหวของของ ----------
create table public.movements (
  id             bigint generated always as identity primary key,
  kind           public.movement_kind not null,
  from_office_id text references public.offices (id),
  to_office_id   text references public.offices (id),
  school_id      uuid references public.schools (id),
  trip_id        uuid references public.test_trips (id),
  note           text,
  created_by     uuid not null references public.profiles (id),   -- ใครบันทึก
  created_at     timestamptz not null default now()
);
create index movements_created_idx on public.movements (created_at desc);

create table public.movement_lines (
  id          bigint generated always as identity primary key,
  movement_id bigint not null references public.movements (id) on delete cascade,
  item_id     uuid not null references public.items (id),
  qty         integer not null default 0,           -- จำนวน (ตรวจนับ/แก้ตัวเลข = ส่วนต่าง บวกหรือลบได้)
  broken_qty  integer not null default 0,
  lost_qty    integer not null default 0 check (lost_qty >= 0)
);
create index movement_lines_movement_idx on public.movement_lines (movement_id);

-- ---------- ตรวจนับ ----------
create table public.stock_counts (
  id         uuid primary key default gen_random_uuid(),
  office_id  text not null references public.offices (id),
  note       text,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.stock_count_lines (
  count_id       uuid not null references public.stock_counts (id) on delete cascade,
  item_id        uuid not null references public.items (id),
  system_total   integer not null,    -- ตัวเลขในระบบก่อนนับ (good + broken)
  system_broken  integer not null,
  counted_total  integer not null check (counted_total >= 0),
  counted_broken integer not null check (counted_broken >= 0 and counted_broken <= counted_total),
  primary key (count_id, item_id)
);

-- =====================================================================
-- ฟังก์ชันช่วยตรวจสิทธิ์ (ใช้ในกฎ RLS และฟังก์ชันบันทึกในขั้นถัดไป)
-- =====================================================================
create function public.my_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active
$$;

create function public.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active)
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

-- บันทึกเรื่องของสำนักงานนี้ได้ไหม: แอดมิน หรือ เจ้าหน้าที่ที่ดูแลสำนักงานนี้ (หรือดูแลทุกแห่ง)
create function public.can_edit_office(p_office_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role = 'admin'
        or (p.role = 'staff' and (
              p.all_offices
              or exists (select 1 from public.profile_offices po
                         where po.user_id = p.id and po.office_id = p_office_id)))
      )
  )
$$;

revoke execute on function public.my_role(), public.is_active_user(), public.is_admin(),
  public.can_edit_office(text) from public, anon;
grant execute on function public.my_role(), public.is_active_user(), public.is_admin(),
  public.can_edit_office(text) to authenticated;

-- สร้างแถวใน profiles อัตโนมัติเมื่อมีบัญชีใหม่ (ยังใช้ไม่ได้จนกว่าแอดมินเปิด active)
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_username text := lower(coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1)));
begin
  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), v_username));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
-- RLS: ทุกตารางปิดไว้ก่อน แล้วเปิดเฉพาะที่จำเป็น
--   อ่าน: ผู้ใช้ที่ล็อกอินและบัญชีเปิดใช้งาน อ่านได้ทุกตาราง
--   เขียน: แอดมินแก้ "รายการอุปกรณ์ / ชนิดหุ่น / อัตรา" ได้โดยตรง
--          อย่างอื่น (ตัวเลขสต็อก ประวัติ นัด ตรวจนับ บัญชีผู้ใช้) เขียนผ่านฟังก์ชันฝั่งเซิร์ฟเวอร์เท่านั้น
-- =====================================================================
alter table public.profiles          enable row level security;
alter table public.profile_offices   enable row level security;
alter table public.offices           enable row level security;
alter table public.schools           enable row level security;
alter table public.classrooms        enable row level security;
alter table public.sync_runs         enable row level security;
alter table public.robot_types       enable row level security;
alter table public.items             enable row level security;
alter table public.kit_rules         enable row level security;
alter table public.office_stock      enable row level security;
alter table public.school_stock      enable row level security;
alter table public.test_trips        enable row level security;
alter table public.test_trip_items   enable row level security;
alter table public.movements         enable row level security;
alter table public.movement_lines    enable row level security;
alter table public.stock_counts      enable row level security;
alter table public.stock_count_lines enable row level security;

-- ดูบัญชีตัวเองได้เสมอ (เพื่อให้หน้าเว็บบอกได้ว่า "บัญชีถูกปิด")
create policy "อ่านบัญชีตัวเอง" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.profiles
  for select to authenticated using ((select public.is_active_user()));

create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.profile_offices   for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.offices           for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.schools           for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.classrooms        for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.sync_runs         for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.robot_types       for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.items             for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.kit_rules         for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.office_stock      for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.school_stock      for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.test_trips        for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.test_trip_items   for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.movements         for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.movement_lines    for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.stock_counts      for select to authenticated using ((select public.is_active_user()));
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.stock_count_lines for select to authenticated using ((select public.is_active_user()));

-- แอดมินจัดการรายการอุปกรณ์ / ชนิดหุ่น / อัตราคำนวณ ได้โดยตรง
create policy "แอดมินเพิ่ม" on public.items       for insert to authenticated with check ((select public.is_admin()));
create policy "แอดมินแก้"   on public.items       for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "แอดมินเพิ่ม" on public.robot_types for insert to authenticated with check ((select public.is_admin()));
create policy "แอดมินแก้"   on public.robot_types for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "แอดมินเพิ่ม" on public.kit_rules   for insert to authenticated with check ((select public.is_admin()));
create policy "แอดมินแก้"   on public.kit_rules   for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "แอดมินลบ"    on public.kit_rules   for delete to authenticated using ((select public.is_admin()));

-- คนที่ยังไม่ล็อกอิน (anon) ไม่ต้องเห็นอะไรเลย
revoke all on all tables in schema public from anon;
