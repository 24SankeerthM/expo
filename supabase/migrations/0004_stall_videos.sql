-- Phase 3: video showcase, moderation, claimed factory coordinates.

-- Claimed factory coordinates on the company (private; used later to match video GPS).
alter table public.companies
  add column factory_lat numeric(9, 6) check (factory_lat between -90 and 90),
  add column factory_lng numeric(9, 6) check (factory_lng between -180 and 180),
  add constraint companies_factory_coords_pair
    check ((factory_lat is null) = (factory_lng is null));

create type public.video_kind as enum ('pitch', 'factory', 'product_demo');
create type public.video_source as enum ('upload', 'youtube', 'vimeo');
create type public.video_status as enum ('pending', 'approved', 'rejected');

create table public.stall_videos (
  id uuid primary key default gen_random_uuid(),
  stall_id uuid not null references public.stalls (id) on delete cascade,
  product_id uuid references public.products (id) on delete cascade,
  kind public.video_kind not null,
  source public.video_source not null default 'upload',
  storage_key text,
  external_url text,
  poster_key text,
  caption text not null default '' check (char_length(caption) <= 200),
  duration_s integer,
  lat numeric(9, 6) check (lat between -90 and 90),
  lng numeric(9, 6) check (lng between -180 and 180),
  geo_consent boolean not null default false,
  captured_at timestamptz not null default now(),
  status public.video_status not null default 'pending',
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 500),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),

  -- exactly one of file / external link
  constraint video_source_shape check (
    (source = 'upload' and storage_key is not null and external_url is null)
    or (source <> 'upload' and storage_key is null and external_url is not null)
  ),
  -- external links must be official embed URLs (they are rendered in an iframe)
  constraint video_external_embed check (
    external_url is null
    or external_url ~ '^https://(www\.youtube-nocookie\.com/embed/[A-Za-z0-9_-]{11}|player\.vimeo\.com/video/[0-9]+(\?h=[A-Za-z0-9]+)?)$'
  ),
  -- uploaded files must have a verified duration inside the limit for their kind
  constraint video_duration_limits check (
    source <> 'upload' or (
      duration_s is not null and (
        (kind = 'pitch' and duration_s between 1 and 60)
        or (kind = 'factory' and duration_s between 1 and 90)
        or (kind = 'product_demo' and duration_s between 15 and 30)
      )
    )
  ),
  constraint video_product_demo_has_product check ((kind = 'product_demo') = (product_id is not null)),
  constraint video_geo_pair check ((lat is null) = (lng is null)),
  constraint video_geo_needs_consent check (lat is null or geo_consent)
);
alter table public.stall_videos enable row level security;
create index stall_videos_stall_idx on public.stall_videos (stall_id, status);
create index stall_videos_pending_idx on public.stall_videos (created_at) where status = 'pending';

-- One live pitch and one live factory video per stall (rejected ones don't count).
create unique index stall_videos_one_pitch on public.stall_videos (stall_id)
  where kind = 'pitch' and status <> 'rejected';
create unique index stall_videos_one_factory on public.stall_videos (stall_id)
  where kind = 'factory' and status <> 'rejected';

-- On insert: the product must belong to the same stall.
create or replace function public.validate_video_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.product_id is not null and not exists (
    select 1 from public.products where id = new.product_id and stall_id = new.stall_id
  ) then
    raise exception 'Product does not belong to this stall' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger stall_videos_validate_insert before insert on public.stall_videos
  for each row execute function public.validate_video_insert();

-- On update: content is immutable; status may change but never back to 'pending'.
-- Reviewer and time are stamped by the database, not trusted from the client.
create or replace function public.guard_video_update()
returns trigger language plpgsql as $$
begin
  if new.stall_id is distinct from old.stall_id
     or new.product_id is distinct from old.product_id
     or new.kind <> old.kind
     or new.source <> old.source
     or new.storage_key is distinct from old.storage_key
     or new.external_url is distinct from old.external_url
     or new.duration_s is distinct from old.duration_s
     or new.lat is distinct from old.lat
     or new.lng is distinct from old.lng
     or new.captured_at is distinct from old.captured_at then
    raise exception 'Video content cannot be changed' using errcode = 'P0001';
  end if;
  if new.status is distinct from old.status then
    if new.status = 'pending' then
      raise exception 'A reviewed video cannot return to pending' using errcode = 'P0001';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;
create trigger stall_videos_guard_update before update on public.stall_videos
  for each row execute function public.guard_video_update();

-- Public sees approved videos of visible stalls; owner sees all own; admin sees all.
create policy stall_videos_select on public.stall_videos for select to anon, authenticated
  using ((status = 'approved' and public.stall_visible(stall_id))
         or public.owns_stall(stall_id) or public.is_admin());
-- Owners can add (always pending, never pre-reviewed) and delete their own.
create policy stall_videos_insert_own on public.stall_videos for insert to authenticated
  with check (public.owns_stall(stall_id) and status = 'pending'
              and reviewed_by is null and reject_reason is null);
create policy stall_videos_delete_own on public.stall_videos for delete to authenticated
  using (public.owns_stall(stall_id));
-- Only admins update (moderate).
create policy stall_videos_admin_update on public.stall_videos for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy stall_videos_admin_delete on public.stall_videos for delete to authenticated
  using (public.is_admin());

-- Exact GPS must not be public. Revoke table-wide read, grant every column except lat/lng,
-- and expose coordinates only through a function limited to the stall owner and admins.
revoke select on public.stall_videos from anon, authenticated;
grant select (id, stall_id, product_id, kind, source, storage_key, external_url, poster_key,
              caption, duration_s, geo_consent, captured_at, status, reject_reason,
              reviewed_by, reviewed_at, created_at)
  on public.stall_videos to anon, authenticated;

create or replace function public.video_geo(vid uuid)
returns table (lat numeric, lng numeric)
language sql stable security definer set search_path = public as $$
  select v.lat, v.lng from public.stall_videos v
  where v.id = vid and (public.is_admin() or public.owns_stall(v.stall_id));
$$;
revoke all on function public.video_geo(uuid) from public, anon;
grant execute on function public.video_geo(uuid) to authenticated;
