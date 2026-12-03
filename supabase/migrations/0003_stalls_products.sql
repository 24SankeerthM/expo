-- Phase 2: categories, plans, stalls, products, product_images. RLS on every table.

-- Helpers (security definer so policies never recurse into each other).
create or replace function public.owns_company(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.companies where id = cid and owner_id = auth.uid());
$$;

-- ---------- categories ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.categories enable row level security;
create policy categories_read on public.categories for select to anon, authenticated using (true);
create policy categories_admin_write on public.categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
insert into public.categories (slug, name) values
  ('packaging', 'Packaging'), ('machinery', 'Machinery'), ('ev-components', 'EV Components'),
  ('industrial-components', 'Industrial Components'), ('textiles', 'Textiles'),
  ('electronics', 'Electronics'), ('chemicals', 'Chemicals'), ('food-processing', 'Food Processing');

-- ---------- plans ----------
-- Billing stays OFF: only 'free' is active. max_products NULL = unlimited.
create table public.plans (
  key text primary key,
  name text not null,
  price_inr_monthly integer not null default 0 check (price_inr_monthly >= 0),
  max_products integer check (max_products is null or max_products > 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.plans enable row level security;
create policy plans_read on public.plans for select to anon, authenticated using (true);
create policy plans_admin_write on public.plans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
insert into public.plans (key, name, price_inr_monthly, max_products, is_active) values
  ('free', 'Free', 0, null, true),
  ('starter', 'Starter', 2999, 25, false),
  ('pro', 'Pro', 7999, null, false);

alter table public.companies
  add column plan_key text not null default 'free' references public.plans (key);

-- Owners may not change kyb_status or plan_key; inserts must start pending/free.
drop policy companies_insert_own on public.companies;
drop policy companies_update_own on public.companies;
create policy companies_insert_own on public.companies
  for insert to authenticated
  with check (owner_id = auth.uid() and public.is_exhibitor()
              and kyb_status = 'pending' and plan_key = 'free');
create policy companies_update_own on public.companies
  for update to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and kyb_status = (select c.kyb_status from public.companies c where c.id = companies.id)
    and plan_key = (select c.plan_key from public.companies c where c.id = companies.id)
  );

-- ---------- stalls ----------
create type public.stall_status as enum ('draft', 'published');

create table public.stalls (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  tagline text not null default '' check (char_length(tagline) <= 160),
  about text not null default '' check (char_length(about) <= 5000),
  categories text[] not null default '{}' check (cardinality(categories) <= 5),
  capacity integer check (capacity is null or capacity >= 0),
  export_ready boolean not null default false,
  domestic_ready boolean not null default true,
  status public.stall_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.stalls enable row level security;
create index stalls_categories_idx on public.stalls using gin (categories);
create trigger stalls_touch before update on public.stalls
  for each row execute function public.touch_updated_at();

create or replace function public.owns_stall(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.stalls s join public.companies c on c.id = s.company_id
    where s.id = sid and c.owner_id = auth.uid());
$$;
create or replace function public.stall_visible(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.stalls where id = sid and status = 'published')
      or public.owns_stall(sid) or public.is_admin();
$$;

create policy stalls_select on public.stalls for select to anon, authenticated
  using (status = 'published' or public.owns_company(company_id) or public.is_admin());
create policy stalls_insert_own on public.stalls for insert to authenticated
  with check (public.owns_company(company_id));
create policy stalls_update_own on public.stalls for update to authenticated
  using (public.owns_company(company_id)) with check (public.owns_company(company_id));
create policy stalls_delete_own on public.stalls for delete to authenticated
  using (public.owns_company(company_id));
create policy stalls_admin_all on public.stalls for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Safe public view of company info for published stalls (hides GSTIN/IEC/plan/owner).
-- Runs with the view owner's rights on purpose; it exposes only the listed columns.
create view public.public_company_profiles as
  select c.id, c.legal_name, c.city, c.state, c.country, c.is_manufacturer, c.kyb_status
  from public.companies c
  where exists (select 1 from public.stalls s where s.company_id = c.id and s.status = 'published');
grant select on public.public_company_profiles to anon, authenticated;

-- ---------- products ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  stall_id uuid not null references public.stalls (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 200),
  description text not null default '' check (char_length(description) <= 5000),
  specs jsonb not null default '{}' check (jsonb_typeof(specs) = 'object'),
  moq integer not null default 1 check (moq > 0),
  price_tiers jsonb not null default '[]' check (jsonb_typeof(price_tiers) = 'array'),
  catalogue_pdf_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.products enable row level security;
create index products_stall_idx on public.products (stall_id);
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

create policy products_select on public.products for select to anon, authenticated
  using (public.stall_visible(stall_id));
create policy products_insert_own on public.products for insert to authenticated
  with check (public.owns_stall(stall_id));
create policy products_update_own on public.products for update to authenticated
  using (public.owns_stall(stall_id)) with check (public.owns_stall(stall_id));
create policy products_delete_own on public.products for delete to authenticated
  using (public.owns_stall(stall_id));
create policy products_admin_all on public.products for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Plan limit: NULL max_products (free plan today) means unlimited.
create or replace function public.enforce_product_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare lim integer; cnt integer;
begin
  select p.max_products into lim
  from public.stalls s
  join public.companies c on c.id = s.company_id
  join public.plans p on p.key = c.plan_key
  where s.id = new.stall_id;
  if lim is not null then
    select count(*) into cnt from public.products where stall_id = new.stall_id;
    if cnt >= lim then
      raise exception 'Product limit reached for your plan' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger products_limit before insert on public.products
  for each row execute function public.enforce_product_limit();

-- ---------- product_images ----------
create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  storage_key text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.product_images enable row level security;
create index product_images_product_idx on public.product_images (product_id);

create or replace function public.product_stall(pid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select stall_id from public.products where id = pid;
$$;

create policy product_images_select on public.product_images for select to anon, authenticated
  using (public.stall_visible(public.product_stall(product_id)));
create policy product_images_write_own on public.product_images for all to authenticated
  using (public.owns_stall(public.product_stall(product_id)))
  with check (public.owns_stall(public.product_stall(product_id)));
create policy product_images_admin_all on public.product_images for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
