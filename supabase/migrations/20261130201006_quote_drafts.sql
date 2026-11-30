begin;

create table public.mym_quote_drafts (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  request_id uuid references mym_private.requests(id) on delete cascade,
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 64000
  ),
  subject text generated always as (left(payload->>'subject', 160)) stored,
  revision bigint not null default 1,
  updated_at timestamptz not null default statement_timestamp(),
  unique (owner_id, request_id)
);
create index mym_quote_draft_manual_order on public.mym_quote_drafts
  (owner_id, updated_at desc, id) where request_id is null;

alter table public.mym_quote_drafts enable row level security;

revoke all on public.mym_quote_drafts from public, anon, authenticated, service_role;
grant select on public.mym_quote_drafts to authenticated;
grant insert (id, request_id, payload), update (payload) on public.mym_quote_drafts to authenticated;

create policy mym_quote_draft_owner on public.mym_quote_drafts for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.mym_is_admin()))
  with check (owner_id = (select auth.uid()) and (select public.mym_is_admin()));

create function mym_private.bump_quote_draft_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := statement_timestamp();
  return new;
end;
$$;
revoke all on function mym_private.bump_quote_draft_revision() from public, anon, authenticated, service_role;
create trigger mym_quote_draft_revision before update on public.mym_quote_drafts
  for each row execute function mym_private.bump_quote_draft_revision();

commit;
