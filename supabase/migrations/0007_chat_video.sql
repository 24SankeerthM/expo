-- Phase 6: chat and Jitsi video calls. Builds on 0006 (buyer_consents, exhibitor_* alias views).
-- Rules:
--  * A buyer starting a chat, replying, or joining a call is consent to reveal their identity to that
--    company (reasons chat_started / video_started). Consent is written only inside these functions.
--  * An exhibitor may open a conversation only with a buyer who already sent them an RFQ. Until the
--    buyer replies, the exhibitor sees the alias only.
--  * Exhibitors never read `conversations` directly; they use exhibitor_conversations / exhibitor_messages.

create or replace function public.stall_company_of_rfq(rid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select s.company_id from public.rfqs r join public.stalls s on s.id = r.stall_id where r.id = rid;
$$;
revoke all on function public.stall_company_of_rfq(uuid) from public, anon, authenticated;

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  rfq_id uuid references public.rfqs (id) on delete set null,
  initiated_by text not null check (initiated_by in ('buyer', 'exhibitor')),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (buyer_id, company_id)
);
alter table public.conversations enable row level security;
create index conversations_company_idx on public.conversations (company_id, last_message_at desc);
create index conversations_buyer_idx on public.conversations (buyer_id, last_message_at desc);

create or replace function public.conv_participant(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conversations c
                 where c.id = cid and (c.buyer_id = auth.uid() or public.owns_company(c.company_id)));
$$;
revoke all on function public.conv_participant(uuid) from public, anon;
grant execute on function public.conv_participant(uuid) to authenticated;

-- Buyers read their own rows. Exhibitors get no policy: they use the alias view below.
create policy conversations_buyer on public.conversations for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
alter table public.messages enable row level security;
create index messages_conv_idx on public.messages (conversation_id, created_at);
create index messages_sender_idx on public.messages (sender_id, created_at desc);

-- Participants may read (this also lets Realtime deliver rows to the right people). No client writes.
create policy messages_participants on public.messages for select to authenticated
  using (public.conv_participant(conversation_id) or public.is_admin());

create or replace function public.guard_message_update()
returns trigger language plpgsql as $$
begin
  if new.conversation_id <> old.conversation_id or new.sender_id <> old.sender_id
     or new.body <> old.body or new.created_at <> old.created_at then
    raise exception 'Messages cannot be edited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger messages_guard before update on public.messages
  for each row execute function public.guard_message_update();

create table public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  room text not null unique check (room ~ '^expo-[0-9a-f]{32}$'),
  started_by uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
alter table public.call_sessions enable row level security;
create index call_sessions_conv_idx on public.call_sessions (conversation_id, started_at desc);
create unique index call_sessions_one_active on public.call_sessions (conversation_id) where ended_at is null;
create policy calls_participants on public.call_sessions for select to authenticated
  using (public.conv_participant(conversation_id) or public.is_admin());

-- ---------- functions ----------
create or replace function public.start_conversation(p_company uuid, p_rfq uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_buyer uuid; v_company uuid; v_by text;
begin
  if public.is_buyer() then
    v_buyer := auth.uid(); v_company := p_company; v_by := 'buyer';
    if v_company is null or not exists (
      select 1 from public.stalls where company_id = v_company and status = 'published') then
      raise exception 'Company not found' using errcode = 'P0002';
    end if;
  else
    -- exhibitor: only towards a buyer who sent them an RFQ
    v_company := public.stall_company_of_rfq(p_rfq);
    if p_rfq is null or v_company is null or not public.owns_company(v_company) then
      raise exception 'You can only message buyers who sent you an RFQ' using errcode = '42501';
    end if;
    select buyer_id into v_buyer from public.rfqs where id = p_rfq;
    v_by := 'exhibitor';
  end if;

  insert into public.conversations (buyer_id, company_id, rfq_id, initiated_by)
  values (v_buyer, v_company, p_rfq, v_by)
  on conflict (buyer_id, company_id) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.conversations where buyer_id = v_buyer and company_id = v_company;
  end if;
  if v_by = 'buyer' then
    perform public.record_consent(v_buyer, v_company, 'chat_started', v_id);
  end if;
  return v_id;
end;
$$;

create or replace function public.send_message(p_conv uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c public.conversations; v_id uuid; v_body text := btrim(coalesce(p_body, ''));
begin
  select * into c from public.conversations where id = p_conv;
  if c.id is null or not (c.buyer_id = auth.uid() or public.owns_company(c.company_id)) then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 2000 then
    raise exception 'Messages must be 1 to 2000 characters' using errcode = 'P0001';
  end if;
  if (select count(*) from public.messages
      where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'You are sending messages too fast. Wait a moment.' using errcode = 'P0001';
  end if;
  insert into public.messages (conversation_id, sender_id, body) values (c.id, auth.uid(), v_body)
  returning id into v_id;
  update public.conversations set last_message_at = now() where id = c.id;
  -- A buyer replying to an exhibitor-started chat is the buyer's consent.
  if c.buyer_id = auth.uid() then
    perform public.record_consent(c.buyer_id, c.company_id, 'chat_started', c.id);
  end if;
  return v_id;
end;
$$;

create or replace function public.mark_conversation_read(p_conv uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.conv_participant(p_conv) then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;
  update public.messages set read_at = now()
  where conversation_id = p_conv and sender_id <> auth.uid() and read_at is null;
end;
$$;

-- Starts the call, or returns the one already running. A buyer joining is consent (video_started).
create or replace function public.start_call(p_conv uuid)
returns table (id uuid, room text, started_by uuid, is_new boolean)
language plpgsql security definer set search_path = public as $$
declare c public.conversations; s public.call_sessions;
begin
  select * into c from public.conversations where conversations.id = p_conv;
  if c.id is null or not (c.buyer_id = auth.uid() or public.owns_company(c.company_id)) then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;
  -- stale calls (nobody pressed End) expire after 4 hours
  update public.call_sessions set ended_at = now()
    where conversation_id = c.id and ended_at is null and started_at < now() - interval '4 hours';
  select * into s from public.call_sessions where conversation_id = c.id and ended_at is null;
  if s.id is not null then
    is_new := false;
  else
    insert into public.call_sessions (conversation_id, room, started_by)
    values (c.id, 'expo-' || replace(gen_random_uuid()::text, '-', ''), auth.uid())
    returning * into s;
    is_new := true;
  end if;
  if c.buyer_id = auth.uid() then
    perform public.record_consent(c.buyer_id, c.company_id, 'video_started', c.id);
  end if;
  id := s.id; room := s.room; started_by := s.started_by;
  return next;
end;
$$;

create or replace function public.end_call(p_call uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.call_sessions set ended_at = now()
  where id = p_call and ended_at is null and public.conv_participant(conversation_id);
  if not found then raise exception 'Call not found' using errcode = 'P0002'; end if;
end;
$$;

-- ---------- exhibitor-facing views (alias until consent) ----------
create view public.exhibitor_conversations as
select c.id, c.company_id, c.rfq_id, c.initiated_by, c.last_message_at,
       public.buyer_alias(c.buyer_id) as buyer_label,
       rev.revealed,
       case when rev.revealed then pr.display_name end as buyer_name,
       case when rev.revealed then bp.company_name end as buyer_company,
       (select count(*) from public.messages m
        where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.read_at is null)::int as unread
from public.conversations c
join public.buyer_profiles bp on bp.user_id = c.buyer_id
join public.profiles pr on pr.id = c.buyer_id
cross join lateral (select public.buyer_revealed(c.buyer_id, c.company_id) as revealed) rev
where public.owns_company(c.company_id);

-- No sender ids: only "mine or theirs".
create view public.exhibitor_messages as
select m.id, m.conversation_id, (m.sender_id = auth.uid()) as mine, m.body, m.created_at, m.read_at
from public.messages m
join public.conversations c on c.id = m.conversation_id
where public.owns_company(c.company_id);

revoke all on public.exhibitor_conversations, public.exhibitor_messages from public, anon;
grant select on public.exhibitor_conversations, public.exhibitor_messages to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'start_conversation(uuid, uuid)', 'send_message(uuid, text)', 'mark_conversation_read(uuid)',
    'start_call(uuid)', 'end_call(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
    alter publication supabase_realtime add table public.call_sessions;
  end if;
end $$;
