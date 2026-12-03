-- pgTAP tests for Phase 2. Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(15);

select ok((select relrowsecurity from pg_class where oid = 'public.stalls'::regclass), 'stalls RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.products'::regclass), 'products RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.product_images'::regclass), 'product_images RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.categories'::regclass), 'categories RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.plans'::regclass), 'plans RLS');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'e1@t.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'e2@t.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000d1', 'b1@t.dev', '{"role":"buyer"}');
insert into public.companies (id, owner_id, legal_name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Co One'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c2', 'Co Two');
insert into public.stalls (id, company_id, slug, status) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'co-one', 'published'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'co-two', 'draft');
insert into public.products (id, stall_id, name) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Pub Product'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'Draft Product');

-- anonymous visitor
set local role anon;
select is((select count(*)::int from public.stalls), 1, 'anon sees only published stalls');
select is((select count(*)::int from public.products), 1, 'anon sees products of published stalls only');
select is((select count(*)::int from public.public_company_profiles), 1, 'public view lists only published-stall companies');
select is((select count(*)::int from public.companies), 0, 'anon cannot read companies table (gstin/iec private)');

-- exhibitor 2 (owns the draft stall)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}';
select is((select count(*)::int from public.stalls), 2, 'owner sees own draft plus published');

update public.stalls set tagline = 'hacked' where id = '20000000-0000-0000-0000-000000000001';
select is((select tagline from public.stalls where id = '20000000-0000-0000-0000-000000000001'), '', 'cannot edit another exhibitor stall');

select throws_ok(
  $$insert into public.products (stall_id, name) values ('20000000-0000-0000-0000-000000000001', 'Injected')$$,
  null, null, 'cannot add product to another exhibitor stall');

select throws_ok(
  $$update public.companies set plan_key = 'pro' where owner_id = '00000000-0000-0000-0000-0000000000c2'$$,
  '42501', null, 'owner cannot change own plan');

-- buyer
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
select throws_ok(
  $$insert into public.stalls (company_id, slug) values ('10000000-0000-0000-0000-000000000001', 'buyer-made')$$,
  null, null, 'buyer cannot create a stall');

-- plan limit: free is unlimited; a limited plan blocks extra products
reset role;
update public.plans set max_products = 1 where key = 'free';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
select throws_ok(
  $$insert into public.products (stall_id, name) values ('20000000-0000-0000-0000-000000000001', 'Second')$$,
  'P0001', 'Product limit reached for your plan', 'plan product limit is enforced');

select * from finish();
rollback;
