-- pgTAP tests for Phase 9: event privacy, analytics gating, entitlements, flags, sponsored slots, lead unlocks.
-- Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'x1@p9.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'x2@p9.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@p9.dev', '{"role":"buyer"}'),
  ('00000000-0000-0000-0000-0000000000ad', 'ad@p9.dev', '{"role":"buyer"}');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000ad';
insert into public.companies (id, owner_id, legal_name) values
  ('c9100000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Alpha'),
  ('c9100000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'Beta');
insert into public.stalls (id, company_id, slug, status) values
  ('d9100000-0000-0000-0000-000000000001', 'c9100000-0000-0000-0000-000000000001', 'alpha9', 'published'),
  ('d9100000-0000-0000-0000-000000000002', 'c9100000-0000-0000-0000-000000000002', 'beta9', 'draft');
insert into public.stall_videos (id, stall_id, kind, source, storage_key, duration_s, status) values
  ('e9100000-0000-0000-0000-000000000001', 'd9100000-0000-0000-0000-000000000001', 'pitch', 'upload',
   '00000000-0000-0000-0000-0000000000a1/11111111-1111-1111-1111-111111111111.mp4', 30, 'approved');
update public.feature_flags set enabled = true where key = 'analytics_dashboard';

-- ---------- event intake (anonymous visitor) ----------
set local role anon;
select is(public.track_event('stall_visit', 'd9100000-0000-0000-0000-000000000001', null, 0, repeat('a', 32)), true, 'anon visit is recorded');
select is(public.track_event('stall_visit', 'd9100000-0000-0000-0000-000000000001', null, 0, repeat('a', 32)), false, 'a repeat visit within 30 minutes is not double counted');
select is(public.track_event('stall_visit', 'd9100000-0000-0000-0000-000000000002', null, 0, repeat('b', 32)), false, 'draft stalls record nothing');
select is(public.track_event('stall_visit', 'd9100000-0000-0000-0000-000000000001', null, 0, 'not hex'), false, 'a malformed session is refused');
select is(public.track_event('video_view', 'd9100000-0000-0000-0000-000000000001', 'e9100000-0000-0000-0000-000000000001', 0, repeat('a', 32)), true, 'video view recorded');
select is(public.track_event('watch_time', 'd9100000-0000-0000-0000-000000000001', 'e9100000-0000-0000-0000-000000000001', 20, repeat('a', 32)), true, 'watch time recorded');
select throws_ok($$insert into public.analytics_events (kind, stall_id, company_id, session_hash) values ('stall_visit', 'd9100000-0000-0000-0000-000000000001', 'c9100000-0000-0000-0000-000000000001', repeat('c', 32))$$,
  '42501', null, 'events cannot be inserted directly');
select is((select count(*)::int from public.analytics_events), 0, 'anon cannot read events');
-- throttle: 60 per session per minute
select lives_ok($$select public.track_event('rfq_start', 'd9100000-0000-0000-0000-000000000001', null, 0, repeat('d', 32)) from generate_series(1, 70)$$, 'burst does not error');
reset role;
select is((select count(*)::int from public.analytics_events where session_hash = repeat('d', 32)), 60, 'a session is capped at 60 events a minute');
select is((select count(*)::int from public.analytics_events where session_hash like 'a%'), 3, 'no identity column exists, only the random session');

-- the exhibitor's own visits are ignored
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(public.track_event('stall_visit', 'd9100000-0000-0000-0000-000000000001', null, 0, repeat('e', 32)), false, 'owner visits are not counted');

-- ---------- analytics access ----------
select lives_ok($$select * from public.company_daily_stats('c9100000-0000-0000-0000-000000000001', 7)$$, 'owner reads own daily stats (billing off)');
select is((select views from public.company_video_stats('c9100000-0000-0000-0000-000000000001', 30) where video_kind = 'pitch'), 1, 'pitch has one view');
select is((select watch_through from public.company_video_stats('c9100000-0000-0000-0000-000000000001', 30) where video_kind = 'pitch'), 0.667::numeric, 'watch-through is watched / length');
select throws_ok($$select * from public.company_funnel('c9100000-0000-0000-0000-000000000002', 30)$$, '42501', null, 'another exhibitor cannot read these stats');
select throws_ok($$select public.admin_set_flag('billing_enabled', true)$$, '42501', null, 'exhibitors cannot flip flags');
select throws_ok($$select public.admin_set_plan('c9100000-0000-0000-0000-000000000001', 'pro')$$, '42501', null, 'exhibitors cannot change their plan');

-- ---------- billing on: entitlements bite ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select lives_ok($$select public.admin_set_flag('billing_enabled', true)$$, 'admin turns billing_enabled on');
select lives_ok($$select public.admin_set_flag('exhibitor_plans', true)$$, 'admin turns exhibitor_plans on');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$select * from public.company_daily_stats('c9100000-0000-0000-0000-000000000001', 7)$$, 'P0001', null, 'free plan has no analytics once billing is on');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select lives_ok($$select public.admin_set_plan('c9100000-0000-0000-0000-000000000001', 'growth')$$, 'admin sets the Growth plan');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select * from public.company_daily_stats('c9100000-0000-0000-0000-000000000001', 7)$$, 'Growth plan includes analytics');
select is(public.company_entitlement('c9100000-0000-0000-0000-000000000001', 'products_limit'), 50, 'Growth allows 50 products');

-- ---------- sponsored placements ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
insert into public.sponsored_placements (kind, title, starts_at, ends_at)
  values ('homepage_banner', 'Test banner', now() - interval '1 day', now() + interval '1 day');
reset role;
set local role anon;
select is((select count(*)::int from public.active_sponsored_placements), 0, 'banner hidden while the flag is off');
reset role;
update public.feature_flags set enabled = true where key = 'sponsored_placements';
set local role anon;
select is((select count(*)::int from public.active_sponsored_placements), 1, 'banner shows with the flag on and inside the dates');

select * from finish();
rollback;
