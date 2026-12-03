-- Phase 6 (part 2): Call now, accept-quote chat, WhatsApp consent, block/report, throttles.

-- ---------- accepting a quote opens the conversation ----------
create or replace function public.accept_quote(p_quote uuid)
returns void language plpgsql security definer set search_path = public as $$
declare q public.quotes; r public.rfqs; v_company uuid;
begin
  select * into q from public.quotes where id = p_quote for update;
  if q.id is null then raise exception 'Quote not found' using errcode = 'P0002'; end if;
  select * into r from public.rfqs where id = q.rfq_id for update;
  if r.buyer_id <> auth.uid() then raise exception 'Quote not found' using errcode = 'P0002'; end if;
  if q.status <> 'sent' then raise exception 'This quote is no longer open' using errcode = 'P0001'; end if;
  if q.valid_till <= now() then raise exception 'This quote has expired' using errcode = 'P0001'; end if;
  v_company := public.stall_company(r.stall_id);
  update public.quotes set status = 'accepted' where id = q.id;
  update public.rfqs set status = 'accepted' where id = r.id;
  perform public.record_consent(r.buyer_id, v_company, 'quote_accepted', q.id);
  insert into public.conversations (buyer_id, company_id, rfq_id, initiated_by)
  values (r.buyer_id, v_company, r.id, 'buyer')
  on conflict (buyer_id, company_id) do nothing;
end;
$$;

-- ---------- WhatsApp: the buyer opts in to sharing their number ----------
alter table public.buyer_profiles
  add column share_whatsapp boolean not null default false,
  add constraint buyer_whatsapp_needs_phone check (not share_whatsapp or char_length(btrim(phone)) >= 7);

-- ---------- block + report ----------
alter table public.conversations
  add column blocked_by uuid references public.profiles (id) on delete set null,
  add column blocked_at timestamptz;

create or replace function public.block_conversation(p_conv uuid, p_block boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conv for update;
  if c.id is null or not (c.buyer_id = auth.uid() or public.owns_company(c.company_id)) then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;
  if p_block then
    if c.blocked_by is not null then return; end if;
    update public.conversations set blocked_by = auth.uid(), blocked_at = now() where id = c.id;
  else
    if c.blocked_by is distinct from auth.uid() then
      raise exception 'Only the person who blocked can unblock' using errcode = '42501';
    end if;
    update public.conversations set blocked_by = null, blocked_at = null where id = c.id;
  end if;
end;
$$;

create or replace function public.guard_blocked_conversation()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_conv uuid;
begin
  v_conv := new.conversation_id;
  if exists (select 1 from public.conversations where id = v_conv and blocked_by is not null) then
    raise exception 'This conversation is blocked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger messages_blocked before insert on public.messages
  for each row execute function public.guard_blocked_conversation();
create trigger call_sessions_blocked before insert on public.call_sessions
  for each row execute function public.guard_blocked_conversation();

-- Daily caps: 500 messages per sender, 20 buyer-started and 50 exhibitor-started conversations per day.
create or replace function public.guard_message_daily()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.messages where sender_id = new.sender_id and created_at > now() - interval '1 day') >= 500 then
    raise exception 'Daily message limit reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger messages_daily before insert on public.messages
  for each row execute function public.guard_message_daily();

create or replace function public.guard_conversation_daily()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.initiated_by = 'buyer' and (select count(*) from public.conversations
       where buyer_id = new.buyer_id and initiated_by = 'buyer' and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Too many new conversations today' using errcode = 'P0001';
  end if;
  if new.initiated_by = 'exhibitor' and (select count(*) from public.conversations
       where company_id = new.company_id and initiated_by = 'exhibitor' and created_at > now() - interval '1 day') >= 50 then
    raise exception 'Too many new conversations today' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger conversations_daily before insert on public.conversations
  for each row execute function public.guard_conversation_daily();

create type public.report_reason as enum ('spam', 'harassment', 'fraud', 'inappropriate', 'other');
create type public.report_status as enum ('open', 'actioned', 'dismissed');

create table public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  reason public.report_reason not null,
  details text not null default '' check (char_length(details) <= 1000),
  status public.report_status not null default 'open',
  resolution_note text not null default '' check (char_length(resolution_note) <= 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id)
);
alter table public.user_reports enable row level security;
create index user_reports_status_idx on public.user_reports (status, created_at desc);
create policy reports_own_or_admin on public.user_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

create or replace function public.report_conversation(p_conv uuid, p_reason public.report_reason, p_details text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.conv_participant(p_conv) then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.user_reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Daily report limit reached' using errcode = 'P0001';
  end if;
  insert into public.user_reports (reporter_id, conversation_id, reason, details)
  values (auth.uid(), p_conv, p_reason, left(coalesce(p_details, ''), 1000)) returning id into v_id;
  -- reporting also blocks, so the reporter is protected immediately
  perform public.block_conversation(p_conv, true);
  return v_id;
end;
$$;

create or replace function public.resolve_report(p_report uuid, p_status public.report_status, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if p_status = 'open' then raise exception 'Pick actioned or dismissed' using errcode = 'P0001'; end if;
  update public.user_reports set status = p_status, resolution_note = left(coalesce(p_note, ''), 500),
    resolved_at = now(), resolved_by = auth.uid() where id = p_report and status = 'open';
  if not found then raise exception 'Report not found or already resolved' using errcode = 'P0002'; end if;
end;
$$;

-- ---------- Call now ----------
create type public.call_request_status as enum ('ringing', 'accepted', 'declined', 'missed', 'cancelled');

create table public.call_requests (
  id uuid primary key default gen_random_uuid(),
  stall_id uuid not null references public.stalls (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  room text not null unique check (room ~ '^expo-[0-9a-f]{32}$'),
  status public.call_request_status not null default 'ringing',
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
alter table public.call_requests enable row level security;
create index call_requests_company_idx on public.call_requests (company_id, created_at desc);
create index call_requests_buyer_idx on public.call_requests (buyer_id, created_at desc);
-- Exhibitors may read rows for their company (needed for Realtime). The buyer consented by calling.
create policy call_requests_select on public.call_requests for select to authenticated
  using (buyer_id = auth.uid() or public.owns_company(company_id) or public.is_admin());

-- Ringing calls older than 45 seconds become missed calls.
create or replace function public.expire_calls()
returns void language sql security definer set search_path = public as $$
  update public.call_requests set status = 'missed'
  where status = 'ringing' and created_at < now() - interval '45 seconds';
$$;
revoke all on function public.expire_calls() from public;
grant execute on function public.expire_calls() to authenticated;

create or replace function public.request_call(p_stall uuid)
returns table (id uuid, conversation_id uuid)
language plpgsql security definer set search_path = public as $$
declare v_company uuid; v_conv uuid; v_blocked uuid; v_id uuid;
begin
  if not public.is_buyer() then raise exception 'Only buyers can call stalls' using errcode = '42501'; end if;
  perform public.expire_calls();
  select s.company_id into v_company from public.stalls s
    join public.stall_presence p on p.stall_id = s.id
    where s.id = p_stall and s.status = 'published' and public.presence_is_live(p.is_live_now, p.last_seen);
  if v_company is null then raise exception 'This stall is not live right now' using errcode = 'P0001'; end if;
  if exists (select 1 from public.call_requests where buyer_id = auth.uid() and stall_id = p_stall and status = 'ringing') then
    raise exception 'You are already calling this stall' using errcode = 'P0001';
  end if;
  if (select count(*) from public.call_requests where buyer_id = auth.uid() and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many calls. Try again later.' using errcode = 'P0001';
  end if;
  insert into public.conversations (buyer_id, company_id, initiated_by)
  values (auth.uid(), v_company, 'buyer') on conflict (buyer_id, company_id) do nothing;
  select c.id, c.blocked_by into v_conv, v_blocked from public.conversations c
    where c.buyer_id = auth.uid() and c.company_id = v_company;
  if v_blocked is not null then raise exception 'This conversation is blocked' using errcode = 'P0001'; end if;
  insert into public.call_requests (stall_id, company_id, buyer_id, conversation_id, room)
  values (p_stall, v_company, auth.uid(), v_conv, 'expo-' || replace(gen_random_uuid()::text, '-', ''))
  returning call_requests.id into v_id;
  perform public.record_consent(auth.uid(), v_company, 'video_started', v_id);
  id := v_id; conversation_id := v_conv;
  return next;
end;
$$;

create or replace function public.answer_call(p_call uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r public.call_requests; s public.call_sessions;
begin
  perform public.expire_calls();
  select * into r from public.call_requests where call_requests.id = p_call for update;
  if r.id is null or not public.owns_company(r.company_id) then
    raise exception 'Call not found' using errcode = 'P0002';
  end if;
  if r.status <> 'ringing' then
    raise exception 'This call is already %', r.status using errcode = 'P0001';
  end if;
  if not p_accept then
    update public.call_requests set status = 'declined', answered_at = now() where call_requests.id = r.id;
    return;
  end if;
  -- reuse a live session for the conversation, otherwise open one with the room the buyer is waiting in
  select * into s from public.call_sessions where conversation_id = r.conversation_id and ended_at is null;
  if s.id is null then
    insert into public.call_sessions (conversation_id, room, started_by) values (r.conversation_id, r.room, r.buyer_id);
  else
    update public.call_requests set room = s.room where call_requests.id = r.id;
  end if;
  update public.call_requests set status = 'accepted', answered_at = now() where call_requests.id = r.id;
end;
$$;

create or replace function public.cancel_call(p_call uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.call_requests set status = 'cancelled'
  where id = p_call and buyer_id = auth.uid() and status = 'ringing';
  if not found then raise exception 'Call not found' using errcode = 'P0002'; end if;
end;
$$;

-- ---------- exhibitor views (alias unless consent; WhatsApp only if the buyer opted in) ----------
create or replace view public.exhibitor_conversations as
select c.id, c.company_id, c.rfq_id, c.initiated_by, c.last_message_at,
       public.buyer_alias(c.buyer_id) as buyer_label,
       rev.revealed,
       case when rev.revealed then pr.display_name end as buyer_name,
       case when rev.revealed then bp.company_name end as buyer_company,
       (select count(*) from public.messages m
        where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.read_at is null)::int as unread,
       (c.blocked_by is not null) as blocked,
       (c.blocked_by = auth.uid()) as blocked_by_me,
       case when rev.revealed and bp.share_whatsapp then regexp_replace(bp.phone, '\D', '', 'g') end as buyer_whatsapp
from public.conversations c
join public.buyer_profiles bp on bp.user_id = c.buyer_id
join public.profiles pr on pr.id = c.buyer_id
cross join lateral (select public.buyer_revealed(c.buyer_id, c.company_id) as revealed) rev
where public.owns_company(c.company_id);

create view public.exhibitor_call_requests as
select r.id, r.stall_id, r.company_id, r.conversation_id, r.status, r.created_at, r.answered_at,
       public.buyer_alias(r.buyer_id) as buyer_label,
       rev.revealed,
       case when rev.revealed then pr.display_name end as buyer_name
from public.call_requests r
join public.profiles pr on pr.id = r.buyer_id
cross join lateral (select public.buyer_revealed(r.buyer_id, r.company_id) as revealed) rev
where public.owns_company(r.company_id);

revoke all on public.exhibitor_call_requests from public, anon;
grant select on public.exhibitor_call_requests to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'block_conversation(uuid, boolean)', 'report_conversation(uuid, public.report_reason, text)',
    'resolve_report(uuid, public.report_status, text)', 'request_call(uuid)', 'answer_call(uuid, boolean)',
    'cancel_call(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.call_requests;
  end if;
end $$;
