-- pgTAP tests for Phase 4. Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(27);

-- ---------- fixtures (as superuser) ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'x1@p4.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'x2@p4.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'x3@p4.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000ad', 'ad@p4.dev', '{"role":"buyer"}');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000ad';

insert into public.companies (id, owner_id, legal_name, city, is_manufacturer, kyb_status, kyb_tier) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Alpha Packaging', 'Peenya', true, 'verified', 2),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'Beta Traders', 'Surat', false, 'pending', 0),
  ('c1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a3', 'Gamma Draft', 'Pune', true, 'pending', 0);
insert into public.stalls (id, company_id, slug, tagline, categories, export_ready, status) values
  ('d1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'alpha', 'Boxes and cartons', '{packaging}', true, 'published'),
  ('d1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'beta', 'Industrial presses', '{machinery}', false, 'published'),
  ('d1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000003', 'gamma', 'Not published', '{}', false, 'draft');
insert into public.products (stall_id, name, moq) values
  ('d1000000-0000-0000-0000-000000000001', 'Corrugated Box', 100),
  ('d1000000-0000-0000-0000-000000000001', 'Pallet Wrap', 1000),
  ('d1000000-0000-0000-0000-000000000002', 'Hydraulic Press', 5);

insert into public.expos (id, title, slug, starts_at, ends_at) values
  ('e1000000-0000-0000-0000-000000000001', 'Live Expo', 'live-expo', now() - interval '1 day', now() + interval '1 day'),
  ('e1000000-0000-0000-0000-000000000002', 'Old Expo', 'old-expo', now() - interval '5 days', now() - interval '3 days'),
  ('e1000000-0000-0000-0000-000000000003', 'Future Expo', 'future-expo', now() + interval '3 days', now() + interval '5 days');
insert into public.pavilions (id, expo_id, name) values
  ('f1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 'Pav A'),
  ('f1000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000003', 'Pav Other');

-- ---------- expo status ----------
select is((select status::text from public.expos where slug = 'live-expo'), 'live', 'status derived: live');
select is((select string_agg(status::text, ',' order by slug) from public.expos where slug in ('old-expo', 'future-expo')),
  'upcoming,ended', 'status derived: upcoming and ended');
update public.expos set status = 'upcoming' where slug = 'live-expo';
select is((select status::text from public.expos where slug = 'live-expo'), 'live', 'status cannot be set by hand');

-- ---------- applications ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$insert into public.expo_stalls (expo_id, stall_id) values ('e1000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001')$$,
  'P0001', 'This expo has ended', 'cannot apply to an ended expo');
insert into public.expo_stalls (expo_id, stall_id) values ('e1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001');
select is((select status::text from public.expo_stalls where stall_id = 'd1000000-0000-0000-0000-000000000001'), 'applied', 'application starts as applied');
update public.expo_stalls set status = 'approved' where stall_id = 'd1000000-0000-0000-0000-000000000001';
select is((select status::text from public.expo_stalls where stall_id = 'd1000000-0000-0000-0000-000000000001'), 'applied', 'exhibitor cannot self-approve');
select throws_ok($$insert into public.expo_stalls (expo_id, stall_id) values ('e1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002')$$,
  '42501', null, 'cannot apply for someone else''s stall');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok($$insert into public.expo_stalls (expo_id, stall_id) values ('e1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000003')$$,
  'P0001', 'Publish your stall before applying', 'draft stall cannot apply');

set local role anon;
select is((select count(*)::int from public.expo_stalls), 0, 'public cannot see pending applications');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
update public.expo_stalls set status = 'approved', pavilion_id = 'f1000000-0000-0000-0000-000000000001'
  where stall_id = 'd1000000-0000-0000-0000-000000000001';
select throws_ok($$update public.expo_stalls set pavilion_id = 'f1000000-0000-0000-0000-000000000002' where stall_id = 'd1000000-0000-0000-0000-000000000001'$$,
  '23503', null, 'pavilion must belong to the same expo');
select throws_ok($$update public.expo_stalls set status = 'applied' where stall_id = 'd1000000-0000-0000-0000-000000000001'$$,
  'P0001', null, 'decided application cannot return to applied');
set local role anon;
select is((select count(*)::int from public.expo_stalls), 1, 'approved placement is public');

-- ---------- presence ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok($$insert into public.stall_presence (stall_id, is_live_now) values ('d1000000-0000-0000-0000-000000000003', true)$$,
  'P0001', 'Publish your stall before going live', 'unpublished stall cannot go live');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into public.stall_presence (stall_id, is_live_now) values ('d1000000-0000-0000-0000-000000000002', true);
select throws_ok($$insert into public.stall_presence (stall_id, is_live_now) values ('d1000000-0000-0000-0000-000000000001', true)$$,
  '42501', null, 'cannot set presence for another exhibitor');
select ok((select public.presence_is_live(is_live_now, last_seen) from public.stall_presence where stall_id = 'd1000000-0000-0000-0000-000000000002'),
  'fresh heartbeat counts as live');

reset role;
update public.stall_presence set last_seen = now() - interval '6 minutes' where stall_id = 'd1000000-0000-0000-0000-000000000002';
select ok(not (select public.presence_is_live(is_live_now, last_seen) from public.stall_presence where stall_id = 'd1000000-0000-0000-0000-000000000002'),
  'stale heartbeat is not live even though is_live_now is true');
select public.expire_presence();
select ok(not (select is_live_now from public.stall_presence where stall_id = 'd1000000-0000-0000-0000-000000000002'), 'expire_presence flips stale rows off');
update public.stall_presence set is_live_now = true, last_seen = now() where stall_id = 'd1000000-0000-0000-0000-000000000002';

-- ---------- boosts ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$update public.stalls set boost_weight = 10 where id = 'd1000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'exhibitor cannot buy their way up the ranking');

-- ---------- search (anonymous visitor) ----------
set local role anon;
select is((select count(*)::int from public.search_stalls()), 2, 'search lists published stalls only');
select is((select string_agg(slug, ',') from public.search_stalls(q => 'packaging')), 'alpha', 'full-text search by company/category');
select is((select string_agg(slug, ',') from public.search_stalls(q => 'Corrugatd')), 'alpha', 'trigram search tolerates typos');
select is((select string_agg(slug, ',') from public.search_stalls(p_category => 'machinery')), 'beta', 'category filter');
select is((select string_agg(slug, ',') from public.search_stalls(p_manufacturer => false)), 'beta', 'trader filter');
select is((select string_agg(slug, ',') from public.search_stalls(p_city => 'peenya', p_export_ready => true, p_verified => true)), 'alpha', 'city + export + verified filters');
select is((select string_agg(slug, ',' order by slug) from public.search_stalls(p_min_moq => 500, p_max_moq => 2000)), 'alpha', 'MOQ range matches any product in range');
select is((select slug from public.search_stalls() limit 1), 'beta', 'live stall ranks above verified-only stall');
select is((select round(public.stall_rank_score(0, true, true, 5, now() + interval '1 day')::numeric, 2)), 0.80, 'rank score ignores paid boosts for now');

select * from finish();
rollback;
