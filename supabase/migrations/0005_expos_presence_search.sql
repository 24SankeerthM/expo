-- Phase 4: expos, pavilions, applications, live presence (Realtime), search + ranking.

create extension if not exists pg_trgm with schema extensions;

-- ---------- expo status derived from time ----------
create type public.expo_status as enum ('upcoming', 'live', 'ended');

create or replace function public.expo_status_at(starts timestamptz, ends timestamptz, at timestamptz default now())
returns public.expo_status language sql immutable as $$
  select (case when at < starts then 'upcoming' when at >= ends then 'ended' else 'live' end)::public.expo_status;
$$;

create table public.expos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 150),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  theme text not null default '' check (char_length(theme) <= 100),
  description text not null default '' check (char_length(description) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.expo_status not null default 'upcoming',
  banner_key text,
  -- Monetisation slots (unused for now; billing is off)
  sponsor_name text,
  sponsor_banner_key text,
  featured_rank integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expos_dates check (ends_at > starts_at)
);
alter table public.expos enable row level security;

-- Status is always derived from the dates, never typed in by hand.
create or replace function public.set_expo_status()
returns trigger language plpgsql as $$
begin
  new.status := public.expo_status_at(new.starts_at, new.ends_at);
  new.updated_at := now();
  return new;
end;
$$;
create trigger expos_status before insert or update on public.expos
  for each row execute function public.set_expo_status();

-- Run every minute via pg_cron if enabled, and lazily from the buyer home page.
-- select cron.schedule('sync-expo-status', '* * * * *', 'select public.sync_expo_status()');
create or replace function public.sync_expo_status()
returns void language sql security definer set search_path = public as $$
  update public.expos set starts_at = starts_at
  where status <> public.expo_status_at(starts_at, ends_at);
$$;
revoke all on function public.sync_expo_status() from public;
grant execute on function public.sync_expo_status() to anon, authenticated;

create policy expos_read on public.expos for select to anon, authenticated using (true);
create policy expos_admin_write on public.expos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- pavilions ----------
create table public.pavilions (
  id uuid primary key default gen_random_uuid(),
  expo_id uuid not null references public.expos (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  sort_order integer not null default 0,
  sponsor_name text,
  featured_rank integer,
  created_at timestamptz not null default now(),
  unique (id, expo_id)
);
alter table public.pavilions enable row level security;
create index pavilions_expo_idx on public.pavilions (expo_id);
create policy pavilions_read on public.pavilions for select to anon, authenticated using (true);
create policy pavilions_admin_write on public.pavilions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- expo_stalls (application + placement) ----------
create type public.expo_stall_status as enum ('applied', 'approved', 'rejected');

create table public.expo_stalls (
  id uuid primary key default gen_random_uuid(),
  expo_id uuid not null references public.expos (id) on delete cascade,
  pavilion_id uuid,
  stall_id uuid not null references public.stalls (id) on delete cascade,
  status public.expo_stall_status not null default 'applied',
  applied_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (expo_id, stall_id),
  -- a stall can only sit in a pavilion of the same expo
  foreign key (pavilion_id, expo_id) references public.pavilions (id, expo_id) on delete set null (pavilion_id)
);
alter table public.expo_stalls enable row level security;
create index expo_stalls_stall_idx on public.expo_stalls (stall_id);

create or replace function public.guard_expo_stall()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select status from public.expos where id = new.expo_id) = 'ended' then
      raise exception 'This expo has ended' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.stalls where id = new.stall_id and status = 'published') then
      raise exception 'Publish your stall before applying' using errcode = 'P0001';
    end if;
  else
    if new.expo_id <> old.expo_id or new.stall_id <> old.stall_id then
      raise exception 'Application target cannot change' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status then
      if new.status = 'applied' then
        raise exception 'A decided application cannot return to applied' using errcode = 'P0001';
      end if;
      new.decided_at := now();
    end if;
    if new.status <> 'approved' then new.pavilion_id := null; end if;
  end if;
  return new;
end;
$$;
create trigger expo_stalls_guard before insert or update on public.expo_stalls
  for each row execute function public.guard_expo_stall();

create policy expo_stalls_select on public.expo_stalls for select to anon, authenticated
  using ((status = 'approved' and public.stall_visible(stall_id))
         or public.owns_stall(stall_id) or public.is_admin());
create policy expo_stalls_apply on public.expo_stalls for insert to authenticated
  with check (public.owns_stall(stall_id) and status = 'applied' and pavilion_id is null);
create policy expo_stalls_withdraw on public.expo_stalls for delete to authenticated
  using (public.owns_stall(stall_id));
create policy expo_stalls_admin_all on public.expo_stalls for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- stall_presence (Realtime) ----------
create table public.stall_presence (
  stall_id uuid primary key references public.stalls (id) on delete cascade,
  is_live_now boolean not null default false,
  last_seen timestamptz not null default now()
);
alter table public.stall_presence enable row level security;

-- A stall counts as live only while its heartbeat is fresh (auto-off after 5 minutes).
create or replace function public.presence_is_live(is_live boolean, seen timestamptz)
returns boolean language sql stable as $$
  select is_live and seen > now() - interval '5 minutes';
$$;

create or replace function public.guard_presence()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_live_now and not exists (select 1 from public.stalls where id = new.stall_id and status = 'published') then
    raise exception 'Publish your stall before going live' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger stall_presence_guard before insert or update on public.stall_presence
  for each row execute function public.guard_presence();

create or replace function public.expire_presence()
returns void language sql security definer set search_path = public as $$
  update public.stall_presence set is_live_now = false
  where is_live_now and last_seen <= now() - interval '5 minutes';
$$;
revoke all on function public.expire_presence() from public;
grant execute on function public.expire_presence() to anon, authenticated;

create policy presence_read on public.stall_presence for select to anon, authenticated
  using (public.stall_visible(stall_id));
create policy presence_write_own on public.stall_presence for all to authenticated
  using (public.owns_stall(stall_id)) with check (public.owns_stall(stall_id));
create policy presence_admin_all on public.stall_presence for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.stall_presence;
  end if;
end $$;

-- ---------- monetisation slots on stalls (nullable, admin-only) ----------
alter table public.stalls
  add column boost_weight integer check (boost_weight is null or boost_weight >= 0),
  add column boost_until timestamptz;

create or replace function public.guard_stall_boost()
returns trigger language plpgsql as $$
begin
  if (new.boost_weight is distinct from old.boost_weight or new.boost_until is distinct from old.boost_until)
     and not public.is_admin() then
    raise exception 'Only admins can set boosts' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger stalls_guard_boost before update on public.stalls
  for each row execute function public.guard_stall_boost();

-- ---------- search ----------
create index products_name_trgm on public.products using gin (name extensions.gin_trgm_ops);
create index companies_name_trgm on public.companies using gin (legal_name extensions.gin_trgm_ops);
create index companies_city_idx on public.companies (lower(city));

-- TODO(monetisation): add a paid boost, e.g.
--   + case when boost_until > now() then coalesce(boost_weight, 0) * 0.1 else 0 end
-- behind the 'sponsored_placements' feature flag. Paid results must be labelled "Sponsored" in the UI.
create or replace function public.stall_rank_score(
  text_rank real, is_live boolean, is_verified boolean, boost_weight integer, boost_until timestamptz)
returns real language sql stable as $$
  select coalesce(text_rank, 0)
       + case when is_live then 0.5 else 0 end
       + case when is_verified then 0.3 else 0 end;
$$;

-- Runs as the caller, so RLS applies (anonymous visitors only ever see published stalls).
create or replace function public.search_stalls(
  q text default null,
  p_category text default null,
  p_city text default null,
  p_manufacturer boolean default null,
  p_export_ready boolean default null,
  p_min_moq integer default null,
  p_max_moq integer default null,
  p_verified boolean default null,
  p_expo uuid default null,
  p_limit integer default 24,
  p_offset integer default 0)
returns table (
  stall_id uuid, slug text, tagline text, legal_name text, city text, state text,
  categories text[], is_manufacturer boolean, kyb_status public.kyb_status, export_ready boolean,
  min_moq integer, product_count integer, is_live boolean, score real)
language sql stable set search_path = public, extensions as $$
  with q0 as (select nullif(btrim(q), '') as q),
  base as (
    select s.id, s.slug, s.tagline, s.categories, s.export_ready, s.boost_weight, s.boost_until,
      c.legal_name, c.city, c.state, c.is_manufacturer, c.kyb_status,
      (select min(p.moq) from public.products p where p.stall_id = s.id) as min_moq,
      (select count(*)::int from public.products p where p.stall_id = s.id) as product_count,
      coalesce((select public.presence_is_live(sp.is_live_now, sp.last_seen)
                from public.stall_presence sp where sp.stall_id = s.id), false) as is_live,
      to_tsvector('simple', concat_ws(' ', s.tagline, s.about, c.legal_name, c.city, c.state,
        array_to_string(s.categories, ' '),
        (select string_agg(p.name || ' ' || p.description, ' ') from public.products p where p.stall_id = s.id))) as doc
    from public.stalls s
    join public.public_company_profiles c on c.id = s.company_id
    where s.status = 'published'
      and (p_category is null or s.categories @> array[p_category])
      and (p_city is null or c.city ilike '%' || p_city || '%')
      and (p_manufacturer is null or c.is_manufacturer = p_manufacturer)
      and (p_export_ready is null or s.export_ready = p_export_ready)
      and (p_verified is null or p_verified = false or c.kyb_status = 'verified')
      and (p_expo is null or exists (
            select 1 from public.expo_stalls es
            where es.expo_id = p_expo and es.stall_id = s.id and es.status = 'approved'))
      and ((p_min_moq is null and p_max_moq is null) or exists (
            select 1 from public.products p
            where p.stall_id = s.id
              and (p_min_moq is null or p.moq >= p_min_moq)
              and (p_max_moq is null or p.moq <= p_max_moq)))
  )
  select b.id, b.slug, b.tagline, b.legal_name, b.city, b.state, b.categories, b.is_manufacturer,
         b.kyb_status, b.export_ready, b.min_moq, b.product_count, b.is_live,
         public.stall_rank_score(
           case when q0.q is null then 0
                else ts_rank(b.doc, websearch_to_tsquery('simple', q0.q)) + similarity(b.legal_name, q0.q) end,
           b.is_live, b.kyb_status = 'verified', b.boost_weight, b.boost_until) as score
  from base b cross join q0
  where q0.q is null
     or b.doc @@ websearch_to_tsquery('simple', q0.q)
     or b.legal_name % q0.q
     or b.legal_name ilike '%' || q0.q || '%'
     or b.tagline ilike '%' || q0.q || '%'
     or exists (select 1 from public.products p
                where p.stall_id = b.id and (p.name % q0.q or p.name ilike '%' || q0.q || '%'))
  order by score desc, b.slug
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;
grant execute on function public.search_stalls(text, text, text, boolean, boolean, integer, integer, boolean, uuid, integer, integer)
  to anon, authenticated;
