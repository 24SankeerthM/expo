-- pgTAP tests. Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(7);

select ok((select relrowsecurity from pg_class where oid = 'public.companies'::regclass), 'companies has RLS');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'e1@test.dev', '{"role":"exhibitor","display_name":"E1"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'e2@test.dev', '{"role":"exhibitor","display_name":"E2"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@test.dev', '{"role":"buyer","display_name":"B1"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

insert into public.companies (owner_id, legal_name) values ('00000000-0000-0000-0000-0000000000a1', 'Acme Packaging');
select is((select count(*)::int from public.companies), 1, 'exhibitor creates and sees own company');

select throws_ok(
  $$insert into public.companies (owner_id, legal_name, kyb_status) values ('00000000-0000-0000-0000-0000000000a1', 'X Co', 'verified')$$,
  null, null, 'cannot insert as verified (or second company)');

select throws_ok(
  $$update public.companies set kyb_status = 'verified' where owner_id = '00000000-0000-0000-0000-0000000000a1'$$,
  '42501', null, 'owner cannot self-verify KYB');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from public.companies), 0, 'other exhibitor cannot see it');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$insert into public.companies (owner_id, legal_name) values ('00000000-0000-0000-0000-0000000000b1', 'Buyer Co')$$,
  null, null, 'buyer cannot create a company');
select is((select count(*)::int from public.companies), 0, 'buyer sees no companies');

select * from finish();
rollback;
