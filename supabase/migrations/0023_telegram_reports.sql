begin;

create table public.telegram_report_settings (
  id boolean primary key default true check (id),
  user_id uuid not null references auth.users(id) on delete cascade,
  telegram_username text not null check (telegram_username ~ '^[a-z0-9_]{1,32}$'),
  hook_key_hash text not null check (hook_key_hash ~ '^[a-f0-9]{64}$')
);

alter table public.telegram_report_settings enable row level security;
revoke all on public.telegram_report_settings from public, anon, authenticated;
grant select on public.telegram_report_settings to service_role;

create table public.telegram_report_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint not null unique check (chat_id > 0),
  linked_at timestamptz not null default now()
);

create table public.telegram_report_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('day', 'week', 'month')),
  period_end date not null,
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed', 'uncertain')),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, period_end)
);

alter table public.telegram_report_links enable row level security;
alter table public.telegram_report_deliveries enable row level security;
revoke all on public.telegram_report_links, public.telegram_report_deliveries from public, anon, authenticated;
grant select, insert on public.telegram_report_links to service_role;
grant select, insert, update, delete on public.telegram_report_deliveries to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- The scheduler keeps the key in Vault. The function only reads its hash.
select vault.create_secret(
  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  'novigo_telegram_hook_key',
  'Private key for the Novigo Telegram reports scheduler'
)
where not exists (select 1 from vault.secrets where name = 'novigo_telegram_hook_key');

-- The job waits for a configured account before making any HTTP requests.
-- Jobs run under the database role that creates them through the SQL Editor.
select cron.schedule(
  'novigo-telegram-reports',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := 'https://tiskzzothxpunkxkogmx.supabase.co/functions/v1/novigo-telegram-reports',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-novigo-report-key', decrypted_secret),
      body := '{"mode":"scheduled"}'::jsonb,
      timeout_milliseconds := 30000
    )
    from vault.decrypted_secrets
    where name = 'novigo_telegram_hook_key' and length(decrypted_secret) = 64
      and exists (select 1 from public.telegram_report_settings where id)
      and extract(hour from now() at time zone 'Asia/Ho_Chi_Minh') between 8 and 10;
  $job$
);

commit;
