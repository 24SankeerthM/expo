-- Phase 7: KYB tiers, documents, GPS matching, append-only audit log.
-- Tier 0: email verified (account exists)     Tier 1: GSTIN checksum valid + registered name matches
-- Tier 2: IEC + documents approved by admin   Tier 3: admin site review (after a GPS check on the factory video)
-- Tier is DERIVED from facts by kyb_tier_for(); nobody (not even an admin) edits it directly.

create type public.kyb_doc_kind as enum
  ('gst_certificate', 'iec_certificate', 'incorporation', 'factory_license', 'address_proof', 'other');
create type public.kyb_doc_status as enum ('pending', 'approved', 'rejected');
create type public.business_type as enum ('unverified', 'manufacturer', 'trader');

alter table public.companies
  add column gst_registered_name text not null default '' check (char_length(gst_registered_name) <= 200),
  add column kyb_tier smallint not null default 0 check (kyb_tier between 0 and 3),
  add column tier_cap smallint not null default 3 check (tier_cap between 0 and 3),
  add column gstin_check_passed boolean not null default false,
  add column site_review_approved boolean not null default false,
  add column business_type public.business_type not null default 'unverified';

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create policy settings_read on public.app_settings for select to anon, authenticated using (true);
create policy settings_admin_write on public.app_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
insert into public.app_settings (key, value, description) values
  ('kyb_gps_radius_m', '500', 'Max distance (metres) between factory video GPS and the geocoded registered address before a mismatch is flagged');

-- ---------- pure helpers ----------
-- GSTIN: 15 chars, mod-36 check digit over the first 14.
create or replace function public.gstin_valid(g text)
returns boolean language plpgsql immutable as $$
declare
  chars constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  sum integer := 0; i integer; v integer; prod integer;
begin
  if g is null or g !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then return false; end if;
  if substr(g, 1, 2)::int < 1 or substr(g, 1, 2)::int > 99 then return false; end if;
  for i in 1..14 loop
    v := position(substr(g, i, 1) in chars) - 1;
    prod := v * (case when i % 2 = 1 then 1 else 2 end);
    sum := sum + prod / 36 + prod % 36;
  end loop;
  return substr(chars, ((36 - sum % 36) % 36) + 1, 1) = substr(g, 15, 1);
end;
$$;

create or replace function public.kyb_norm(t text)
returns text language sql immutable as $$
  select regexp_replace(
    regexp_replace(regexp_replace(lower(coalesce(t, '')), '[^a-z0-9 ]', ' ', 'g'),
                   '\m(private|pvt|limited|ltd|llp|company|co|the|and)\M', ' ', 'g'),
    '\s+', '', 'g');
$$;

-- ---------- tables ----------
create table public.kyb_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind public.kyb_doc_kind not null,
  storage_key text not null check (storage_key ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|jpeg|webp)$'),
  status public.kyb_doc_status not null default 'pending',
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 500),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.kyb_documents enable row level security;
create index kyb_documents_company_idx on public.kyb_documents (company_id, kind, status);
create index kyb_documents_pending_idx on public.kyb_documents (created_at) where status = 'pending';

create table public.kyb_checks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('gstin')),
  provider text not null,
  passed boolean not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.kyb_checks enable row level security;
create index kyb_checks_company_idx on public.kyb_checks (company_id, created_at desc);

create table public.gps_checks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  video_id uuid references public.stall_videos (id) on delete set null,
  address_used text not null default '',
  geocoder text not null,
  distance_m integer check (distance_m is null or distance_m >= 0),
  radius_m integer not null check (radius_m > 0),
  result text not null check (result in ('match', 'mismatch', 'no_geocode', 'no_video_gps')),
  flagged boolean not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
alter table public.gps_checks enable row level security;
create index gps_checks_company_idx on public.gps_checks (company_id, created_at desc);

create table public.kyb_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  company_id uuid not null,
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.kyb_audit_log enable row level security;
create index kyb_audit_company_idx on public.kyb_audit_log (company_id, created_at desc);

create or replace function public.kyb_audit_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'The audit log is append-only' using errcode = 'P0001';
end;
$$;
create trigger kyb_audit_no_update before update or delete on public.kyb_audit_log
  for each row execute function public.kyb_audit_immutable();
create trigger kyb_audit_no_truncate before truncate on public.kyb_audit_log
  for each statement execute function public.kyb_audit_immutable();

create policy kyb_docs_select on public.kyb_documents for select to authenticated
  using (public.owns_company(company_id) or public.is_admin());
create policy kyb_docs_insert on public.kyb_documents for insert to authenticated
  with check (public.owns_company(company_id) and status = 'pending' and reviewed_by is null
              and storage_key like auth.uid()::text || '/%');
create policy kyb_docs_delete_pending on public.kyb_documents for delete to authenticated
  using (public.owns_company(company_id) and status = 'pending');
create policy kyb_checks_select on public.kyb_checks for select to authenticated
  using (public.owns_company(company_id) or public.is_admin());
create policy gps_checks_admin on public.gps_checks for select to authenticated using (public.is_admin());
create policy kyb_audit_admin on public.kyb_audit_log for select to authenticated using (public.is_admin());

create or replace function public.guard_kyb_doc_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.kyb_documents where company_id = new.company_id and status <> 'rejected') >= 20 then
    raise exception 'Too many documents on file' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger kyb_docs_limit before insert on public.kyb_documents
  for each row execute function public.guard_kyb_doc_insert();

-- ---------- derived tier ----------
create or replace function public.kyb_tier_for(c public.companies)
returns smallint language plpgsql stable security definer set search_path = public as $$
declare t smallint := 0;
begin
  if not c.gstin_check_passed
     or not exists (select 1 from auth.users u where u.id = c.owner_id and u.email_confirmed_at is not null) then
    return 0;
  end if;
  t := 1;
  if c.iec ~ '^[A-Z0-9]{10}$'
     and exists (select 1 from public.kyb_documents d where d.company_id = c.id and d.kind = 'iec_certificate' and d.status = 'approved')
     and exists (select 1 from public.kyb_documents d where d.company_id = c.id
                 and d.kind in ('gst_certificate', 'incorporation') and d.status = 'approved') then
    t := 2;
    if c.site_review_approved then t := 3; end if;
  end if;
  return least(t, c.tier_cap);
end;
$$;
revoke all on function public.kyb_tier_for(public.companies) from public, anon, authenticated;

create or replace function public.kyb_status_for(c public.companies)
returns public.kyb_status language sql stable security definer set search_path = public as $$
  select case
    when c.kyb_tier >= 2 then 'verified'::public.kyb_status
    when c.kyb_tier >= 1 or c.gstin_check_passed
         or exists (select 1 from public.kyb_documents d where d.company_id = c.id and d.status = 'pending') then 'submitted'::public.kyb_status
    when exists (select 1 from public.kyb_documents d where d.company_id = c.id and d.status = 'rejected') then 'rejected'::public.kyb_status
    else 'pending'::public.kyb_status end;
$$;
revoke all on function public.kyb_status_for(public.companies) from public, anon, authenticated;

-- Nobody edits the derived columns directly (service-role and migrations have no JWT and are exempt).
create or replace function public.a_guard_kyb_columns()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and coalesce(current_setting('kyb.internal', true), '') <> '1'
     and (new.kyb_tier, new.tier_cap, new.gstin_check_passed, new.site_review_approved, new.business_type, new.kyb_status)
         is distinct from
         (old.kyb_tier, old.tier_cap, old.gstin_check_passed, old.site_review_approved, old.business_type, old.kyb_status) then
    raise exception 'KYB fields can only change through the verification functions' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger a_companies_kyb_guard before update on public.companies
  for each row execute function public.a_guard_kyb_columns();

-- Changing the facts a check relied on invalidates the check and recomputes the tier.
create or replace function public.b_reset_kyb_on_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.gstin is distinct from old.gstin or new.legal_name is distinct from old.legal_name
     or new.gst_registered_name is distinct from old.gst_registered_name then
    new.gstin_check_passed := false;
  end if;
  if new.iec is distinct from old.iec then
    perform set_config('kyb.internal', '1', true);
    update public.kyb_documents set status = 'pending', reviewed_by = null, reviewed_at = null
      where company_id = new.id and kind = 'iec_certificate' and status = 'approved';
    perform set_config('kyb.internal', '', true);
  end if;
  new.kyb_tier := public.kyb_tier_for(new);
  new.kyb_status := public.kyb_status_for(new);
  return new;
end;
$$;
create trigger b_companies_kyb_reset before update on public.companies
  for each row execute function public.b_reset_kyb_on_change();

create or replace function public.c_audit_tier_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kyb_tier is distinct from old.kyb_tier then
    insert into public.kyb_audit_log (actor_id, company_id, action, detail)
    values (auth.uid(), new.id, 'tier_changed', jsonb_build_object('from', old.kyb_tier, 'to', new.kyb_tier));
  end if;
  return null;
end;
$$;
create trigger c_companies_kyb_audit after update on public.companies
  for each row execute function public.c_audit_tier_change();

-- Recompute after facts change (document decisions etc.). Internal only.
create or replace function public.kyb_refresh(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('kyb.internal', '1', true);
  update public.companies set updated_at = now() where id = p_company;
  perform set_config('kyb.internal', '', true);
end;
$$;
revoke all on function public.kyb_refresh(uuid) from public, anon, authenticated;

create or replace function public.kyb_log(p_company uuid, p_action text, p_detail jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.kyb_audit_log (actor_id, company_id, action, detail) values (auth.uid(), p_company, p_action, p_detail);
$$;
revoke all on function public.kyb_log(uuid, text, jsonb) from public, anon, authenticated;

-- ---------- owner: GSTIN check (deterministic, computed here, never trusted from the client) ----------
create or replace function public.kyb_run_gstin_check(p_company uuid)
returns table (passed boolean, checksum_ok boolean, name_match boolean)
language plpgsql security definer set search_path = public as $$
declare c public.companies; ck boolean; nm boolean;
begin
  select * into c from public.companies where id = p_company;
  if c.id is null or not public.owns_company(p_company) then
    raise exception 'Company not found' using errcode = 'P0002';
  end if;
  if c.gstin is null or c.gst_registered_name = '' then
    raise exception 'Enter your GSTIN and the name registered on it first' using errcode = 'P0001';
  end if;
  if (select count(*) from public.kyb_checks where company_id = c.id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Too many checks today' using errcode = 'P0001';
  end if;
  ck := public.gstin_valid(c.gstin);
  nm := public.kyb_norm(c.legal_name) <> '' and public.kyb_norm(c.legal_name) = public.kyb_norm(c.gst_registered_name);
  insert into public.kyb_checks (company_id, kind, provider, passed, detail)
  values (c.id, 'gstin', 'manual_self_declared', ck and nm, jsonb_build_object('checksum_ok', ck, 'name_match', nm));
  perform set_config('kyb.internal', '1', true);
  update public.companies set gstin_check_passed = (ck and nm) where id = c.id;
  perform set_config('kyb.internal', '', true);
  perform public.kyb_log(c.id, 'gstin_check', jsonb_build_object('passed', ck and nm, 'checksum_ok', ck, 'name_match', nm));
  passed := ck and nm; checksum_ok := ck; name_match := nm;
  return next;
end;
$$;

-- ---------- admin functions ----------
create or replace function public.kyb_review_document(p_doc uuid, p_approve boolean, p_reason text default '')
returns void language plpgsql security definer set search_path = public as $$
declare d public.kyb_documents;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into d from public.kyb_documents where id = p_doc for update;
  if d.id is null then raise exception 'Document not found' using errcode = 'P0002'; end if;
  if d.status <> 'pending' then raise exception 'Document already reviewed' using errcode = 'P0001'; end if;
  if not p_approve and char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Give a reason (at least 5 characters) when rejecting' using errcode = 'P0001';
  end if;
  update public.kyb_documents set status = case when p_approve then 'approved'::public.kyb_doc_status else 'rejected'::public.kyb_doc_status end,
    reject_reason = case when p_approve then null else left(btrim(p_reason), 500) end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = d.id;
  perform public.kyb_log(d.company_id, case when p_approve then 'doc_approved' else 'doc_rejected' end,
    jsonb_build_object('doc', d.id, 'kind', d.kind, 'reason', left(coalesce(p_reason, ''), 500)));
  perform public.kyb_refresh(d.company_id);
end;
$$;

create or replace function public.kyb_set_business_type(p_company uuid, p_type public.business_type, p_reason text default '')
returns void language plpgsql security definer set search_path = public as $$
declare c public.companies;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into c from public.companies where id = p_company for update;
  if c.id is null then raise exception 'Company not found' using errcode = 'P0002'; end if;
  if p_type = 'manufacturer' and not exists (
       select 1 from public.kyb_documents d where d.company_id = c.id and d.kind = 'factory_license' and d.status = 'approved') then
    raise exception 'A manufacturer needs an approved factory licence document' using errcode = 'P0001';
  end if;
  if p_type = 'trader' and c.kyb_tier < 1 then
    raise exception 'Complete GSTIN verification first' using errcode = 'P0001';
  end if;
  perform set_config('kyb.internal', '1', true);
  update public.companies set business_type = p_type where id = c.id;
  perform set_config('kyb.internal', '', true);
  perform public.kyb_log(c.id, 'business_type', jsonb_build_object('type', p_type, 'reason', left(coalesce(p_reason, ''), 500)));
end;
$$;

create or replace function public.kyb_record_gps_check(
  p_company uuid, p_video uuid, p_address text, p_geocoder text, p_distance_m integer, p_result text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_radius integer; v_id uuid;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select coalesce((value #>> '{}')::integer, 500) into v_radius from public.app_settings where key = 'kyb_gps_radius_m';
  v_radius := coalesce(v_radius, 500);
  if p_result not in ('match', 'mismatch', 'no_geocode', 'no_video_gps') then
    raise exception 'Unknown result' using errcode = 'P0001';
  end if;
  -- the database, not the caller, decides match vs mismatch from the distance
  if p_distance_m is not null then
    p_result := case when p_distance_m <= v_radius then 'match' else 'mismatch' end;
  end if;
  insert into public.gps_checks (company_id, video_id, address_used, geocoder, distance_m, radius_m, result, flagged, created_by)
  values (p_company, p_video, left(coalesce(p_address, ''), 500), p_geocoder, p_distance_m, v_radius, p_result, p_result <> 'match', auth.uid())
  returning id into v_id;
  perform public.kyb_log(p_company, 'gps_check', jsonb_build_object('result', p_result, 'distance_m', p_distance_m, 'radius_m', v_radius));
  return v_id;  -- never changes the tier by itself: a mismatch only flags the company for admin review
end;
$$;

create or replace function public.kyb_site_review(p_company uuid, p_approve boolean, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare c public.companies; g public.gps_checks;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into c from public.companies where id = p_company for update;
  if c.id is null then raise exception 'Company not found' using errcode = 'P0002'; end if;
  if p_approve then
    if c.kyb_tier < 2 then raise exception 'Tier 2 must be reached before a site review' using errcode = 'P0001'; end if;
    select * into g from public.gps_checks where company_id = c.id order by created_at desc limit 1;
    if g.id is null then raise exception 'Run a GPS check first' using errcode = 'P0001'; end if;
    if g.result <> 'match' and char_length(btrim(coalesce(p_note, ''))) < 10 then
      raise exception 'The last GPS check was not a match: explain your decision (at least 10 characters)' using errcode = 'P0001';
    end if;
  end if;
  perform set_config('kyb.internal', '1', true);
  update public.companies set site_review_approved = p_approve where id = c.id;
  perform set_config('kyb.internal', '', true);
  perform public.kyb_log(c.id, case when p_approve then 'site_review_approved' else 'site_review_revoked' end,
    jsonb_build_object('note', left(coalesce(p_note, ''), 500)));
end;
$$;

-- Cap a company's tier (suspension / downgrade). p_cap = 3 lifts the cap.
create or replace function public.kyb_set_cap(p_company uuid, p_cap smallint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if p_cap < 0 or p_cap > 3 then raise exception 'Cap must be 0 to 3' using errcode = 'P0001'; end if;
  if p_cap < 3 and char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Give a reason for lowering a tier' using errcode = 'P0001';
  end if;
  perform set_config('kyb.internal', '1', true);
  update public.companies set tier_cap = p_cap where id = p_company;
  perform set_config('kyb.internal', '', true);
  perform public.kyb_log(p_company, 'tier_cap', jsonb_build_object('cap', p_cap, 'reason', left(coalesce(p_reason, ''), 500)));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'kyb_run_gstin_check(uuid)', 'kyb_review_document(uuid, boolean, text)',
    'kyb_set_business_type(uuid, public.business_type, text)',
    'kyb_record_gps_check(uuid, uuid, text, text, integer, text)',
    'kyb_site_review(uuid, boolean, text)', 'kyb_set_cap(uuid, smallint, text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
grant execute on function public.gstin_valid(text) to anon, authenticated;
grant execute on function public.kyb_norm(text) to anon, authenticated;

-- ---------- public view + search: badges ----------
create or replace view public.public_company_profiles as
  select c.id, c.legal_name, c.city, c.state, c.country, c.is_manufacturer, c.kyb_status,
         c.kyb_tier, c.business_type,
         (c.kyb_tier >= 2 and c.iec is not null) as iec_verified
  from public.companies c
  where exists (select 1 from public.stalls s where s.company_id = c.id and s.status = 'published');

drop function public.search_stalls(text, text, text, boolean, boolean, integer, integer, boolean, uuid, integer, integer);
create function public.search_stalls(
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
  min_moq integer, product_count integer, is_live boolean, score real,
  kyb_tier smallint, business_type text, export_verified boolean)
language sql stable set search_path = public, extensions as $$
  with q0 as (select nullif(btrim(q), '') as q),
  base as (
    select s.id, s.slug, s.tagline, s.categories, s.export_ready, s.boost_weight, s.boost_until,
      c.legal_name, c.city, c.state, c.is_manufacturer, c.kyb_status, c.kyb_tier, c.business_type::text as business_type,
      (s.export_ready and c.iec_verified) as export_verified,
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
      and (p_verified is null or p_verified = false or c.kyb_tier >= 2)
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
           b.is_live, b.kyb_tier >= 2, b.boost_weight, b.boost_until) as score,
         b.kyb_tier, b.business_type, b.export_verified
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

-- Existing rows: derive their tier/status once.
update public.companies set updated_at = now();

-- RLS WITH CHECK sees the row after BEFORE triggers, and the reset trigger may legitimately change
-- kyb_status/kyb_tier. Owners are kept away from those columns by a_guard_kyb_columns instead.
drop policy companies_update_own on public.companies;
create policy companies_update_own on public.companies
  for update to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and plan_key = (select c.plan_key from public.companies c where c.id = companies.id)
  );
