-- =====================================================================
-- v2 ความเป็นส่วนตัวของบัญชี (12 ธ.ค. 2026) — รันซ้ำได้
--   เดิม: ผู้ใช้ทุกคนอ่าน profiles ได้ทุกแถว (เห็นไอดีล็อกอิน/สิทธิ์ของทุกคน)
--   ใหม่: อ่านได้เฉพาะบัญชีตัวเอง · แอดมินสูงสุดอ่านได้ทุกบัญชี
--         ชื่อที่แสดง (ไว้ขึ้นในประวัติว่าใครทำ) อ่านผ่านฟังก์ชัน people_names() เท่านั้น
-- =====================================================================

drop policy if exists "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.profiles;
drop policy if exists "แอดมินสูงสุดอ่านได้ทุกบัญชี" on public.profiles;
create policy "แอดมินสูงสุดอ่านได้ทุกบัญชี" on public.profiles
  for select to authenticated using ((select public.is_super()));
-- (policy "อ่านบัญชีตัวเอง" จาก init.sql ยังอยู่ — ทุกคนอ่านแถวของตัวเองได้)

drop policy if exists "ผู้ใช้ที่เปิดใช้งานอ่านได้" on public.profile_offices;
drop policy if exists "อ่านของตัวเอง หรือแอดมินสูงสุด" on public.profile_offices;
create policy "อ่านของตัวเอง หรือแอดมินสูงสุด" on public.profile_offices
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_super()));

-- ชื่อที่แสดงของทุกบัญชี (ไม่มีไอดี/สิทธิ์) สำหรับผู้ใช้ที่เปิดใช้งาน
create or replace function public.people_names()
returns table (id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name from public.profiles p where public.is_active_user()
$$;
revoke all on function public.people_names() from public, anon;
grant execute on function public.people_names() to authenticated;
