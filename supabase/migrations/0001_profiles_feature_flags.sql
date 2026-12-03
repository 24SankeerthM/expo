-- Phase 1: profiles + feature flags. RLS enabled on every table.

create type public.user_role as enum ('buyer', 'exhibitor', 'admin');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'buyer',
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Own profile or admin may read.
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- Own profile may be updated, but the role may not change (only admins change roles).
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

create policy profiles_admin_update on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- No insert/delete policies: rows are created only by the trigger below.

-- Create a profile on signup. Admin can never be self-assigned: anything but
-- 'exhibitor' becomes 'buyer'.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role, full_name)
  values (
    new.id,
    case when new.raw_user_meta_data ->> 'role' = 'exhibitor'
         then 'exhibitor'::public.user_role else 'buyer'::public.user_role end,
    coalesce(left(new.raw_user_meta_data ->> 'full_name', 100), '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Feature flags: all billing flags OFF. Readable by everyone, writable by admins.
create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  description text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.feature_flags enable row level security;

create policy flags_read on public.feature_flags
  for select to anon, authenticated using (true);
create policy flags_admin_write on public.feature_flags
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

insert into public.feature_flags (key, description) values
  ('billing_enabled', 'Master switch for all paid features'),
  ('exhibitor_plans', 'Exhibitor subscription plans (Rs 2,999-7,999/mo)'),
  ('paid_lead_unlocks', 'Charge exhibitors to unlock buyer leads'),
  ('sponsored_placements', 'Sponsored banners, featured pavilions, pinned videos');
