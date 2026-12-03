-- Phase 8: internal ledger, escrow orders, dispatch proof, disputes, timers. RAZORPAY TEST MODE ONLY.
-- No real money moves anywhere in this migration: payouts and refunds are SIMULATED ledger entries.
-- Money-moving functions are callable only by the server (service_role); clients get read access and
-- the buyer/exhibitor/admin action functions below.

insert into public.app_settings (key, value, description) values
  ('payments_mode', '"test"', 'Razorpay mode. Only "test" is supported by this codebase.'),
  ('escrow_fee_bps', '0', 'Platform fee on release, in basis points (billing is disabled: 0)'),
  ('escrow_proof_deadline_days', '30', 'Auto-refund when the exhibitor submits no dispatch proof within this many days of funding'),
  ('escrow_auto_deliver_days', '10', 'Auto-mark delivered this many days after dispatch is verified'),
  ('escrow_release_hold_days', '3', 'After delivery, funds auto-release to the exhibitor after this many days unless disputed')
on conflict (key) do nothing;

create or replace function public.setting_int(k text, d integer)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::integer from public.app_settings where key = k), d);
$$;
revoke all on function public.setting_int(text, integer) from public, anon, authenticated;

create type public.escrow_status as enum
  ('created', 'funded', 'in_production', 'dispatch_proof_submitted', 'dispatch_verified',
   'delivered', 'released', 'disputed', 'refunded', 'cancelled');
create type public.escrow_kind as enum ('sample', 'advance');

create table public.escrow_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles (id) on delete restrict,
  company_id uuid not null references public.companies (id) on delete restrict,
  kind public.escrow_kind not null,
  sample_order_id uuid unique references public.sample_orders (id) on delete restrict,
  quote_id uuid references public.quotes (id) on delete restrict,
  amount_paise bigint not null check (amount_paise >= 100),
  currency text not null default 'INR' check (currency = 'INR'),
  status public.escrow_status not null default 'created',
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  funded_at timestamptz,
  proof_verified_at timestamptz,
  delivered_at timestamptz,
  release_after timestamptz,
  released_at timestamptz,
  refunded_at timestamptz,
  paused_status public.escrow_status,   -- where a disputed order resumes from (informational)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'sample' and sample_order_id is not null) or (kind = 'advance' and quote_id is not null))
);
alter table public.escrow_orders enable row level security;
create index escrow_orders_buyer_idx on public.escrow_orders (buyer_id, created_at desc);
create index escrow_orders_company_idx on public.escrow_orders (company_id, status);
create index escrow_orders_timer_idx on public.escrow_orders (status, funded_at, proof_verified_at, release_after);
create unique index escrow_one_advance_per_quote on public.escrow_orders (quote_id)
  where kind = 'advance' and status not in ('cancelled', 'refunded');

create or replace function public.escrow_company(oid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select company_id from public.escrow_orders where id = oid;
$$;
create or replace function public.escrow_buyer(oid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select buyer_id from public.escrow_orders where id = oid;
$$;
revoke all on function public.escrow_company(uuid), public.escrow_buyer(uuid) from public, anon;
grant execute on function public.escrow_company(uuid), public.escrow_buyer(uuid) to authenticated;

create policy escrow_buyer_select on public.escrow_orders for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());
-- Exhibitors read the alias view below, never this table. No client writes at all.

-- State machine (mirrored in src/lib/payments/states.ts).
create or replace function public.guard_escrow_update()
returns trigger language plpgsql as $$
begin
  if new.buyer_id <> old.buyer_id or new.company_id <> old.company_id or new.kind <> old.kind
     or new.amount_paise <> old.amount_paise or new.sample_order_id is distinct from old.sample_order_id
     or new.quote_id is distinct from old.quote_id then
    raise exception 'Escrow order details are fixed' using errcode = 'P0001';
  end if;
  if new.status is distinct from old.status and not (
        (old.status = 'created' and new.status in ('funded', 'cancelled'))
     or (old.status = 'funded' and new.status in ('in_production', 'dispatch_proof_submitted', 'disputed', 'refunded'))
     or (old.status = 'in_production' and new.status in ('dispatch_proof_submitted', 'disputed', 'refunded'))
     or (old.status = 'dispatch_proof_submitted' and new.status in ('dispatch_verified', 'in_production', 'disputed'))
     or (old.status = 'dispatch_verified' and new.status in ('delivered', 'disputed'))
     or (old.status = 'delivered' and new.status in ('released', 'disputed'))
     or (old.status = 'disputed' and new.status in ('released', 'refunded'))) then
    raise exception 'Invalid order transition: % to %', old.status, new.status using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger escrow_orders_guard before update on public.escrow_orders
  for each row execute function public.guard_escrow_update();

-- ---------- ledger (double entry, immutable, always balanced) ----------
create table public.ledger_txns (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  order_id uuid not null references public.escrow_orders (id) on delete restrict,
  kind text not null check (kind in ('fund', 'release', 'payout', 'refund')),
  created_at timestamptz not null default now()
);
create table public.ledger_entries (
  id bigint generated always as identity primary key,
  txn_id uuid not null references public.ledger_txns (id) on delete restrict,
  order_id uuid not null references public.escrow_orders (id) on delete restrict,
  account text not null check (account in ('external_in', 'escrow_held', 'exhibitor_payable', 'platform_fee', 'external_out')),
  amount_paise bigint not null check (amount_paise <> 0),  -- signed: the entries of one txn sum to zero
  created_at timestamptz not null default now()
);
alter table public.ledger_txns enable row level security;
alter table public.ledger_entries enable row level security;
create index ledger_entries_order_idx on public.ledger_entries (order_id, account);
create index ledger_entries_txn_idx on public.ledger_entries (txn_id);
create policy ledger_txns_read on public.ledger_txns for select to authenticated
  using (public.is_admin() or public.escrow_buyer(order_id) = auth.uid());
create policy ledger_entries_read on public.ledger_entries for select to authenticated
  using (public.is_admin() or public.escrow_buyer(order_id) = auth.uid());

create or replace function public.ledger_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'The ledger is append-only' using errcode = 'P0001';
end;
$$;
create trigger ledger_txns_ro before update or delete on public.ledger_txns for each row execute function public.ledger_immutable();
create trigger ledger_entries_ro before update or delete on public.ledger_entries for each row execute function public.ledger_immutable();
create trigger ledger_entries_no_truncate before truncate on public.ledger_entries for each statement execute function public.ledger_immutable();

-- Checked at COMMIT: every transaction must sum to exactly zero.
create or replace function public.ledger_check_balanced()
returns trigger language plpgsql as $$
declare s bigint;
begin
  select coalesce(sum(amount_paise), 0) into s from public.ledger_entries where txn_id = new.txn_id;
  if s <> 0 then
    raise exception 'Ledger transaction % does not balance (off by %)', new.txn_id, s using errcode = 'P0001';
  end if;
  return null;
end;
$$;
create constraint trigger ledger_entries_balanced after insert on public.ledger_entries
  deferrable initially deferred for each row execute function public.ledger_check_balanced();

-- Posts one balanced transaction exactly once per idempotency key. Returns false if it already existed.
create or replace function public.ledger_post(p_key text, p_order uuid, p_kind text, p_lines jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_txn uuid; l jsonb; total bigint := 0;
begin
  for l in select * from jsonb_array_elements(p_lines) loop
    total := total + (l ->> 'amount')::bigint;
  end loop;
  if total <> 0 then raise exception 'Ledger lines must sum to zero' using errcode = 'P0001'; end if;
  insert into public.ledger_txns (idempotency_key, order_id, kind) values (p_key, p_order, p_kind)
  on conflict (idempotency_key) do nothing returning id into v_txn;
  if v_txn is null then return false; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    if (l ->> 'amount')::bigint <> 0 then
      insert into public.ledger_entries (txn_id, order_id, account, amount_paise)
      values (v_txn, p_order, l ->> 'account', (l ->> 'amount')::bigint);
    end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.ledger_post(text, uuid, text, jsonb) from public, anon, authenticated;

create view public.ledger_balances as
select order_id, account, sum(amount_paise)::bigint as balance_paise
from public.ledger_entries group by order_id, account;
revoke all on public.ledger_balances from public, anon;
grant select on public.ledger_balances to authenticated;
alter view public.ledger_balances set (security_invoker = true);

create table public.escrow_holds (
  order_id uuid primary key references public.escrow_orders (id) on delete restrict,
  amount_paise bigint not null check (amount_paise > 0),
  status text not null default 'held' check (status in ('held', 'released', 'refunded')),
  held_at timestamptz not null default now(),
  settled_at timestamptz
);
alter table public.escrow_holds enable row level security;
create policy holds_read on public.escrow_holds for select to authenticated
  using (public.is_admin() or public.escrow_buyer(order_id) = auth.uid());

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.escrow_orders (id) on delete restrict,
  company_id uuid not null references public.companies (id) on delete restrict,
  amount_paise bigint not null check (amount_paise >= 0),
  fee_paise bigint not null default 0 check (fee_paise >= 0),
  status text not null default 'simulated_paid' check (status in ('simulated_paid')),
  reference text not null,
  created_at timestamptz not null default now()
);
alter table public.payouts enable row level security;
create policy payouts_read on public.payouts for select to authenticated
  using (public.is_admin() or public.owns_company(company_id));

-- ---------- webhooks: signature checked in the route, de-duplicated here ----------
create table public.webhook_events (
  event_id text primary key,
  event_type text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text
);
alter table public.webhook_events enable row level security;  -- no policies: service role only

-- ---------- dispatch proof ----------
create table public.dispatch_proofs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.escrow_orders (id) on delete cascade,
  video_key text not null check (video_key ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(mp4|webm)$'),
  courier text not null check (char_length(courier) between 2 and 100),
  tracking_no text not null check (char_length(tracking_no) between 3 and 100),
  dispatched_on date not null,
  notes text not null default '' check (char_length(notes) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 500),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.dispatch_proofs enable row level security;
create index dispatch_proofs_order_idx on public.dispatch_proofs (order_id, created_at desc);
create index dispatch_proofs_pending_idx on public.dispatch_proofs (created_at) where status = 'pending';
create policy proofs_read on public.dispatch_proofs for select to authenticated
  using (public.is_admin() or public.escrow_buyer(order_id) = auth.uid() or public.owns_company(public.escrow_company(order_id)));

-- ---------- disputes ----------
create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.escrow_orders (id) on delete restrict,
  opened_by uuid not null references public.profiles (id),
  from_status public.escrow_status not null,
  reason text not null check (char_length(reason) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  outcome text check (outcome in ('release', 'refund')),
  resolution_note text not null default '' check (char_length(resolution_note) <= 1000),
  resolved_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
alter table public.disputes enable row level security;
create unique index disputes_one_open on public.disputes (order_id) where status = 'open';
create table public.dispute_evidence (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references public.disputes (id) on delete cascade,
  uploader_id uuid not null references public.profiles (id),
  storage_key text not null check (storage_key ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|jpeg|webp|mp4|webm)$'),
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
alter table public.dispute_evidence enable row level security;
create index dispute_evidence_idx on public.dispute_evidence (dispute_id, created_at);
create policy disputes_read on public.disputes for select to authenticated
  using (public.is_admin() or public.escrow_buyer(order_id) = auth.uid() or public.owns_company(public.escrow_company(order_id)));
create policy evidence_read on public.dispute_evidence for select to authenticated
  using (exists (select 1 from public.disputes d where d.id = dispute_id and
         (public.is_admin() or public.escrow_buyer(d.order_id) = auth.uid() or public.owns_company(public.escrow_company(d.order_id)))));

-- ---------- internal settlement helpers ----------
create or replace function public.escrow_fee(p_amount bigint)
returns bigint language sql stable security definer set search_path = public as $$
  select (p_amount * public.setting_int('escrow_fee_bps', 0) / 10000)::bigint;
$$;
revoke all on function public.escrow_fee(bigint) from public, anon, authenticated;

-- Release held funds to the exhibitor and record the SIMULATED payout.
create or replace function public.escrow_settle_release(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.escrow_orders; v_fee bigint; v_net bigint;
begin
  select * into o from public.escrow_orders where id = p_order for update;
  v_fee := public.escrow_fee(o.amount_paise);
  v_net := o.amount_paise - v_fee;
  perform public.ledger_post('release:' || o.id, o.id, 'release', jsonb_build_array(
    jsonb_build_object('account', 'escrow_held', 'amount', -o.amount_paise),
    jsonb_build_object('account', 'exhibitor_payable', 'amount', v_net),
    jsonb_build_object('account', 'platform_fee', 'amount', v_fee)));
  perform public.ledger_post('payout:' || o.id, o.id, 'payout', jsonb_build_array(
    jsonb_build_object('account', 'exhibitor_payable', 'amount', -v_net),
    jsonb_build_object('account', 'external_out', 'amount', v_net)));
  insert into public.payouts (order_id, company_id, amount_paise, fee_paise, reference)
  values (o.id, o.company_id, v_net, v_fee, 'SIM-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
  on conflict (order_id) do nothing;
  update public.escrow_holds set status = 'released', settled_at = now() where order_id = o.id;
  update public.escrow_orders set status = 'released', released_at = now() where id = o.id;
  if o.sample_order_id is not null then
    update public.sample_orders set status = 'closed' where id = o.sample_order_id and status = 'received';
  end if;
end;
$$;
revoke all on function public.escrow_settle_release(uuid) from public, anon, authenticated;

create or replace function public.escrow_settle_refund(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.escrow_orders;
begin
  select * into o from public.escrow_orders where id = p_order for update;
  perform public.ledger_post('refund:' || o.id, o.id, 'refund', jsonb_build_array(
    jsonb_build_object('account', 'escrow_held', 'amount', -o.amount_paise),
    jsonb_build_object('account', 'external_out', 'amount', o.amount_paise)));
  update public.escrow_holds set status = 'refunded', settled_at = now() where order_id = o.id;
  update public.escrow_orders set status = 'refunded', refunded_at = now() where id = o.id;
end;
$$;
revoke all on function public.escrow_settle_refund(uuid) from public, anon, authenticated;

-- ---------- buyer actions ----------
create or replace function public.escrow_create_for_sample(p_sample uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare so public.sample_orders; v_id uuid; v_paise bigint;
begin
  select * into so from public.sample_orders where id = p_sample;
  if so.id is null or so.buyer_id <> auth.uid() then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if so.status <> 'requested' then raise exception 'This order can no longer be paid' using errcode = 'P0001'; end if;
  v_paise := round(so.amount_inr * 100)::bigint;
  if v_paise < 100 then raise exception 'This order has no price yet. Ask the exhibitor for a quote.' using errcode = 'P0001'; end if;
  select id into v_id from public.escrow_orders where sample_order_id = so.id;
  if v_id is not null then return v_id; end if;
  insert into public.escrow_orders (buyer_id, company_id, kind, sample_order_id, amount_paise)
  values (so.buyer_id, so.company_id, 'sample', so.id, v_paise) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.escrow_create_advance(p_quote uuid, p_percent integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare q public.quotes; r public.rfqs; v_id uuid; v_paise bigint;
begin
  if p_percent < 10 or p_percent > 100 then raise exception 'Advance must be 10 to 100 percent' using errcode = 'P0001'; end if;
  select * into q from public.quotes where id = p_quote;
  select * into r from public.rfqs where id = q.rfq_id;
  if q.id is null or r.buyer_id <> auth.uid() then raise exception 'Quote not found' using errcode = 'P0002'; end if;
  if q.status <> 'accepted' then raise exception 'Accept the quote before paying an advance' using errcode = 'P0001'; end if;
  v_paise := round(q.price * r.qty * p_percent)::bigint;  -- price (Rs) * qty * percent = paise
  if v_paise < 100 then raise exception 'Amount is too small' using errcode = 'P0001'; end if;
  insert into public.escrow_orders (buyer_id, company_id, kind, quote_id, amount_paise)
  values (r.buyer_id, public.stall_company(r.stall_id), 'advance', q.id, v_paise)
  on conflict (quote_id) where kind = 'advance' and status not in ('cancelled', 'refunded') do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.escrow_orders
      where quote_id = q.id and kind = 'advance' and status not in ('cancelled', 'refunded');
  end if;
  return v_id;
end;
$$;

create or replace function public.escrow_cancel(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.escrow_orders set status = 'cancelled' where id = p_order and buyer_id = auth.uid() and status = 'created';
  if not found then raise exception 'Only an unpaid order can be cancelled' using errcode = 'P0001'; end if;
end;
$$;

create or replace function public.escrow_confirm_delivery(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.escrow_orders;
begin
  select * into o from public.escrow_orders where id = p_order for update;
  if o.id is null or o.buyer_id <> auth.uid() then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status <> 'dispatch_verified' then raise exception 'Delivery can be confirmed after dispatch is verified' using errcode = 'P0001'; end if;
  update public.escrow_orders set status = 'delivered', delivered_at = now(),
    release_after = now() + make_interval(days => public.setting_int('escrow_release_hold_days', 3)) where id = o.id;
  if o.sample_order_id is not null then
    update public.sample_orders set status = 'received' where id = o.sample_order_id and status = 'shipped';
  end if;
end;
$$;

create or replace function public.escrow_release(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.escrow_orders;
begin
  select * into o from public.escrow_orders where id = p_order for update;
  if o.id is null or o.buyer_id <> auth.uid() then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status <> 'delivered' then raise exception 'Funds can be released after delivery is confirmed' using errcode = 'P0001'; end if;
  perform public.escrow_settle_release(o.id);
end;
$$;

create or replace function public.escrow_open_dispute(p_order uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.escrow_orders; v_id uuid;
begin
  select * into o from public.escrow_orders where id = p_order for update;
  if o.id is null or o.buyer_id <> auth.uid() then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status not in ('funded', 'in_production', 'dispatch_proof_submitted', 'dispatch_verified', 'delivered') then
    raise exception 'A dispute cannot be opened in status %', o.status using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Describe the problem (at least 10 characters)' using errcode = 'P0001';
  end if;
  insert into public.disputes (order_id, opened_by, from_status, reason) values (o.id, auth.uid(), o.status, left(btrim(p_reason), 2000))
  returning id into v_id;
  update public.escrow_orders set status = 'disputed', paused_status = o.status where id = o.id;
  return v_id;
end;
$$;

create or replace function public.escrow_add_evidence(p_dispute uuid, p_key text, p_note text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare d public.disputes; v_id uuid;
begin
  select * into d from public.disputes where id = p_dispute;
  if d.id is null or not (public.is_admin() or public.escrow_buyer(d.order_id) = auth.uid()
                          or public.owns_company(public.escrow_company(d.order_id))) then
    raise exception 'Dispute not found' using errcode = 'P0002';
  end if;
  if d.status <> 'open' then raise exception 'This dispute is closed' using errcode = 'P0001'; end if;
  if p_key not like auth.uid()::text || '/%' then raise exception 'Invalid file' using errcode = '42501'; end if;
  if (select count(*) from public.dispute_evidence where dispute_id = d.id) >= 30 then
    raise exception 'Too many files on this dispute' using errcode = 'P0001';
  end if;
  insert into public.dispute_evidence (dispute_id, uploader_id, storage_key, note)
  values (d.id, auth.uid(), p_key, left(coalesce(p_note, ''), 1000)) returning id into v_id;
  return v_id;
end;
$$;

-- ---------- exhibitor actions ----------
create or replace function public.escrow_start_production(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.escrow_orders set status = 'in_production'
    where id = p_order and status = 'funded' and public.owns_company(company_id);
  if not found then raise exception 'Order not found or not funded' using errcode = 'P0001'; end if;
end;
$$;

create or replace function public.escrow_submit_proof(
  p_order uuid, p_video_key text, p_courier text, p_tracking text, p_dispatched_on date, p_notes text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.escrow_orders; v_id uuid;
begin
  select * into o from public.escrow_orders where id = p_order for update;
  if o.id is null or not public.owns_company(o.company_id) then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status not in ('funded', 'in_production') then
    raise exception 'Dispatch proof can be submitted once the order is funded' using errcode = 'P0001';
  end if;
  if p_video_key not like auth.uid()::text || '/%' then raise exception 'Invalid file' using errcode = '42501'; end if;
  if p_dispatched_on > current_date + 1 or p_dispatched_on < current_date - 30 then
    raise exception 'Dispatch date looks wrong' using errcode = 'P0001';
  end if;
  insert into public.dispatch_proofs (order_id, video_key, courier, tracking_no, dispatched_on, notes)
  values (o.id, p_video_key, btrim(p_courier), btrim(p_tracking), p_dispatched_on, left(coalesce(p_notes, ''), 1000))
  returning id into v_id;
  update public.escrow_orders set status = 'dispatch_proof_submitted' where id = o.id;
  return v_id;
end;
$$;

-- ---------- admin ----------
create or replace function public.escrow_review_proof(p_proof uuid, p_approve boolean, p_reason text default '')
returns void language plpgsql security definer set search_path = public as $$
declare pr public.dispatch_proofs; o public.escrow_orders;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into pr from public.dispatch_proofs where id = p_proof for update;
  if pr.id is null then raise exception 'Proof not found' using errcode = 'P0002'; end if;
  if pr.status <> 'pending' then raise exception 'Proof already reviewed' using errcode = 'P0001'; end if;
  select * into o from public.escrow_orders where id = pr.order_id for update;
  if o.status <> 'dispatch_proof_submitted' then raise exception 'Order is not waiting for proof review' using errcode = 'P0001'; end if;
  if not p_approve and char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Give a reason when rejecting proof' using errcode = 'P0001';
  end if;
  update public.dispatch_proofs set status = case when p_approve then 'verified' else 'rejected' end,
    reject_reason = case when p_approve then null else left(btrim(p_reason), 500) end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = pr.id;
  if p_approve then
    update public.escrow_orders set status = 'dispatch_verified', proof_verified_at = now() where id = o.id;
    if o.sample_order_id is not null then
      update public.sample_orders set status = 'shipped', tracking_ref = left(pr.courier || ' ' || pr.tracking_no, 100)
        where id = o.sample_order_id and status = 'paid_in_escrow';
    end if;
  else
    update public.escrow_orders set status = 'in_production' where id = o.id;
  end if;
end;
$$;

create or replace function public.escrow_resolve_dispute(p_dispute uuid, p_outcome text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare d public.disputes;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if p_outcome not in ('release', 'refund') then raise exception 'Outcome must be release or refund' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 10 then
    raise exception 'Explain the decision (at least 10 characters)' using errcode = 'P0001';
  end if;
  select * into d from public.disputes where id = p_dispute for update;
  if d.id is null then raise exception 'Dispute not found' using errcode = 'P0002'; end if;
  if d.status <> 'open' then raise exception 'Dispute already resolved' using errcode = 'P0001'; end if;
  update public.disputes set status = 'resolved', outcome = p_outcome, resolution_note = left(btrim(p_note), 1000),
    resolved_by = auth.uid(), resolved_at = now() where id = d.id;
  if p_outcome = 'release' then perform public.escrow_settle_release(d.order_id);
  else perform public.escrow_settle_refund(d.order_id); end if;
end;
$$;

-- ---------- server-only (service_role) ----------
create or replace function public.escrow_attach_razorpay(p_order uuid, p_rzp_order text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.escrow_orders set razorpay_order_id = p_rzp_order
  where id = p_order and status = 'created' and (razorpay_order_id is null or razorpay_order_id = p_rzp_order);
  if not found then raise exception 'Order cannot take a payment' using errcode = 'P0001'; end if;
end;
$$;

-- Idempotent: the same payment can arrive from the browser callback AND the webhook, any number of times.
create or replace function public.escrow_mark_funded(p_rzp_order text, p_payment text, p_amount_paise bigint)
returns text language plpgsql security definer set search_path = public as $$
declare o public.escrow_orders;
begin
  select * into o from public.escrow_orders where razorpay_order_id = p_rzp_order for update;
  if o.id is null then raise exception 'Unknown payment order' using errcode = 'P0002'; end if;
  if o.status <> 'created' then
    if o.razorpay_payment_id = p_payment then return 'duplicate'; end if;
    raise exception 'Order is already %', o.status using errcode = 'P0001';
  end if;
  if p_amount_paise <> o.amount_paise then
    raise exception 'Paid amount % does not match order amount %', p_amount_paise, o.amount_paise using errcode = 'P0001';
  end if;
  update public.escrow_orders set status = 'funded', razorpay_payment_id = p_payment, funded_at = now() where id = o.id;
  perform public.ledger_post('fund:' || o.id, o.id, 'fund', jsonb_build_array(
    jsonb_build_object('account', 'external_in', 'amount', -o.amount_paise),
    jsonb_build_object('account', 'escrow_held', 'amount', o.amount_paise)));
  insert into public.escrow_holds (order_id, amount_paise) values (o.id, o.amount_paise) on conflict do nothing;
  if o.sample_order_id is not null then
    update public.sample_orders set status = 'paid_in_escrow', escrow_ref = left(p_payment, 60) where id = o.sample_order_id and status = 'requested';
    perform public.record_consent(o.buyer_id, o.company_id, 'sample_paid', o.sample_order_id);
  end if;
  return 'funded';
end;
$$;

create or replace function public.escrow_run_timers()
returns table (auto_refunded integer, auto_delivered integer, auto_released integer)
language plpgsql security definer set search_path = public as $$
declare r record; a integer := 0; b integer := 0; c integer := 0;
begin
  for r in select id from public.escrow_orders
           where status in ('funded', 'in_production')
             and funded_at < now() - make_interval(days => public.setting_int('escrow_proof_deadline_days', 30)) for update skip locked
  loop perform public.escrow_settle_refund(r.id); a := a + 1; end loop;
  for r in select id, sample_order_id from public.escrow_orders
           where status = 'dispatch_verified'
             and proof_verified_at < now() - make_interval(days => public.setting_int('escrow_auto_deliver_days', 10)) for update skip locked
  loop
    update public.escrow_orders set status = 'delivered', delivered_at = now(),
      release_after = now() + make_interval(days => public.setting_int('escrow_release_hold_days', 3)) where id = r.id;
    if r.sample_order_id is not null then
      update public.sample_orders set status = 'received' where id = r.sample_order_id and status = 'shipped';
    end if;
    b := b + 1;
  end loop;
  for r in select id from public.escrow_orders where status = 'delivered' and release_after <= now() for update skip locked
  loop perform public.escrow_settle_release(r.id); c := c + 1; end loop;
  auto_refunded := a; auto_delivered := b; auto_released := c;
  return next;
end;
$$;

-- ---------- sample_transition: the money steps now belong to the escrow flow ----------
create or replace function public.sample_transition(p_order uuid, p_to public.sample_status, p_tracking text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o public.sample_orders;
begin
  select * into o from public.sample_orders where id = p_order for update;
  if o.id is null or o.buyer_id <> auth.uid() then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if p_to <> 'cancelled' then
    raise exception 'Payment, dispatch and delivery now go through the escrow order' using errcode = 'P0001';
  end if;
  if o.status <> 'requested' then raise exception 'Only an unpaid order can be cancelled' using errcode = 'P0001'; end if;
  update public.sample_orders set status = 'cancelled' where id = o.id;
  update public.escrow_orders set status = 'cancelled' where sample_order_id = o.id and status = 'created';
end;
$$;

-- ---------- exhibitor view ----------
create view public.exhibitor_escrow_orders as
select e.id, e.company_id, e.kind, e.amount_paise, e.status, e.created_at, e.funded_at, e.delivered_at, e.release_after,
       public.buyer_alias(e.buyer_id) as buyer_label, rev.revealed,
       case when rev.revealed and e.sample_order_id is not null and e.status <> 'created' then so.ship_name end as ship_name,
       case when rev.revealed and e.sample_order_id is not null and e.status <> 'created' then so.ship_address end as ship_address,
       case when rev.revealed and e.sample_order_id is not null and e.status <> 'created' then so.ship_phone end as ship_phone,
       (select p.status from public.dispatch_proofs p where p.order_id = e.id order by p.created_at desc limit 1) as proof_status,
       (select p.reject_reason from public.dispatch_proofs p where p.order_id = e.id order by p.created_at desc limit 1) as proof_reject_reason
from public.escrow_orders e
left join public.sample_orders so on so.id = e.sample_order_id
cross join lateral (select public.buyer_revealed(e.buyer_id, e.company_id) as revealed) rev
where public.owns_company(e.company_id) and e.status <> 'cancelled';
revoke all on public.exhibitor_escrow_orders from public, anon;
grant select on public.exhibitor_escrow_orders to authenticated;

-- ---------- grants ----------
do $$
declare f text;
begin
  foreach f in array array[
    'escrow_create_for_sample(uuid)', 'escrow_create_advance(uuid, integer)', 'escrow_cancel(uuid)',
    'escrow_confirm_delivery(uuid)', 'escrow_release(uuid)', 'escrow_open_dispute(uuid, text)',
    'escrow_add_evidence(uuid, text, text)', 'escrow_start_production(uuid)',
    'escrow_submit_proof(uuid, text, text, text, date, text)', 'escrow_review_proof(uuid, boolean, text)',
    'escrow_resolve_dispute(uuid, text, text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array[
    'escrow_attach_razorpay(uuid, text)', 'escrow_mark_funded(text, text, bigint)', 'escrow_run_timers()']
  loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- Optional (pg_cron): run the timers every 15 minutes inside the database.
--   select cron.schedule('escrow-timers', '*/15 * * * *', $$select public.escrow_run_timers()$$);
-- The app also exposes /api/cron/escrow (protected by CRON_SECRET) for an external scheduler or Supabase edge cron.
