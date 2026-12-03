-- Phase 1b: display_name, companies (KYB), RLS.

alter table public.profiles rename column full_name to display_name;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role, display_name)
  values (
    new.id,
    case when new.raw_user_meta_data ->> 'role' = 'exhibitor'
         then 'exhibitor'::public.user_role else 'buyer'::public.user_role end,
    coalesce(left(new.raw_user_meta_data ->> 'display_name', 100), '')
  );
  return new;
end;
$$;

create type public.kyb_status as enum ('pending', 'submitted', 'verified', 'rejected');

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  legal_name text not null check (char_length(legal_name) between 2 and 200),
  city text not null default '',
  state text not null default '',
  country text not null default 'India',
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  iec text check (iec is null or iec ~ '^[A-Z0-9]{10}$'),
  is_manufacturer boolean not null default false,
  kyb_status public.kyb_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.companies enable row level security;

create trigger companies_touch before update on public.companies
  for each row execute function public.touch_updated_at();

create or replace function public.is_exhibitor()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'exhibitor');
$$;

-- Owner or admin reads. (Public/buyer-facing reads arrive with stalls in Phase 2.)
create policy companies_select on public.companies
  for select to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- Only exhibitors create a company, for themselves, always starting as 'pending'.
create policy companies_insert_own on public.companies
  for insert to authenticated
  with check (owner_id = auth.uid() and public.is_exhibitor() and kyb_status = 'pending');

-- Owner may edit details but not the KYB status or owner.
create policy companies_update_own on public.companies
  for update to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and kyb_status = (select c.kyb_status from public.companies c where c.id = companies.id)
  );

create policy companies_admin_all on public.companies
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy companies_delete_own on public.companies
  for delete to authenticated using (owner_id = auth.uid());
