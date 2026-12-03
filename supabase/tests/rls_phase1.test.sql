-- pgTAP tests. Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(8);

select ok((select relrowsecurity from pg_class where oid = 'public.profiles'::regclass), 'profiles has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.feature_flags'::regclass), 'feature_flags has RLS');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'b@test.dev', '{"role":"buyer","display_name":"B"}'),
  ('00000000-0000-0000-0000-000000000002', 'e@test.dev', '{"role":"exhibitor","display_name":"E"}'),
  ('00000000-0000-0000-0000-000000000003', 'x@test.dev', '{"role":"admin","display_name":"X"}');

select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-000000000003'),
  'buyer', 'admin role cannot be self-assigned at signup');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

select is((select count(*)::int from public.profiles), 1, 'buyer sees only own profile');

select throws_ok(
  $$update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'user cannot promote self');

update public.feature_flags set enabled = true where key = 'billing_enabled';
select is((select enabled from public.feature_flags where key = 'billing_enabled'),
  false, 'non-admin cannot change flags');

select is((select count(*)::int from public.feature_flags where enabled), 0, 'all flags off by default');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.profiles where id <> '00000000-0000-0000-0000-000000000002'),
  0, 'exhibitor cannot read other profiles');

select * from finish();
rollback;
