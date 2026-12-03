begin;

create table mym_private.notification_wakeups (
  nonce uuid primary key,
  expires_at timestamptz not null
);
alter table mym_private.notification_wakeups enable row level security;
revoke all on mym_private.notification_wakeups from public, anon, authenticated, service_role;

create function public.mym_consume_request_notification_wakeup(p_key text, p_nonce uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare used_nonce uuid;
begin
  perform mym_private.verify_notification_worker(p_key);
  delete from mym_private.notification_wakeups
  where nonce = p_nonce and expires_at >= now()
  returning nonce into used_nonce;
  return used_nonce is not null;
end;
$$;
revoke all on function public.mym_consume_request_notification_wakeup(text,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.mym_consume_request_notification_wakeup(text,uuid) to anon;

-- pg_net receives only a short-lived, single-use wake-up proof. The worker key stays in Vault.
create or replace function mym_private.dispatch_request_notifications() returns void
language plpgsql set search_path = '' as $$
declare worker_key text; wakeup uuid; signature text;
begin
  delete from mym_private.notification_wakeups where expires_at < now();
  if not exists (
    select from mym_private.request_notifications
    where state = 'pending' and next_attempt_at <= now()
  ) then return; end if;

  select decrypted_secret into worker_key
    from vault.decrypted_secrets where name = 'mym_notification_worker_key';
  if worker_key is null then return; end if;

  wakeup := gen_random_uuid();
  signature := encode(extensions.hmac(convert_to(wakeup::text, 'UTF8'),
    convert_to(worker_key, 'UTF8'), 'sha256'), 'hex');
  insert into mym_private.notification_wakeups (nonce, expires_at)
    values (wakeup, now() + interval '90 seconds');
  perform net.http_post(
    url := 'https://www.mym.name/api/request-notifications/',
    headers := jsonb_build_object('Authorization', 'MYM-Wakeup ' || wakeup::text || '.' || signature,
      'Content-Type', 'application/json'),
    body := '{}'::jsonb, timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function mym_private.dispatch_request_notifications() from public, anon, authenticated, service_role;

commit;
