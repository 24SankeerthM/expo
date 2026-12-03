-- pgTAP tests for Phase 3. Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(19);

select ok((select relrowsecurity from pg_class where oid = 'public.stall_videos'::regclass), 'stall_videos RLS');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'e1@v.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'e2@v.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000f1', 'a@v.dev', '{"role":"buyer"}');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000f1';
insert into public.companies (id, owner_id, legal_name) values
  ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e1', 'V One'),
  ('11000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000e2', 'V Two');
insert into public.stalls (id, company_id, slug, status) values
  ('21000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000001', 'v-one', 'published'),
  ('21000000-0000-0000-0000-000000000002', '11000000-0000-0000-0000-000000000002', 'v-two', 'published');
insert into public.products (id, stall_id, name) values
  ('31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001', 'P1');

-- Owner e1 uploads
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}';

insert into public.stall_videos (id, stall_id, kind, storage_key, duration_s, lat, lng, geo_consent)
  values ('41000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001', 'pitch', 'k/a.mp4', 45, 12.97, 77.59, true);
select is((select status::text from public.stall_videos where id = '41000000-0000-0000-0000-000000000001'),
  'pending', 'new videos start pending');

select throws_ok($$insert into public.stall_videos (stall_id, kind, storage_key, duration_s) values ('21000000-0000-0000-0000-000000000001', 'pitch', 'k/b.mp4', 61)$$,
  '23514', null, 'pitch over 60s rejected by constraint');
select throws_ok($$insert into public.stall_videos (stall_id, kind, storage_key, duration_s) values ('21000000-0000-0000-0000-000000000001', 'factory', 'k/c.mp4', 91)$$,
  '23514', null, 'factory over 90s rejected');
select throws_ok($$insert into public.stall_videos (stall_id, product_id, kind, storage_key, duration_s) values ('21000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', 'product_demo', 'k/d.mp4', 10)$$,
  '23514', null, 'demo under 15s rejected');
select throws_ok($$insert into public.stall_videos (stall_id, kind, storage_key, duration_s) values ('21000000-0000-0000-0000-000000000001', 'pitch', 'k/e.mp4', 30)$$,
  '23505', null, 'second live pitch rejected');
select throws_ok($$insert into public.stall_videos (stall_id, kind, storage_key, duration_s, status) values ('21000000-0000-0000-0000-000000000001', 'factory', 'k/f.mp4', 30, 'approved')$$,
  '42501', null, 'owner cannot insert as approved');
select throws_ok($$insert into public.stall_videos (stall_id, kind, source, external_url) values ('21000000-0000-0000-0000-000000000001', 'factory', 'youtube', 'https://evil.com/x')$$,
  '23514', null, 'external url must be an official embed');
select throws_ok($$insert into public.stall_videos (stall_id, kind, storage_key, duration_s, lat, lng) values ('21000000-0000-0000-0000-000000000001', 'factory', 'k/g.mp4', 30, 12.9, 77.5)$$,
  '23514', null, 'GPS requires consent');
select throws_ok($$insert into public.stall_videos (stall_id, kind, storage_key, duration_s) values ('21000000-0000-0000-0000-000000000002', 'factory', 'k/h.mp4', 30)$$,
  '42501', null, 'cannot add video to another exhibitor stall');

select throws_ok($$update public.stall_videos set status = 'approved' where id = '41000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'owner cannot approve');

-- Anonymous visitors: nothing until approved, and never exact GPS
set local role anon;
select is((select count(*)::int from public.stall_videos), 0, 'pending video invisible to the public');

-- Admin moderates
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}';
update public.stall_videos set status = 'approved' where id = '41000000-0000-0000-0000-000000000001';
select is((select reviewed_by::text from public.stall_videos where id = '41000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000f1', 'reviewer is stamped by the database');
select throws_ok($$update public.stall_videos set status = 'pending' where id = '41000000-0000-0000-0000-000000000001'$$,
  'P0001', null, 'cannot return to pending');
select throws_ok($$update public.stall_videos set duration_s = 5 where id = '41000000-0000-0000-0000-000000000001'$$,
  'P0001', null, 'video content is immutable');
select is((select count(*)::int from public.video_geo('41000000-0000-0000-0000-000000000001')), 1, 'admin can read GPS via function');

set local role anon;
select is((select count(*)::int from public.stall_videos), 1, 'approved video is public');
select throws_ok($$select lat from public.stall_videos$$, '42501', null, 'public cannot read lat column');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated"}';
select is((select count(*)::int from public.video_geo('41000000-0000-0000-0000-000000000001')), 0, 'other exhibitor cannot read GPS');

select * from finish();
rollback;
