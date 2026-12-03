begin;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
revoke all on all tables in schema net from public, anon, authenticated;

create function mym_private.dispatch_request_notifications() returns void
language plpgsql set search_path = '' as $$
declare worker_key text;
begin
  if not exists (
    select from mym_private.request_notifications
    where state = 'pending' and next_attempt_at <= now()
  ) then return; end if;

  select decrypted_secret into worker_key
    from vault.decrypted_secrets where name = 'mym_notification_worker_key';
  if worker_key is null then return; end if;

  perform net.http_post(
    url := 'https://www.mym.name/api/request-notifications/',
    headers := jsonb_build_object('Authorization', 'Bearer ' || worker_key, 'Content-Type', 'application/json'),
    body := '{}'::jsonb, timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function mym_private.dispatch_request_notifications() from public, anon, authenticated, service_role;

select cron.schedule('mym-request-notifications', '* * * * *',
  'select mym_private.dispatch_request_notifications()');

commit;
