begin;

create table public.mym_quote_versions (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  request_id uuid references mym_private.requests(id) on delete cascade,
  channel text not null check (channel in ('portal', 'offsite')),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 64000
    and payload ?& array['subject', 'message', 'amount', 'currency', 'exchange_rate', 'min_hours', 'max_hours', 'rows']
    and jsonb_typeof(payload->'subject') = 'string'
    and char_length(btrim(payload->>'subject')) between 1 and 160
    and jsonb_typeof(payload->'message') = 'string'
    and char_length(btrim(payload->>'message')) between 1 and 5000
    and jsonb_typeof(payload->'currency') = 'string'
    and (payload->>'currency') ~ '^([A-Z]{3}|TOMAN)$'
    and jsonb_typeof(payload->'amount') = 'number' and payload->'amount' > '0'::jsonb
    and jsonb_typeof(payload->'exchange_rate') = 'number' and payload->'exchange_rate' > '0'::jsonb
    and jsonb_typeof(payload->'min_hours') = 'number' and payload->'min_hours' >= '0'::jsonb
    and jsonb_typeof(payload->'max_hours') = 'number' and payload->'max_hours' > '0'::jsonb
    and payload->'max_hours' >= payload->'min_hours'
    and jsonb_typeof(payload->'rows') = 'array'
  ),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'no_response')),
  actual_hours numeric check (actual_hours between 0 and 120000 and actual_hours = round(actual_hours, 2)),
  scope_changed boolean not null default false,
  revision bigint not null default 1,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  check (channel <> 'portal' or request_id is not null)
);
create index mym_quote_version_history on public.mym_quote_versions
  (owner_id, request_id, created_at desc, id desc);
create index mym_quote_version_request on public.mym_quote_versions(request_id) where request_id is not null;

alter table public.mym_quote_versions enable row level security;
revoke all on public.mym_quote_versions from public, anon, authenticated, service_role;
grant select on public.mym_quote_versions to authenticated;
grant insert (id, request_id, channel, payload) on public.mym_quote_versions to authenticated;
grant update (status, actual_hours, scope_changed) on public.mym_quote_versions to authenticated;

create policy mym_quote_version_owner on public.mym_quote_versions for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.mym_is_admin()))
  with check (owner_id = (select auth.uid()) and (select public.mym_is_admin()));

-- Reuse the consultation's locking and retry behavior in the transaction that records the quote.
create function mym_private.deliver_quote_version() returns trigger
language plpgsql security definer set search_path = '' as $$
declare approved_text text := btrim(new.payload->>'message');
begin
  if auth.uid() is null or new.owner_id is distinct from auth.uid() or not public.mym_is_admin() then
    raise insufficient_privilege;
  end if;
  if new.channel = 'portal' then
    perform public.mym_reply(new.request_id, new.id, approved_text);
    if not exists (
      select from mym_private.messages
      where id = new.id and request_id = new.request_id and author_id = new.owner_id and body = approved_text
    ) then
      raise exception 'quote_reply_conflict';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function mym_private.deliver_quote_version() from public, anon, authenticated, service_role;

create trigger mym_quote_version_delivery before insert on public.mym_quote_versions
  for each row execute function mym_private.deliver_quote_version();
create trigger mym_quote_version_revision before update on public.mym_quote_versions
  for each row execute function mym_private.bump_quote_draft_revision();

create function public.mym_record_quote_version(p_id uuid, p_request uuid, p_channel text, p_payload jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.mym_quote_versions(id, request_id, channel, payload)
    values(p_id, p_request, p_channel, p_payload)
    on conflict (id) do nothing;
  if not exists (
    select from public.mym_quote_versions
    where id = p_id and owner_id = auth.uid()
      and request_id is not distinct from p_request and channel = p_channel and payload = p_payload
  ) then
    raise exception 'quote_version_conflict';
  end if;
  return p_id;
end;
$$;
revoke all on function public.mym_record_quote_version(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.mym_record_quote_version(uuid, uuid, text, jsonb) to authenticated;

commit;
