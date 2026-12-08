-- =====================================================================
-- Stock Hub — ตั้งเวลาดึงข้อมูลจาก EDU วันละครั้ง ตี 5 เวลาไทย (22:00 UTC)
-- ต้องมี secret ชื่อ 'sync_cron_secret' ใน Vault ก่อน (ค่าเดียวกับ Secret SYNC_CRON_SECRET ของ Edge Function)
--   สร้าง: select vault.create_secret('<ค่า>', 'sync_cron_secret');   ← อย่าเก็บค่าจริงในไฟล์นี้
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ลบงานเดิมถ้ามี (รันไฟล์นี้ซ้ำได้)
select cron.unschedule(jobid) from cron.job where jobname = 'sync-edu-directory';

select cron.schedule(
  'sync-edu-directory',
  '0 22 * * *',
  $$
  select net.http_post(
    url := 'https://rmimhijfalezzjktlwku.supabase.co/functions/v1/sync-directory',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
