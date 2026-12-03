-- Phase 5: RFQs and quotes, buyer anonymity + consent, sample cart, visit booking,
-- visiting cards, notifications.
--
-- ANONYMITY MODEL
--   * Exhibitors have NO policy on any table holding buyer data (buyer_profiles, rfqs,
--     buyer_consents, sample_orders, visit_bookings, card_exchanges). Reads are denied by RLS.
--   * They read buyers only through the exhibitor_* views below. Those views return an alias
--     ("Buyer #4821, Pune, Packaging") and withhold name/company/phone/email unless a live
--     buyer_consents row exists for that buyer and that exhibitor's company.
--   * Consent rows are created only inside SECURITY DEFINER functions, as a side effect of the
--     buyer's own action (accepting a quote, paying a sample order, booking a visit, approving a
--     card exchange). Clients cannot insert them.

create extension if not exists btree_gist with schema extensions;

create or replace function public.is_buyer()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'buyer');
$$;
create or replace function public.stall_company(sid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select company_id from public.stalls where id = sid;
$$;

-- ---------- buyer profiles (private) ----------
create sequence public.buyer_alias_seq start 4000;
create table public.buyer_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  alias_no integer not null unique default nextval('public.buyer_alias_seq'),
  city text not null default '' check (char_length(city) <= 100),
  state text not null default '' check (char_length(state) <= 100),
  industry text not null default '' check (char_length(industry) <= 100),
  company_name text not null default '' check (char_length(company_name) <= 200),
  phone text not null default '' check (char_length(phone) <= 30),
  contact_email text not null default '' check (char_length(contact_email) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.buyer_profiles enable row level security;

create or replace function public.create_buyer_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'buyer' then
    insert into public.buyer_profiles (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger profiles_buyer_profile after insert on public.profiles
  for each row execute function public.create_buyer_profile();
insert into public.buyer_profiles (user_id) select id from public.profiles where role = 'buyer' on conflict do nothing;

create or replace function public.guard_buyer_profile()
returns trigger language plpgsql as $$
begin
  if new.user_id <> old.user_id or new.alias_no <> old.alias_no then
    raise exception 'Alias cannot change' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger buyer_profiles_guard before update on public.buyer_profiles
  for each row execute function public.guard_buyer_profile();

create policy buyer_profiles_own on public.buyer_profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy buyer_profiles_update_own on public.buyer_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- "Buyer #4821, Pune, Packaging": the only thing exhibitors see before consent.
create or replace function public.buyer_alias(uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select 'Buyer #' || alias_no
         || coalesce(nullif(', ' || nullif(btrim(city), ''), ', '), '')
         || coalesce(nullif(', ' || nullif(btrim(industry), ''), ', '), '')
  from public.buyer_profiles where user_id = uid;
$$;
revoke all on function public.buyer_alias(uuid) from public, anon, authenticated;

-- ---------- consent ----------
create type public.consent_reason as enum
  ('quote_accepted', 'card_exchange', 'visit_booked', 'sample_paid', 'chat_started', 'video_started');

create table public.buyer_consents (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  reason public.consent_reason not null,
  source_id uuid,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table public.buyer_consents enable row level security;
create index buyer_consents_lookup on public.buyer_consents (buyer_id, company_id) where revoked_at is null;
create policy buyer_consents_own on public.buyer_consents for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());

-- Internal only (no client may call these directly).
create or replace function public.record_consent(p_buyer uuid, p_company uuid, p_reason public.consent_reason, p_source uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.buyer_consents
    where buyer_id = p_buyer and company_id = p_company and reason = p_reason
      and coalesce(source_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(p_source, '00000000-0000-0000-0000-000000000000'::uuid)
  ) then
    return;
  end if;
  insert into public.buyer_consents (buyer_id, company_id, reason, source_id)
  values (p_buyer, p_company, p_reason, p_source);
end;
$$;
revoke all on function public.record_consent(uuid, uuid, public.consent_reason, uuid) from public, anon, authenticated;

create or replace function public.buyer_revealed(p_buyer uuid, p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.buyer_consents
                 where buyer_id = p_buyer and company_id = p_company and revoked_at is null);
$$;
revoke all on function public.buyer_revealed(uuid, uuid) from public, anon, authenticated;

-- A buyer may withdraw consent at any time: the exhibitor's views go back to the alias.
create or replace function public.revoke_consent(p_consent uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.buyer_consents set revoked_at = now()
  where id = p_consent and buyer_id = auth.uid() and revoked_at is null;
  if not found then raise exception 'Consent not found' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.revoke_consent(uuid) from public, anon;
grant execute on function public.revoke_consent(uuid) to authenticated;

-- ---------- RFQs ----------
create type public.rfq_status as enum ('open', 'quoted', 'accepted', 'closed', 'cancelled');

create table public.rfqs (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  stall_id uuid not null references public.stalls (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  qty integer not null check (qty > 0 and qty <= 100000000),
  target_price numeric(12, 2) check (target_price is null or target_price > 0),
  spec_notes text not null default '' check (char_length(spec_notes) <= 2000),
  attachments jsonb not null default '[]'
    check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 5),
  status public.rfq_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.rfqs enable row level security;
create index rfqs_buyer_idx on public.rfqs (buyer_id, created_at desc);
create index rfqs_stall_idx on public.rfqs (stall_id, status);

create or replace function public.validate_rfq_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.product_id is not null and not exists (
    select 1 from public.products where id = new.product_id and stall_id = new.stall_id) then
    raise exception 'Product does not belong to this stall' using errcode = 'P0001';
  end if;
  if (select count(*) from public.rfqs where buyer_id = new.buyer_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Daily RFQ limit reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger rfqs_validate before insert on public.rfqs
  for each row execute function public.validate_rfq_insert();

-- RFQ state machine: open -> quoted | cancelled; quoted -> open (quote withdrawn) | accepted | closed | cancelled.
create or replace function public.guard_rfq_update()
returns trigger language plpgsql as $$
begin
  if new.buyer_id <> old.buyer_id or new.stall_id <> old.stall_id
     or new.product_id is distinct from old.product_id or new.qty <> old.qty
     or new.target_price is distinct from old.target_price or new.spec_notes <> old.spec_notes
     or new.attachments <> old.attachments then
    raise exception 'RFQ details cannot change' using errcode = 'P0001';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'open' and new.status in ('quoted', 'cancelled'))
    or (old.status = 'quoted' and new.status in ('open', 'accepted', 'closed', 'cancelled'))) then
    raise exception 'Invalid RFQ transition: % to %', old.status, new.status using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger rfqs_guard before update on public.rfqs
  for each row execute function public.guard_rfq_update();

create policy rfqs_select_own on public.rfqs for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());
create policy rfqs_insert_buyer on public.rfqs for insert to authenticated
  with check (buyer_id = auth.uid() and public.is_buyer() and status = 'open'
              and exists (select 1 from public.stalls s where s.id = stall_id and s.status = 'published'));
-- No update/delete policy: transitions go through the functions below.

-- ---------- quotes ----------
create type public.quote_status as enum ('sent', 'accepted', 'declined', 'withdrawn');

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.rfqs (id) on delete cascade,
  price numeric(12, 2) not null check (price > 0),
  lead_time_days integer not null check (lead_time_days between 0 and 365),
  valid_till timestamptz not null,
  terms text not null default '' check (char_length(terms) <= 2000),
  status public.quote_status not null default 'sent',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.quotes enable row level security;
create unique index quotes_one_live on public.quotes (rfq_id) where status in ('sent', 'accepted');

create or replace function public.rfq_buyer(rid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select buyer_id from public.rfqs where id = rid;
$$;
create or replace function public.rfq_stall(rid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select stall_id from public.rfqs where id = rid;
$$;

-- Quote state machine: sent -> accepted | declined | withdrawn. Everything else is terminal.
create or replace function public.guard_quote_update()
returns trigger language plpgsql as $$
begin
  if new.rfq_id <> old.rfq_id then
    raise exception 'Quote cannot move to another RFQ' using errcode = 'P0001';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'sent' then
      raise exception 'This quote is already % and cannot change', old.status using errcode = 'P0001';
    end if;
    new.decided_at := now();
  elsif old.status <> 'sent' and (new.price <> old.price or new.lead_time_days <> old.lead_time_days
        or new.valid_till <> old.valid_till or new.terms <> old.terms) then
    raise exception 'Only a sent quote can be revised' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger quotes_guard before update on public.quotes
  for each row execute function public.guard_quote_update();

create policy quotes_select on public.quotes for select to authenticated
  using (public.rfq_buyer(rfq_id) = auth.uid() or public.owns_stall(public.rfq_stall(rfq_id)) or public.is_admin());
-- Writes only via send_quote / revise_quote / withdraw_quote / accept_quote / decline_quote.

create or replace function public.send_quote(p_rfq uuid, p_price numeric, p_lead integer, p_valid_till timestamptz, p_terms text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_stall uuid; v_status public.rfq_status; v_id uuid;
begin
  select stall_id, status into v_stall, v_status from public.rfqs where id = p_rfq for update;
  if v_stall is null or not public.owns_stall(v_stall) then
    raise exception 'RFQ not found' using errcode = 'P0002';
  end if;
  if v_status <> 'open' then raise exception 'This RFQ is not open for quotes' using errcode = 'P0001'; end if;
  if p_valid_till <= now() then raise exception 'Quote must be valid in the future' using errcode = 'P0001'; end if;
  insert into public.quotes (rfq_id, price, lead_time_days, valid_till, terms)
  values (p_rfq, p_price, p_lead, p_valid_till, coalesce(p_terms, '')) returning id into v_id;
  update public.rfqs set status = 'quoted' where id = p_rfq;
  return v_id;
end;
$$;

create or replace function public.revise_quote(p_quote uuid, p_price numeric, p_lead integer, p_valid_till timestamptz, p_terms text)
returns void language plpgsql security definer set search_path = public as $$
declare q public.quotes;
begin
  select * into q from public.quotes where id = p_quote for update;
  if q.id is null or not public.owns_stall(public.rfq_stall(q.rfq_id)) then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;
  if p_valid_till <= now() then raise exception 'Quote must be valid in the future' using errcode = 'P0001'; end if;
  update public.quotes set price = p_price, lead_time_days = p_lead, valid_till = p_valid_till,
    terms = coalesce(p_terms, '') where id = p_quote;
end;
$$;

create or replace function public.withdraw_quote(p_quote uuid)
returns void language plpgsql security definer set search_path = public as $$
declare q public.quotes;
begin
  select * into q from public.quotes where id = p_quote for update;
  if q.id is null or not public.owns_stall(public.rfq_stall(q.rfq_id)) then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;
  update public.quotes set status = 'withdrawn' where id = p_quote;
  update public.rfqs set status = 'open' where id = q.rfq_id and status = 'quoted';
end;
$$;

-- Accepting a quote is the buyer's consent to reveal their identity to this exhibitor.
create or replace function public.accept_quote(p_quote uuid)
returns void language plpgsql security definer set search_path = public as $$
declare q public.quotes; r public.rfqs;
begin
  select * into q from public.quotes where id = p_quote for update;
  if q.id is null then raise exception 'Quote not found' using errcode = 'P0002'; end if;
  select * into r from public.rfqs where id = q.rfq_id for update;
  if r.buyer_id <> auth.uid() then raise exception 'Quote not found' using errcode = 'P0002'; end if;
  if q.status <> 'sent' then raise exception 'This quote is no longer open' using errcode = 'P0001'; end if;
  if q.valid_till <= now() then raise exception 'This quote has expired' using errcode = 'P0001'; end if;
  update public.quotes set status = 'accepted' where id = q.id;
  update public.rfqs set status = 'accepted' where id = r.id;
  perform public.record_consent(r.buyer_id, public.stall_company(r.stall_id), 'quote_accepted', q.id);
end;
$$;

create or replace function public.decline_quote(p_quote uuid)
returns void language plpgsql security definer set search_path = public as $$
declare q public.quotes; r public.rfqs;
begin
  select * into q from public.quotes where id = p_quote for update;
  if q.id is null then raise exception 'Quote not found' using errcode = 'P0002'; end if;
  select * into r from public.rfqs where id = q.rfq_id for update;
  if r.buyer_id <> auth.uid() then raise exception 'Quote not found' using errcode = 'P0002'; end if;
  update public.quotes set status = 'declined' where id = q.id;
  update public.rfqs set status = 'closed' where id = r.id;
end;
$$;

create or replace function public.cancel_rfq(p_rfq uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.rfqs;
begin
  select * into r from public.rfqs where id = p_rfq for update;
  if r.id is null or r.buyer_id <> auth.uid() then raise exception 'RFQ not found' using errcode = 'P0002'; end if;
  update public.quotes set status = 'withdrawn' where rfq_id = r.id and status = 'sent';
  update public.rfqs set status = 'cancelled' where id = r.id;
end;
$$;

-- ---------- sample cart + orders (payment mocked until Phase 8) ----------
create table public.sample_cart_items (
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  qty integer not null default 1 check (qty between 1 and 10),
  primary key (buyer_id, product_id)
);
alter table public.sample_cart_items enable row level security;
create policy cart_own on public.sample_cart_items for all to authenticated
  using (buyer_id = auth.uid())
  with check (buyer_id = auth.uid() and public.is_buyer()
              and exists (select 1 from public.products p where p.id = product_id));

create type public.sample_status as enum ('requested', 'paid_in_escrow', 'shipped', 'received', 'closed', 'cancelled');

create table public.sample_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  status public.sample_status not null default 'requested',
  amount_inr numeric(12, 2) not null default 0 check (amount_inr >= 0),
  ship_name text not null, ship_address text not null, ship_phone text not null,
  notes text not null default '' check (char_length(notes) <= 1000),
  escrow_ref text,        -- MOCK reference until Phase 8 wires Razorpay + real escrow
  tracking_ref text check (tracking_ref is null or char_length(tracking_ref) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.sample_orders enable row level security;
create index sample_orders_buyer_idx on public.sample_orders (buyer_id, created_at desc);
create index sample_orders_company_idx on public.sample_orders (company_id, status);

create table public.sample_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sample_orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  qty integer not null check (qty > 0),
  unit_price numeric(12, 2) not null default 0
);
alter table public.sample_order_items enable row level security;

create or replace function public.order_buyer(oid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select buyer_id from public.sample_orders where id = oid;
$$;
create policy sample_orders_own on public.sample_orders for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());
create policy sample_items_own on public.sample_order_items for select to authenticated
  using (public.order_buyer(order_id) = auth.uid() or public.is_admin());

-- Details are frozen once an order leaves 'requested'; only forward moves are legal.
create or replace function public.guard_sample_update()
returns trigger language plpgsql as $$
begin
  if new.buyer_id <> old.buyer_id or new.company_id <> old.company_id then
    raise exception 'Order parties cannot change' using errcode = 'P0001';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'requested' and new.status in ('paid_in_escrow', 'cancelled'))
    or (old.status = 'paid_in_escrow' and new.status = 'shipped')
    or (old.status = 'shipped' and new.status = 'received')
    or (old.status = 'received' and new.status = 'closed')) then
    raise exception 'Invalid order transition: % to %', old.status, new.status using errcode = 'P0001';
  end if;
  if old.status <> 'requested' and (new.amount_inr <> old.amount_inr or new.ship_name <> old.ship_name
      or new.ship_address <> old.ship_address or new.ship_phone <> old.ship_phone) then
    raise exception 'Order details are locked' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger sample_orders_guard before update on public.sample_orders
  for each row execute function public.guard_sample_update();

create or replace function public.checkout_samples(p_name text, p_address text, p_phone text, p_notes text)
returns setof uuid language plpgsql security definer set search_path = public as $$
declare rec record; v_order uuid;
begin
  if not public.is_buyer() then raise exception 'Only buyers can request samples' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 or char_length(btrim(coalesce(p_address, ''))) < 10
     or char_length(btrim(coalesce(p_phone, ''))) < 7 then
    raise exception 'Enter your shipping name, address and phone' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.sample_cart_items where buyer_id = auth.uid()) then
    raise exception 'Your sample cart is empty' using errcode = 'P0001';
  end if;
  for rec in
    select s.company_id from public.sample_cart_items c
      join public.products p on p.id = c.product_id join public.stalls s on s.id = p.stall_id
    where c.buyer_id = auth.uid() group by s.company_id
  loop
    insert into public.sample_orders (buyer_id, company_id, ship_name, ship_address, ship_phone, notes)
    values (auth.uid(), rec.company_id, btrim(p_name), btrim(p_address), btrim(p_phone), coalesce(p_notes, ''))
    returning id into v_order;
    insert into public.sample_order_items (order_id, product_id, product_name, qty, unit_price)
      select v_order, p.id, p.name, c.qty, coalesce((p.price_tiers -> 0 ->> 'price_inr')::numeric, 0)
      from public.sample_cart_items c
        join public.products p on p.id = c.product_id join public.stalls s on s.id = p.stall_id
      where c.buyer_id = auth.uid() and s.company_id = rec.company_id;
    update public.sample_orders
      set amount_inr = (select coalesce(sum(qty * unit_price), 0) from public.sample_order_items where order_id = v_order)
      where id = v_order;
    return next v_order;
  end loop;
  delete from public.sample_cart_items where buyer_id = auth.uid();
end;
$$;

-- One entry point for every legal move, with who may make it:
--   buyer: requested -> paid_in_escrow (mock payment) | cancelled; shipped -> received; received -> closed
--   exhibitor (company owner): paid_in_escrow -> shipped
create or replace function public.sample_transition(p_order uuid, p_to public.sample_status, p_tracking text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o public.sample_orders; v_is_buyer boolean; v_is_owner boolean;
begin
  select * into o from public.sample_orders where id = p_order for update;
  if o.id is null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  v_is_buyer := o.buyer_id = auth.uid();
  v_is_owner := public.owns_company(o.company_id);
  if not (v_is_buyer or v_is_owner) then raise exception 'Order not found' using errcode = 'P0002'; end if;

  if p_to in ('paid_in_escrow', 'cancelled', 'received', 'closed') and not v_is_buyer then
    raise exception 'Only the buyer can do that' using errcode = '42501';
  end if;
  if p_to = 'shipped' and not v_is_owner then
    raise exception 'Only the exhibitor can mark an order shipped' using errcode = '42501';
  end if;

  if p_to = 'paid_in_escrow' then
    update public.sample_orders
      set status = p_to, escrow_ref = 'MOCK-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
      where id = o.id;
    perform public.record_consent(o.buyer_id, o.company_id, 'sample_paid', o.id);
  elsif p_to = 'shipped' then
    update public.sample_orders set status = p_to, tracking_ref = nullif(btrim(p_tracking), '') where id = o.id;
  else
    update public.sample_orders set status = p_to where id = o.id;
  end if;
end;
$$;

-- ---------- visit booking ----------
create type public.visit_kind as enum ('factory_audit', 'coffee_meeting');
create type public.visit_status as enum ('confirmed', 'cancelled');

create table public.visit_settings (
  company_id uuid primary key references public.companies (id) on delete cascade,
  factory_address text not null default '' check (char_length(factory_address) <= 500),
  min_notice_hours integer not null default 24 check (min_notice_hours between 0 and 720)
);
alter table public.visit_settings enable row level security;
create policy visit_settings_owner on public.visit_settings for all to authenticated
  using (public.owns_company(company_id) or public.is_admin())
  with check (public.owns_company(company_id));

-- Weekly availability in India time. weekday 0 = Sunday. Minutes since midnight.
create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_min integer not null check (start_min between 0 and 1439),
  end_min integer not null check (end_min between 1 and 1440),
  slot_minutes integer not null default 60 check (slot_minutes in (30, 45, 60, 90, 120)),
  check (end_min > start_min and end_min - start_min >= slot_minutes),
  exclude using gist (company_id with =, weekday with =, int4range(start_min, end_min) with &&)
);
alter table public.availability_rules enable row level security;
create policy availability_read on public.availability_rules for select to authenticated using (true);
create policy availability_owner_write on public.availability_rules for all to authenticated
  using (public.owns_company(company_id)) with check (public.owns_company(company_id));

create table public.visit_bookings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  kind public.visit_kind not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.visit_status not null default 'confirmed',
  cancelled_by text check (cancelled_by in ('buyer', 'exhibitor')),
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Double-booking prevention, enforced by the database:
  constraint visit_no_company_overlap exclude using gist
    (company_id with =, tstzrange(starts_at, ends_at) with &&) where (status = 'confirmed'),
  constraint visit_no_buyer_overlap exclude using gist
    (buyer_id with =, tstzrange(starts_at, ends_at) with &&) where (status = 'confirmed')
);
alter table public.visit_bookings enable row level security;
create index visit_bookings_buyer_idx on public.visit_bookings (buyer_id, starts_at);
create index visit_bookings_company_idx on public.visit_bookings (company_id, starts_at);
create policy visit_bookings_own on public.visit_bookings for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());

-- Validates the slot against weekly availability (IST) and returns its end time.
create or replace function public.visit_slot_end(p_company uuid, p_start timestamptz)
returns timestamptz language plpgsql stable security definer set search_path = public as $$
declare local_ts timestamp; v_dow integer; m integer; r public.availability_rules; notice integer;
begin
  local_ts := p_start at time zone 'Asia/Kolkata';
  v_dow := extract(dow from local_ts)::integer;
  m := extract(hour from local_ts)::integer * 60 + extract(minute from local_ts)::integer;
  if extract(second from local_ts) <> 0 then
    raise exception 'Pick one of the listed slots' using errcode = 'P0001';
  end if;
  select coalesce((select min_notice_hours from public.visit_settings where company_id = p_company), 24) into notice;
  if p_start < now() + make_interval(hours => notice) then
    raise exception 'Visits need at least % hours notice', notice using errcode = 'P0001';
  end if;
  if p_start > now() + interval '90 days' then
    raise exception 'That date is too far ahead' using errcode = 'P0001';
  end if;
  select * into r from public.availability_rules
  where company_id = p_company and weekday = v_dow and start_min <= m
    and m + slot_minutes <= end_min and (m - start_min) % slot_minutes = 0
  limit 1;
  if r.id is null then
    raise exception 'That time is outside the exhibitor''s availability' using errcode = 'P0001';
  end if;
  return p_start + make_interval(mins => r.slot_minutes);
end;
$$;
revoke all on function public.visit_slot_end(uuid, timestamptz) from public, anon, authenticated;

-- Booking a visit reveals the buyer's identity to that company (disclosed in the UI).
create or replace function public.book_visit(p_company uuid, p_kind public.visit_kind, p_start timestamptz, p_notes text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_end timestamptz; v_id uuid;
begin
  if not public.is_buyer() then raise exception 'Only buyers can book visits' using errcode = '42501'; end if;
  if not exists (select 1 from public.stalls where company_id = p_company and status = 'published') then
    raise exception 'Company not found' using errcode = 'P0002';
  end if;
  v_end := public.visit_slot_end(p_company, p_start);
  begin
    insert into public.visit_bookings (company_id, buyer_id, kind, starts_at, ends_at, notes)
    values (p_company, auth.uid(), p_kind, p_start, v_end, coalesce(p_notes, ''))
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'That time is no longer available' using errcode = 'P0001';
  end;
  perform public.record_consent(auth.uid(), p_company, 'visit_booked', v_id);
  return v_id;
end;
$$;

create or replace function public.reschedule_visit(p_booking uuid, p_start timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare b public.visit_bookings; v_end timestamptz;
begin
  select * into b from public.visit_bookings where id = p_booking for update;
  if b.id is null or not (b.buyer_id = auth.uid() or public.owns_company(b.company_id)) then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if b.status <> 'confirmed' then raise exception 'Only confirmed visits can be rescheduled' using errcode = 'P0001'; end if;
  v_end := public.visit_slot_end(b.company_id, p_start);
  begin
    update public.visit_bookings set starts_at = p_start, ends_at = v_end, updated_at = now() where id = b.id;
  exception when exclusion_violation then
    raise exception 'That time is no longer available' using errcode = 'P0001';
  end;
end;
$$;

create or replace function public.cancel_visit(p_booking uuid)
returns void language plpgsql security definer set search_path = public as $$
declare b public.visit_bookings;
begin
  select * into b from public.visit_bookings where id = p_booking for update;
  if b.id is null or not (b.buyer_id = auth.uid() or public.owns_company(b.company_id)) then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if b.status <> 'confirmed' then raise exception 'Already cancelled' using errcode = 'P0001'; end if;
  update public.visit_bookings
    set status = 'cancelled', cancelled_by = case when b.buyer_id = auth.uid() then 'buyer' else 'exhibitor' end,
        updated_at = now()
    where id = b.id;
end;
$$;

-- Busy ranges only (no identities), so buyers can grey out taken slots.
create or replace function public.company_busy(p_company uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select v.starts_at, v.ends_at from public.visit_bookings v
  where v.company_id = p_company and v.status = 'confirmed' and v.starts_at < p_to and v.ends_at > p_from;
$$;

-- Factory address is shown only to buyers with a confirmed booking (and to the owner).
create or replace function public.get_factory_address(p_company uuid)
returns text language sql stable security definer set search_path = public as $$
  select s.factory_address from public.visit_settings s
  where s.company_id = p_company and (
    public.owns_company(p_company) or exists (
      select 1 from public.visit_bookings b
      where b.company_id = p_company and b.buyer_id = auth.uid() and b.status = 'confirmed'));
$$;

-- ---------- visiting cards ----------
create table public.company_cards (
  company_id uuid primary key references public.companies (id) on delete cascade,
  contact_name text not null default '' check (char_length(contact_name) <= 100),
  designation text not null default '' check (char_length(designation) <= 100),
  phone text not null default '' check (char_length(phone) <= 30),
  email text not null default '' check (char_length(email) <= 200),
  address text not null default '' check (char_length(address) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.company_cards enable row level security;
create policy cards_owner on public.company_cards for all to authenticated
  using (public.owns_company(company_id) or public.is_admin())
  with check (public.owns_company(company_id));

create type public.exchange_status as enum ('requested', 'approved', 'declined');
create table public.card_exchanges (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  status public.exchange_status not null default 'requested',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (buyer_id, company_id)
);
alter table public.card_exchanges enable row level security;
create policy exchanges_own on public.card_exchanges for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());

create or replace function public.request_card_exchange(p_company uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_buyer() then raise exception 'Only buyers can request a card exchange' using errcode = '42501'; end if;
  if not exists (select 1 from public.stalls where company_id = p_company and status = 'published') then
    raise exception 'Company not found' using errcode = 'P0002';
  end if;
  insert into public.card_exchanges (buyer_id, company_id) values (auth.uid(), p_company)
  on conflict (buyer_id, company_id) do update set status = 'requested', decided_at = null
    where public.card_exchanges.status = 'declined'
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.card_exchanges where buyer_id = auth.uid() and company_id = p_company;
  end if;
  return v_id;
end;
$$;

-- Approving reveals both cards: the buyer's contact details to the exhibitor (via consent) and the
-- exhibitor's phone/email/GSTIN to the buyer (via get_exhibitor_card).
create or replace function public.decide_card_exchange(p_exchange uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare e public.card_exchanges;
begin
  select * into e from public.card_exchanges where id = p_exchange for update;
  if e.id is null or not public.owns_company(e.company_id) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if e.status <> 'requested' then raise exception 'Already decided' using errcode = 'P0001'; end if;
  update public.card_exchanges
    set status = case when p_approve then 'approved'::public.exchange_status else 'declined'::public.exchange_status end,
        decided_at = now()
    where id = e.id;
  if p_approve then
    perform public.record_consent(e.buyer_id, e.company_id, 'card_exchange', e.id);
  end if;
end;
$$;

create or replace function public.get_exhibitor_card(p_company uuid)
returns table (company_id uuid, legal_name text, designation text, address text, unlocked boolean,
               contact_name text, phone text, email text, gstin text)
language sql stable security definer set search_path = public as $$
  select c.id, c.legal_name, cc.designation, cc.address, ex.approved,
         case when ex.approved then cc.contact_name end,
         case when ex.approved then cc.phone end,
         case when ex.approved then cc.email end,
         case when ex.approved then c.gstin end
  from public.companies c
  left join public.company_cards cc on cc.company_id = c.id
  cross join lateral (select exists (
    select 1 from public.card_exchanges e
    where e.company_id = c.id and e.buyer_id = auth.uid() and e.status = 'approved') as approved) ex
  where c.id = p_company
    and exists (select 1 from public.stalls s where s.company_id = c.id and s.status = 'published');
$$;

-- ---------- notifications ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 1000),
  link text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
alter table public.notifications enable row level security;
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create policy notifications_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Rows are inserted by the server with the service role (see src/lib/notify.ts).

create or replace function public.guard_notification_update()
returns trigger language plpgsql as $$
begin
  if new.user_id <> old.user_id or new.kind <> old.kind or new.title <> old.title
     or new.body <> old.body or new.link is distinct from old.link then
    raise exception 'Notifications are read-only' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger notifications_guard before update on public.notifications
  for each row execute function public.guard_notification_update();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- ---------- exhibitor-facing views (alias until consent) ----------
create view public.exhibitor_rfq_inbox as
select r.id, r.stall_id, r.product_id, r.qty, r.target_price, r.spec_notes, r.attachments, r.status, r.created_at,
       public.buyer_alias(r.buyer_id) as buyer_label,
       rev.revealed,
       case when rev.revealed then pr.display_name end as buyer_name,
       case when rev.revealed then bp.company_name end as buyer_company,
       case when rev.revealed then bp.phone end as buyer_phone,
       case when rev.revealed then bp.contact_email end as buyer_email
from public.rfqs r
join public.stalls s on s.id = r.stall_id
join public.buyer_profiles bp on bp.user_id = r.buyer_id
join public.profiles pr on pr.id = r.buyer_id
cross join lateral (select public.buyer_revealed(r.buyer_id, s.company_id) as revealed) rev
where public.owns_stall(r.stall_id);

create view public.exhibitor_sample_orders as
select o.id, o.company_id, o.status, o.amount_inr, o.tracking_ref, o.created_at,
       (select jsonb_agg(jsonb_build_object('name', i.product_name, 'qty', i.qty))
        from public.sample_order_items i where i.order_id = o.id) as items,
       public.buyer_alias(o.buyer_id) as buyer_label,
       rev.revealed,
       case when rev.revealed and o.status in ('paid_in_escrow', 'shipped', 'received', 'closed') then o.ship_name end as ship_name,
       case when rev.revealed and o.status in ('paid_in_escrow', 'shipped', 'received', 'closed') then o.ship_address end as ship_address,
       case when rev.revealed and o.status in ('paid_in_escrow', 'shipped', 'received', 'closed') then o.ship_phone end as ship_phone
from public.sample_orders o
cross join lateral (select public.buyer_revealed(o.buyer_id, o.company_id) as revealed) rev
where public.owns_company(o.company_id) and o.status <> 'cancelled';

create view public.exhibitor_visit_bookings as
select v.id, v.company_id, v.kind, v.starts_at, v.ends_at, v.status, v.cancelled_by, v.notes,
       public.buyer_alias(v.buyer_id) as buyer_label,
       rev.revealed,
       case when rev.revealed then pr.display_name end as buyer_name,
       case when rev.revealed then bp.company_name end as buyer_company,
       case when rev.revealed then bp.phone end as buyer_phone
from public.visit_bookings v
join public.buyer_profiles bp on bp.user_id = v.buyer_id
join public.profiles pr on pr.id = v.buyer_id
cross join lateral (select public.buyer_revealed(v.buyer_id, v.company_id) as revealed) rev
where public.owns_company(v.company_id);

create view public.exhibitor_card_requests as
select e.id, e.company_id, e.status, e.created_at, e.decided_at,
       public.buyer_alias(e.buyer_id) as buyer_label,
       rev.revealed,
       case when rev.revealed then pr.display_name end as buyer_name,
       case when rev.revealed then bp.company_name end as buyer_company,
       case when rev.revealed then bp.phone end as buyer_phone,
       case when rev.revealed then bp.contact_email end as buyer_email
from public.card_exchanges e
join public.buyer_profiles bp on bp.user_id = e.buyer_id
join public.profiles pr on pr.id = e.buyer_id
cross join lateral (select public.buyer_revealed(e.buyer_id, e.company_id) as revealed) rev
where public.owns_company(e.company_id);

-- ---------- privileges ----------
revoke all on public.exhibitor_rfq_inbox, public.exhibitor_sample_orders,
              public.exhibitor_visit_bookings, public.exhibitor_card_requests from public, anon;
grant select on public.exhibitor_rfq_inbox, public.exhibitor_sample_orders,
                public.exhibitor_visit_bookings, public.exhibitor_card_requests to authenticated;

-- Client-callable functions: signed-in users only (each checks its own authorisation).
do $$
declare f text;
begin
  foreach f in array array[
    'send_quote(uuid, numeric, integer, timestamptz, text)',
    'revise_quote(uuid, numeric, integer, timestamptz, text)',
    'withdraw_quote(uuid)', 'accept_quote(uuid)', 'decline_quote(uuid)', 'cancel_rfq(uuid)',
    'checkout_samples(text, text, text, text)',
    'sample_transition(uuid, public.sample_status, text)',
    'book_visit(uuid, public.visit_kind, timestamptz, text)',
    'reschedule_visit(uuid, timestamptz)', 'cancel_visit(uuid)',
    'company_busy(uuid, timestamptz, timestamptz)', 'get_factory_address(uuid)',
    'request_card_exchange(uuid)', 'decide_card_exchange(uuid, boolean)', 'get_exhibitor_card(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
