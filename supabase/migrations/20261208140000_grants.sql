-- =====================================================================
-- Stock Hub — สิทธิ์เข้าถึงตาราง (Supabase project ใหม่ไม่ให้สิทธิ์ตารางอัตโนมัติ)
--   service_role  = ฟังก์ชันฝั่งเซิร์ฟเวอร์ (Edge Function) → ทำได้ทุกอย่าง
--   authenticated = ผู้ใช้ที่ล็อกอิน → อ่านได้ (RLS กรองอีกชั้น), แก้ได้เฉพาะตารางที่มีกฎให้แอดมินแก้
--   anon          = ไม่ได้ล็อกอิน → ไม่มีสิทธิ์
-- =====================================================================
grant usage on schema public to authenticated, service_role;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

grant select on all tables in schema public to authenticated;
grant insert, update on public.items, public.robot_types, public.kit_rules to authenticated;
grant delete on public.kit_rules to authenticated;

revoke all on all tables in schema public from anon;
