-- Phase 9: privacy-safe analytics, plans and entitlements (billing OFF), sponsored placements, lead unlocks, admin tools.
-- Billing is not wired anywhere: no payment is collected for plans. With billing_enabled = false every entitlement is unlimited.

-- ---------- audit of admin actions ----------
create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid not null references public.profiles (id),
  action text not null check (char_length(action) <= 60),
  target text not null default '' check (char_length(target) <= 200),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.admin_actions enable row level security;
create policy admin_actions_read on public.admin_actions for select to authenticated using (public.is_admin());
create or replace function public.admin_actions_immutable() returns trigger language plpgsql as $$
begin raise exception 'The admin action log is append-only' using errcode = 'P0001'; end; $$;
create trigger admin_actions_no_change before update or delete on public.admin_actions
  for each row execute function public.admin_actions_immutable();

create or replace function public.flag_on(k text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from public.feature_flags where key = k), false);
$$;
grant execute on function public.flag_on(text) to anon, authenticated;

-- Plans only bite when both switches are on.
create or replace function public.billing_on()
returns boolean language sql stable security definer set search_path = public as $$
  select public.flag_on('billing_enabled') and public.flag_on('exhibitor_plans');
$$;
grant execute on function public.billing_on() to anon, authenticated;

insert into public.feature_flags (key, description) values
  ('analytics_dashboard', 'Exhibitor analytics dashboard (gated by the analytics entitlement when billing is on)')
on conflict (key) do nothing;

create or replace function public.admin_set_flag(p_key text, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.feature_flags set enabled = p_enabled, updated_at = now() where key = p_key;
  if not found then raise exception 'Unknown flag' using errcode = 'P0002'; end if;
  insert into public.admin_actions (admin_id, action, target, detail)
  values (auth.uid(), 'set_flag', p_key, jsonb_build_object('enabled', p_enabled));
end;
$$;

-- ---------- plans and entitlements ----------
create table public.plans (
  code text primary key check (code ~ '^[a-z]+$'),
  name text not null,
  price_inr_month integer not null check (price_inr_month >= 0),
  sort_order integer not null default 0
);
create table public.plan_entitlements (
  plan_code text not null references public.plans (code) on delete cascade,
  key text not null check (key in ('products_limit', 'analytics', 'verified_badge', 'lead_unlocks_per_month')),
  value integer not null check (value >= -1),   -- -1 = unlimited; booleans are 0/1
  primary key (plan_code, key)
);
alter table public.plans enable row level security;
alter table public.plan_entitlements enable row level security;
create policy plans_read on public.plans for select to anon, authenticated using (true);
create policy plan_ent_read on public.plan_entitlements for select to anon, authenticated using (true);
create policy plans_admin on public.plans for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy plan_ent_admin on public.plan_entitlements for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.plans (code, name, price_inr_month, sort_order) values
  ('free', 'Free', 0, 0), ('growth', 'Growth', 2999, 1), ('pro', 'Pro', 7999, 2);
insert into public.plan_entitlements (plan_code, key, value) values
  ('free', 'products_limit', 5), ('free', 'analytics', 0), ('free', 'verified_badge', 0), ('free', 'lead_unlocks_per_month', 0),
  ('growth', 'products_limit', 50), ('growth', 'analytics', 1), ('growth', 'verified_badge', 1), ('growth', 'lead_unlocks_per_month', 10),
  ('pro', 'products_limit', -1), ('pro', 'analytics', 1), ('pro', 'verified_badge', 1), ('pro', 'lead_unlocks_per_month', 50);

create table public.company_plans (
  company_id uuid primary key references public.companies (id) on delete cascade,
  plan_code text not null default 'free' references public.plans (code),
  changed_at timestamptz not null default now()
);
alter table public.company_plans enable row level security;
create policy company_plans_read on public.company_plans for select to authenticated
  using (public.owns_company(company_id) or public.is_admin());
-- No client writes: a plan changes only through admin_set_plan (and later a verified payment).

-- value for a company; unlimited while billing is off. Returns -1 for unlimited.
create or replace function public.company_entitlement(p_company uuid, p_key text)
returns integer language sql stable security definer set search_path = public as $$
  select case when not public.billing_on() then -1
    else coalesce((select pe.value from public.plan_entitlements pe
                   where pe.key = p_key
                     and pe.plan_code = coalesce((select plan_code from public.company_plans where company_id = p_company), 'free')), 0)
  end;
$$;
grant execute on function public.company_entitlement(uuid, text) to authenticated;

create or replace function public.admin_set_plan(p_company uuid, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if not exists (select 1 from public.plans where code = p_plan) then raise exception 'Unknown plan' using errcode = 'P0002'; end if;
  insert into public.company_plans (company_id, plan_code) values (p_company, p_plan)
  on conflict (company_id) do update set plan_code = excluded.plan_code, changed_at = now();
  insert into public.admin_actions (admin_id, action, target, detail)
  values (auth.uid(), 'set_plan', p_company::text, jsonb_build_object('plan', p_plan));
end;
$$;

-- Products limit, enforced in the database only while plans are switched on.
create or replace function public.enforce_products_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_company uuid; v_limit integer;
begin
  if not public.billing_on() then return new; end if;
  select company_id into v_company from public.stalls where id = new.stall_id;
  v_limit := public.company_entitlement(v_company, 'products_limit');
  if v_limit >= 0 and (select count(*) from public.products p join public.stalls s on s.id = p.stall_id
                       where s.company_id = v_company) >= v_limit then
    raise exception 'Your plan allows % products. Upgrade to add more.', v_limit using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger products_limit before insert on public.products
  for each row execute function public.enforce_products_limit();

-- ---------- analytics events (no user ids, no IPs) ----------
create table public.analytics_events (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('video_view', 'watch_time', 'stall_visit', 'rfq_start', 'call_start')),
  stall_id uuid not null references public.stalls (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  video_id uuid references public.stall_videos (id) on delete set null,
  video_kind text,
  seconds integer not null default 0 check (seconds between 0 and 600),
  session_hash text not null check (session_hash ~ '^[a-f0-9]{16,64}$'),   -- random per browser tab session, not linked to an account
  created_at timestamptz not null default now()
);
alter table public.analytics_events enable row level security;
create index analytics_company_idx on public.analytics_events (company_id, created_at desc);
create index analytics_stall_kind_idx on public.analytics_events (stall_id, kind, created_at desc);
create index analytics_session_idx on public.analytics_events (session_hash, created_at desc);
create policy analytics_admin_read on public.analytics_events for select to authenticated using (public.is_admin());
-- Nobody inserts directly: track_event() validates and throttles.

create or replace function public.track_event(p_kind text, p_stall uuid, p_video uuid, p_seconds integer, p_session text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_company uuid; v_vkind text;
begin
  if p_kind not in ('video_view', 'watch_time', 'stall_visit', 'rfq_start', 'call_start') then return false; end if;
  if p_session is null or p_session !~ '^[a-f0-9]{16,64}$' then return false; end if;
  select company_id into v_company from public.stalls where id = p_stall and status = 'published';
  if v_company is null then return false; end if;
  if auth.uid() is not null and public.owns_company(v_company) then return false; end if;   -- do not count the exhibitor's own visits
  -- throttle: 60 events per session per minute
  if (select count(*) from public.analytics_events where session_hash = p_session and created_at > now() - interval '1 minute') >= 60 then
    return false;
  end if;
  if p_kind in ('video_view', 'watch_time') then
    select kind::text into v_vkind from public.stall_videos where id = p_video and stall_id = p_stall and status = 'approved';
    if v_vkind is null then return false; end if;
  else
    p_video := null;
  end if;
  if p_kind = 'stall_visit' and exists (select 1 from public.analytics_events
       where session_hash = p_session and stall_id = p_stall and kind = 'stall_visit' and created_at > now() - interval '30 minutes') then
    return false;
  end if;
  insert into public.analytics_events (kind, stall_id, company_id, video_id, video_kind, seconds, session_hash)
  values (p_kind, p_stall, v_company, p_video, v_vkind, greatest(0, least(coalesce(p_seconds, 0), 600)), p_session);
  return true;
end;
$$;
revoke all on function public.track_event(text, uuid, uuid, integer, text) from public;
grant execute on function public.track_event(text, uuid, uuid, integer, text) to anon, authenticated;

create or replace function public.purge_old_events(p_days integer default 180)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.analytics_events where created_at < now() - make_interval(days => greatest(p_days, 30));
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.purge_old_events(integer) from public, anon, authenticated;

-- Guard shared by the aggregate functions: owner or admin, and the analytics entitlement when plans are on.
create or replace function public.analytics_guard(p_company uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.owns_company(p_company) or public.is_admin()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not public.flag_on('analytics_dashboard') then raise exception 'Analytics are switched off' using errcode = 'P0001'; end if;
  if not public.is_admin() and public.company_entitlement(p_company, 'analytics') = 0 then
    raise exception 'Analytics are not included in your plan' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.company_daily_stats(p_company uuid, p_days integer default 30)
returns table (day date, visits integer, unique_visitors integer, video_views integer, watch_seconds integer)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.analytics_guard(p_company);
  return query
  select d::date,
         coalesce(count(e.*) filter (where e.kind = 'stall_visit'), 0)::int,
         coalesce(count(distinct e.session_hash) filter (where e.kind = 'stall_visit'), 0)::int,
         coalesce(count(e.*) filter (where e.kind = 'video_view'), 0)::int,
         coalesce(sum(e.seconds) filter (where e.kind = 'watch_time'), 0)::int
  from generate_series(current_date - (least(greatest(p_days, 1), 365) - 1), current_date, interval '1 day') d
  left join public.analytics_events e on e.company_id = p_company and e.created_at::date = d::date
  group by d order by d;
end;
$$;

-- Watch-through = seconds watched / (video length x views), capped at 100%.
create or replace function public.company_video_stats(p_company uuid, p_days integer default 30)
returns table (video_kind text, views integer, watch_seconds integer, watch_through numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.analytics_guard(p_company);
  return query
  select k.kind,
         coalesce(v.views, 0)::int,
         coalesce(w.secs, 0)::int,
         case when coalesce(v.possible, 0) > 0 then round(least(1.0, w.secs::numeric / v.possible), 3) else 0 end
  from (values ('pitch'), ('factory'), ('product_demo')) k(kind)
  left join (select e.video_kind, count(*) as views, sum(coalesce(sv.duration_s, 0)) as possible
             from public.analytics_events e left join public.stall_videos sv on sv.id = e.video_id
             where e.company_id = p_company and e.kind = 'video_view' and e.created_at > now() - make_interval(days => least(greatest(p_days, 1), 365))
             group by e.video_kind) v on v.video_kind = k.kind
  left join (select e.video_kind, sum(e.seconds) as secs
             from public.analytics_events e
             where e.company_id = p_company and e.kind = 'watch_time' and e.created_at > now() - make_interval(days => least(greatest(p_days, 1), 365))
             group by e.video_kind) w on w.video_kind = k.kind
  order by array_position(array['pitch', 'factory', 'product_demo'], k.kind);
end;
$$;

-- Funnel counts events in the window (not unique people): visits, enquiries (RFQ + buyer chats), quotes, visits booked, funded orders.
create or replace function public.company_funnel(p_company uuid, p_days integer default 30)
returns table (stage text, n integer)
language plpgsql stable security definer set search_path = public as $$
declare v_since timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 365));
begin
  perform public.analytics_guard(p_company);
  return query
  select 'Stall visits', (select count(*)::int from public.analytics_events where company_id = p_company and kind = 'stall_visit' and created_at > v_since)
  union all
  select 'Chats and RFQs',
    (select count(*)::int from public.rfqs r join public.stalls s on s.id = r.stall_id where s.company_id = p_company and r.created_at > v_since)
    + (select count(*)::int from public.conversations c where c.company_id = p_company and c.initiated_by = 'buyer' and c.created_at > v_since)
  union all
  select 'Quotes sent', (select count(*)::int from public.quotes q join public.rfqs r on r.id = q.rfq_id join public.stalls s on s.id = r.stall_id
                         where s.company_id = p_company and q.created_at > v_since)
  union all
  select 'Visits booked', (select count(*)::int from public.visit_bookings where company_id = p_company and created_at > v_since)
  union all
  select 'Funded orders', (select count(*)::int from public.escrow_orders where company_id = p_company and funded_at > v_since);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['company_daily_stats(uuid, integer)', 'company_video_stats(uuid, integer)', 'company_funnel(uuid, integer)',
    'admin_set_flag(text, boolean)', 'admin_set_plan(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.analytics_guard(uuid) from public, anon, authenticated;
  revoke all on function public.enforce_products_limit() from public, anon, authenticated;
  revoke all on function public.admin_actions_immutable() from public, anon, authenticated;
end $$;

-- ---------- sponsored placements ----------
create table public.sponsored_placements (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('homepage_banner', 'featured_pavilion', 'pinned_pitch')),
  title text not null check (char_length(title) between 2 and 120),
  image_key text,
  link_url text check (link_url is null or link_url ~ '^(/[^/].*|https://.+)$'),
  company_id uuid references public.companies (id) on delete cascade,
  pavilion_id uuid references public.pavilions (id) on delete cascade,
  video_id uuid references public.stall_videos (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  enabled boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check ((kind = 'featured_pavilion' and pavilion_id is not null)
      or (kind = 'pinned_pitch' and video_id is not null)
      or (kind = 'homepage_banner'))
);
alter table public.sponsored_placements enable row level security;
create index sponsored_active_idx on public.sponsored_placements (kind, starts_at, ends_at) where enabled;
create policy sponsored_admin on public.sponsored_placements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create view public.active_sponsored_placements as
select id, kind, title, image_key, link_url, company_id, pavilion_id, video_id, starts_at, ends_at
from public.sponsored_placements
where enabled and now() >= starts_at and now() < ends_at and public.flag_on('sponsored_placements');
grant select on public.active_sponsored_placements to anon, authenticated;

-- ---------- paid lead unlocks (counter only) ----------
-- An unlock never reveals a buyer's identity: that stays behind buyer_consents. It only counts against a plan quota.
create table public.lead_unlocks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  rfq_id uuid not null references public.rfqs (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (company_id, rfq_id)
);
alter table public.lead_unlocks enable row level security;
create policy lead_unlocks_read on public.lead_unlocks for select to authenticated
  using (public.owns_company(company_id) or public.is_admin());

create or replace function public.unlock_lead(p_rfq uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_company uuid; v_limit integer; v_used integer;
begin
  v_company := public.stall_company_of_rfq(p_rfq);
  if v_company is null or not public.owns_company(v_company) then raise exception 'Lead not found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.lead_unlocks where company_id = v_company and rfq_id = p_rfq) then
    return (select count(*)::int from public.lead_unlocks where company_id = v_company and created_at >= date_trunc('month', now()));
  end if;
  if public.flag_on('paid_lead_unlocks') and public.billing_on() then
    v_limit := public.company_entitlement(v_company, 'lead_unlocks_per_month');
    select count(*) into v_used from public.lead_unlocks where company_id = v_company and created_at >= date_trunc('month', now());
    if v_limit >= 0 and v_used >= v_limit then
      raise exception 'Your plan has no lead unlocks left this month' using errcode = 'P0001';
    end if;
  end if;
  insert into public.lead_unlocks (company_id, rfq_id) values (v_company, p_rfq);
  return (select count(*)::int from public.lead_unlocks where company_id = v_company and created_at >= date_trunc('month', now()));
end;
$$;
revoke all on function public.unlock_lead(uuid) from public, anon;
grant execute on function public.unlock_lead(uuid) to authenticated;

-- ---------- admin console data ----------
create or replace function public.admin_list_users(p_q text default '', p_limit integer default 100)
returns table (id uuid, email text, role text, full_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
  select p.id, u.email::text, p.role::text, p.full_name, p.created_at
  from public.profiles p join auth.users u on u.id = p.id
  where coalesce(p_q, '') = '' or u.email ilike '%' || p_q || '%' or p.full_name ilike '%' || p_q || '%'
  order by p.created_at desc limit least(greatest(p_limit, 1), 500);
end;
$$;

create or replace function public.admin_platform_stats()
returns table (metric text, n bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
  select 'Buyers', count(*) from public.profiles where role = 'buyer'
  union all select 'Exhibitors', count(*) from public.profiles where role = 'exhibitor'
  union all select 'Published stalls', count(*) from public.stalls where status = 'published'
  union all select 'RFQs', count(*) from public.rfqs
  union all select 'Escrow orders funded', count(*) from public.escrow_orders where funded_at is not null
  union all select 'Open reports', count(*) from public.user_reports where status = 'open'
  union all select 'Stall visits (30d)', count(*) from public.analytics_events where kind = 'stall_visit' and created_at > now() - interval '30 days';
end;
$$;
do $$
declare f text;
begin
  foreach f in array array['admin_list_users(text, integer)', 'admin_platform_stats()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
