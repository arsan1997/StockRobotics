-- =====================================================================
-- Stock Hub — รุ่นของชนิดหุ่นที่แต่ละโรงเรียนใช้ (เช่น Code & Go ใส่ถ่าน / ชาร์จ)
-- edu ส่งมาแค่ "Code & Go" → แอดมิน/เจ้าหน้าที่เลือกรุ่นให้ในหน้า "โรงเรียน / สำนักงาน"
-- ผูกกับ schools.id (ดึงข้อมูลจาก edu ใหม่ id เดิมไม่เปลี่ยน → รุ่นที่เลือกไว้ไม่หาย)
-- 1 โรงเรียน เลือกได้ 1 รุ่น ต่อ 1 ชื่อหุ่นใน edu
-- =====================================================================

create table public.school_robot_variants (
  school_id     uuid not null references public.schools (id) on delete cascade,
  edu_name      text not null,
  robot_type_id uuid not null references public.robot_types (id) on delete cascade,
  updated_by    uuid references public.profiles (id),
  updated_at    timestamptz not null default now(),
  primary key (school_id, edu_name)
);
create index school_robot_variants_type_idx on public.school_robot_variants (robot_type_id);

alter table public.school_robot_variants enable row level security;
create policy "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.school_robot_variants
  for select to authenticated using ((select public.is_active_user()));
grant select on public.school_robot_variants to authenticated;
grant all on public.school_robot_variants to service_role;
revoke all on public.school_robot_variants from anon;

-- เลือก/เปลี่ยนรุ่น (p_robot_type_id = null คือ ล้างการเลือก)
-- แอดมิน หรือ เจ้าหน้าที่ที่ดูแลสำนักงานของโรงเรียนนี้เท่านั้น
create or replace function public.set_school_robot_variant(
  p_school_id uuid, p_edu_name text, p_robot_type_id uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_office text;
  v_types text[];
begin
  select office_id, robot_types into v_office, v_types from public.schools where id = p_school_id;
  if not found then raise exception 'ไม่พบโรงเรียนนี้' using errcode = 'P0002'; end if;
  if not public.can_edit_office(v_office) then
    raise exception 'ไม่มีสิทธิ์แก้โรงเรียนของสำนักงานนี้' using errcode = '42501';
  end if;
  if not (p_edu_name = any (v_types)) then
    raise exception 'โรงเรียนนี้ไม่ได้ใช้หุ่น %', p_edu_name using errcode = '22023';
  end if;

  if p_robot_type_id is null then
    delete from public.school_robot_variants where school_id = p_school_id and edu_name = p_edu_name;
    return;
  end if;

  if not exists (select 1 from public.robot_types
                 where id = p_robot_type_id and edu_name = p_edu_name and variant is not null and active) then
    raise exception 'รุ่นที่เลือกไม่ตรงกับหุ่น %', p_edu_name using errcode = '22023';
  end if;

  insert into public.school_robot_variants (school_id, edu_name, robot_type_id, updated_by, updated_at)
  values (p_school_id, p_edu_name, p_robot_type_id, auth.uid(), now())
  on conflict (school_id, edu_name) do update
    set robot_type_id = excluded.robot_type_id, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
end $$;

revoke all on function public.set_school_robot_variant(uuid, text, uuid) from public, anon;
grant execute on function public.set_school_robot_variant(uuid, text, uuid) to authenticated;
