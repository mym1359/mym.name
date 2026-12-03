begin;

create table mym_private.notification_worker (
  singleton boolean primary key default true check (singleton),
  digest bytea not null check (octet_length(digest) = 32)
);
alter table mym_private.notification_worker enable row level security;
revoke all on mym_private.notification_worker from public, anon, authenticated, service_role;

create table mym_private.request_notifications (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references mym_private.requests(id) on delete cascade,
  channel text not null check (channel in ('email', 'telegram', 'whatsapp')),
  state text not null default 'pending' check (state in ('pending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 8),
  next_attempt_at timestamptz not null default now(),
  lease_id uuid,
  sent_at timestamptz,
  unique (request_id, channel)
);
create index mym_request_notification_pending
  on mym_private.request_notifications(channel, next_attempt_at, id) where state = 'pending';
alter table mym_private.request_notifications enable row level security;
revoke all on mym_private.request_notifications from public, anon, authenticated, service_role;

create function mym_private.queue_request_notifications() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into mym_private.request_notifications(request_id, channel)
    values (new.id, 'email'), (new.id, 'telegram'), (new.id, 'whatsapp')
    on conflict (request_id, channel) do nothing;
  return new;
end;
$$;
revoke all on function mym_private.queue_request_notifications() from public, anon, authenticated, service_role;
create trigger mym_queue_request_notifications after insert on mym_private.requests
  for each row execute function mym_private.queue_request_notifications();

create function mym_private.verify_notification_worker(p_key text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists (
    select from mym_private.notification_worker where digest = sha256(convert_to(p_key, 'UTF8'))
  ) then
    raise insufficient_privilege;
  end if;
end;
$$;
revoke all on function mym_private.verify_notification_worker(text) from public, anon, authenticated, service_role;

create function public.mym_claim_request_notifications(p_key text, p_channels text[])
returns table (id uuid, lease_id uuid, channel text, request_id uuid, subject text, topic text,
  client_email text, body text, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform mym_private.verify_notification_worker(p_key);
  update mym_private.request_notifications as n
  set state = 'failed', lease_id = null
  where n.state = 'pending' and n.attempts >= 8 and n.next_attempt_at <= now();
  return query
    with candidates as (
      select n.id from mym_private.request_notifications n
      where n.state = 'pending' and n.attempts < 8 and n.next_attempt_at <= now()
        and n.channel = any(p_channels)
      order by n.next_attempt_at, n.id
      limit 12 for update skip locked
    ), leased as (
      update mym_private.request_notifications as n
        set lease_id = gen_random_uuid(), next_attempt_at = now() + interval '2 minutes', attempts = n.attempts + 1
        from candidates c where n.id = c.id
        returning n.id, n.lease_id, n.channel, n.request_id
    )
    select l.id, l.lease_id, l.channel, r.id, r.subject, r.topic, u.email::text, m.body, r.created_at
    from leased l
    join mym_private.requests r on r.id = l.request_id
    join auth.users u on u.id = r.owner_id
    cross join lateral (
      select msg.body from mym_private.messages msg
      where msg.request_id = r.id and not msg.advisor
      order by msg.seq limit 1
    ) m;
end;
$$;

create function public.mym_finish_request_notification(p_key text, p_id uuid, p_lease uuid, p_sent boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  perform mym_private.verify_notification_worker(p_key);
  if p_sent is null then raise invalid_parameter_value; end if;
  update mym_private.request_notifications n
  set state = case when p_sent then 'sent' when n.attempts >= 8 then 'failed' else 'pending' end,
      sent_at = case when p_sent then now() end, lease_id = null,
      next_attempt_at = now() + least(60, power(2, n.attempts)) * interval '1 minute'
  where n.id = p_id and n.lease_id = p_lease and n.state = 'pending';
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.mym_claim_request_notifications(text,text[]),
  public.mym_finish_request_notification(text,uuid,uuid,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.mym_claim_request_notifications(text,text[]),
  public.mym_finish_request_notification(text,uuid,uuid,boolean) to anon;

-- Preserve the existing visibility rules and allow authenticated notification links to locate one request.
create or replace function public.mym_list_requests(p_status text default '',p_search text default '',p_offset int default 0,p_own_only boolean default false)
returns table(id uuid,subject text,topic text,status text,updated_at timestamptz,client_email text)
language sql stable security definer set search_path='' as $$
  select r.id,r.subject,r.topic,r.status,r.updated_at,u.email::text
  from mym_private.requests r join auth.users u on u.id=r.owner_id
  where (r.owner_id=auth.uid() or (not p_own_only and public.mym_is_admin()))
    and (p_status='' or r.status=p_status)
    and (coalesce(p_search,'')='' or r.id::text=lower(p_search)
      or strpos(lower(r.subject),lower(left(p_search,160)))>0
      or strpos(lower(u.email),lower(left(p_search,160)))>0)
  order by r.updated_at desc,r.id limit 16 offset greatest(coalesce(p_offset,0),0);
$$;

commit;
