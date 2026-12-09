begin;

create table mym_private.telegram_consult_chats (
  chat_key text primary key,
  history jsonb not null,
  expires_at timestamptz not null
);
create index telegram_consult_chat_expiration on mym_private.telegram_consult_chats(expires_at);

create table mym_private.telegram_consult_updates (
  update_key text primary key,
  chat_key text not null,
  lease_id uuid,
  lease_until timestamptz,
  plan jsonb,
  sent integer not null default 0,
  complete boolean not null default false,
  expires_at timestamptz not null default now() + interval '2 days'
);
create index telegram_consult_update_expiration on mym_private.telegram_consult_updates(expires_at);

alter table mym_private.telegram_consult_chats enable row level security;
alter table mym_private.telegram_consult_updates enable row level security;
revoke all on mym_private.telegram_consult_chats, mym_private.telegram_consult_updates
  from public, anon, authenticated, service_role;

create function public.mym_telegram_consult_state(
  p_token text, p_action text, p_update text, p_chat text,
  p_lease uuid default null, p_payload jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  job mym_private.telegram_consult_updates;
  previous jsonb;
  step integer;
begin
  if p_token is null or length(p_token) <> 64 or not exists (
    select from mym_private.collector where digest = sha256(convert_to(p_token, 'UTF8'))
  ) then raise insufficient_privilege; end if;
  if p_update is null or p_update !~ '^[0-9]{1,20}:[0-9]{1,20}$'
    or p_chat is null or p_chat !~ '^[a-f0-9]{64}$'
  then raise invalid_parameter_value; end if;

  if p_action = 'claim' then
    delete from mym_private.telegram_consult_chats where expires_at < now();
    delete from mym_private.telegram_consult_updates where expires_at < now();
    insert into mym_private.telegram_consult_updates(update_key, chat_key)
      values (p_update, p_chat) on conflict do nothing;
  end if;

  select * into job from mym_private.telegram_consult_updates
    where update_key = p_update for update;
  if not found or job.chat_key is distinct from p_chat then raise insufficient_privilege; end if;

  if p_action = 'claim' then
    if job.complete then return '{"state":"complete"}'; end if;
    if job.lease_until > clock_timestamp() then return '{"state":"busy"}'; end if;
    update mym_private.telegram_consult_updates
      set lease_id = gen_random_uuid(), lease_until = clock_timestamp() + interval '75 seconds'
      where update_key = p_update returning * into job;
    select history into previous from mym_private.telegram_consult_chats
      where chat_key = p_chat and expires_at >= now();
    return jsonb_build_object(
      'state', 'claimed', 'lease', job.lease_id, 'plan', job.plan,
      'sent', job.sent, 'history', coalesce(previous, '[]'::jsonb)
    );
  end if;

  if p_lease is null or job.lease_id is distinct from p_lease or job.complete
    or job.lease_until <= clock_timestamp()
  then raise insufficient_privilege; end if;

  case p_action
    when 'plan' then
      if job.plan is not null or jsonb_typeof(p_payload) is distinct from 'object'
        or octet_length(p_payload::text) > 56000
        or jsonb_typeof(p_payload->'messages') is distinct from 'array'
      then raise invalid_parameter_value; end if;
      if jsonb_array_length(p_payload->'messages') not between 1 and 2
      then raise invalid_parameter_value; end if;
      if p_payload ? 'history' and (
        jsonb_typeof(p_payload->'history') is distinct from 'array'
        or jsonb_array_length(p_payload->'history') > 4
      ) then raise invalid_parameter_value; end if;
      update mym_private.telegram_consult_updates
        set plan = p_payload where update_key = p_update;
    when 'sent' then
      step := (p_payload->>'step')::integer;
      if job.plan is null or step is null or step < 1
        or step > jsonb_array_length(job.plan->'messages') or step > job.sent + 1
      then raise invalid_parameter_value; end if;
      update mym_private.telegram_consult_updates
        set sent = greatest(sent, step) where update_key = p_update;
    when 'finish' then
      if job.plan is null or job.sent <> jsonb_array_length(job.plan->'messages')
      then raise invalid_parameter_value; end if;
      if job.plan ? 'history' then
        insert into mym_private.telegram_consult_chats(chat_key, history, expires_at)
        values (p_chat, job.plan->'history', now() + interval '1 day')
        on conflict (chat_key) do update set history = excluded.history, expires_at = excluded.expires_at;
      end if;
      update mym_private.telegram_consult_updates
        set complete = true, plan = null, lease_id = null, lease_until = null
        where update_key = p_update;
    when 'release' then
      update mym_private.telegram_consult_updates
        set lease_id = null, lease_until = null where update_key = p_update;
    else raise invalid_parameter_value;
  end case;
  return 'true';
end;
$$;

revoke all on function public.mym_telegram_consult_state(text,text,text,text,uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.mym_telegram_consult_state(text,text,text,text,uuid,jsonb) to anon;

commit;
