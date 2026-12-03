-- pgTAP tests for Phase 7: KYB tiers, documents, GPS checks, audit log. Run with: supabase test db
begin;
select plan(61);

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'x1@p9.dev', '{"role":"exhibitor"}', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'x2@p9.dev', '{"role":"exhibitor"}', now()),
  ('00000000-0000-0000-0000-0000000000ad', 'ad@p9.dev', '{"role":"buyer"}', now());
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000ad';
insert into public.companies (id, owner_id, legal_name, gstin, iec) values
  ('c9000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Ravi Packaging Pvt Ltd', '27AAPFU0939F1ZV', 'AABCR12345');
insert into public.stalls (id, company_id, slug, status) values
  ('d9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', 'ravi9', 'published');

-- ---------- pure functions ----------
select ok(public.gstin_valid('27AAPFU0939F1ZV'), 'valid GSTIN passes the checksum');
select ok(not public.gstin_valid('27AAPFU0939F1ZW'), 'wrong check character fails');
select ok(not public.gstin_valid('27AAPFU0939F0ZV') and not public.gstin_valid('') and not public.gstin_valid(null), 'bad format fails');
select is(public.kyb_norm('Ravi Packaging Pvt. Ltd.'), public.kyb_norm('RAVI PACKAGING PRIVATE LIMITED'), 'name normalisation ignores form words');

set local role authenticated;

-- ---------- tier 1 ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$select public.kyb_run_gstin_check('c9000000-0000-0000-0000-000000000001')$$, 'P0001', null, 'check needs the registered name first');
update public.companies set gst_registered_name = 'Someone Else Industries' where id = 'c9000000-0000-0000-0000-000000000001';
select is((select passed from public.kyb_run_gstin_check('c9000000-0000-0000-0000-000000000001')), false, 'name mismatch fails the check');
select is((select kyb_tier::int from public.companies), 0, 'still tier 0');
update public.companies set gst_registered_name = 'RAVI PACKAGING PRIVATE LIMITED' where id = 'c9000000-0000-0000-0000-000000000001';
select is((select passed from public.kyb_run_gstin_check('c9000000-0000-0000-0000-000000000001')), true, 'matching name and checksum pass');
select is((select kyb_tier::int from public.companies), 1, 'tier 1 reached');
select is((select kyb_status::text from public.companies), 'submitted', 'status follows the tier');
select throws_ok($$update public.companies set kyb_tier = 3$$, '42501', null, 'owner cannot set the tier');
select throws_ok($$update public.companies set gstin_check_passed = true$$, '42501', null, 'owner cannot fake the GSTIN check');
select throws_ok($$update public.companies set business_type = 'manufacturer'$$, '42501', null, 'owner cannot set the manufacturer badge');
select throws_ok($$update public.companies set site_review_approved = true$$, '42501', null, 'owner cannot approve their own site review');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select throws_ok($$update public.companies set kyb_tier = 3$$, '42501', null, 'even an admin must use the verification functions');

-- changing a verified identifier invalidates the check
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.companies set gstin = '29AAPFU0939F1Z7' where id = 'c9000000-0000-0000-0000-000000000001';
select is((select kyb_tier::int from public.companies), 0, 'changing the GSTIN drops the tier');
update public.companies set gstin = '27AAPFU0939F1ZV' where id = 'c9000000-0000-0000-0000-000000000001';
select lives_ok($$select public.kyb_run_gstin_check('c9000000-0000-0000-0000-000000000001')$$, 're-run the check after restoring');

-- ---------- documents ----------
select lives_ok($$insert into public.kyb_documents (company_id, kind, storage_key) values ('c9000000-0000-0000-0000-000000000001', 'iec_certificate', '00000000-0000-0000-0000-0000000000a1/11111111-1111-4111-8111-111111111111.pdf')$$, 'owner submits an IEC certificate');
select throws_ok($$insert into public.kyb_documents (company_id, kind, storage_key) values ('c9000000-0000-0000-0000-000000000001', 'other', '00000000-0000-0000-0000-0000000000a2/22222222-2222-4222-8222-222222222222.pdf')$$,
  '42501', null, 'cannot submit a file stored under another user');
select throws_ok($$insert into public.kyb_documents (company_id, kind, storage_key, status) values ('c9000000-0000-0000-0000-000000000001', 'other', '00000000-0000-0000-0000-0000000000a1/33333333-3333-4333-8333-333333333333.pdf', 'approved')$$,
  '42501', null, 'cannot submit an already-approved document');
select lives_ok($$insert into public.kyb_documents (company_id, kind, storage_key) values ('c9000000-0000-0000-0000-000000000001', 'gst_certificate', '00000000-0000-0000-0000-0000000000a1/44444444-4444-4444-8444-444444444444.pdf')$$, 'owner submits a GST certificate');
select throws_ok($$select public.kyb_review_document((select id from public.kyb_documents limit 1), true, '')$$, '42501', null, 'owner cannot review documents');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select throws_ok($$select public.kyb_review_document((select id from public.kyb_documents where kind = 'gst_certificate'), false, 'no')$$,
  'P0001', null, 'rejecting needs a proper reason');
select lives_ok($$select public.kyb_review_document((select id from public.kyb_documents where kind = 'iec_certificate'), true, '')$$, 'admin approves the IEC certificate');
select is((select kyb_tier::int from public.companies), 1, 'IEC alone is not enough for tier 2');
select lives_ok($$select public.kyb_review_document((select id from public.kyb_documents where kind = 'gst_certificate'), true, '')$$, 'admin approves the GST certificate');
select is((select kyb_tier::int from public.companies), 2, 'tier 2 reached');
select is((select kyb_status::text from public.companies), 'verified', 'tier 2 is Verified');
select throws_ok($$select public.kyb_review_document((select id from public.kyb_documents where kind = 'gst_certificate'), true, '')$$, 'P0001', null, 'a reviewed document cannot be reviewed again');

-- ---------- manufacturer / trader ----------
select throws_ok($$select public.kyb_set_business_type('c9000000-0000-0000-0000-000000000001', 'manufacturer', '')$$, 'P0001', null, 'manufacturer needs an approved factory licence');
select lives_ok($$select public.kyb_set_business_type('c9000000-0000-0000-0000-000000000001', 'trader', 'checked')$$, 'trader can be set at tier 1+');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into public.kyb_documents (company_id, kind, storage_key) values ('c9000000-0000-0000-0000-000000000001', 'factory_license', '00000000-0000-0000-0000-0000000000a1/55555555-5555-4555-8555-555555555555.pdf');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select lives_ok($$select public.kyb_review_document((select id from public.kyb_documents where kind = 'factory_license'), true, '')$$, 'admin approves the factory licence');
select lives_ok($$select public.kyb_set_business_type('c9000000-0000-0000-0000-000000000001', 'manufacturer', 'licence seen')$$, 'now manufacturer is allowed');

-- ---------- GPS check: flags, never rejects ----------
select throws_ok($$select public.kyb_site_review('c9000000-0000-0000-0000-000000000001', true, 'looks fine to me, all good')$$, 'P0001', 'Run a GPS check first', 'site review needs a GPS check');
select lives_ok($$select public.kyb_record_gps_check('c9000000-0000-0000-0000-000000000001', null, 'Peenya, Bengaluru', 'test', 9000, 'match')$$, 'record a GPS check');
select is((select result from public.gps_checks order by created_at desc limit 1), 'mismatch', 'the database classifies by distance and radius, not the caller');
select ok((select flagged from public.gps_checks order by created_at desc limit 1), 'mismatch is flagged for review');
select is((select kyb_tier::int from public.companies), 2, 'a mismatch does not change the tier');
select throws_ok($$select public.kyb_site_review('c9000000-0000-0000-0000-000000000001', true, 'short')$$, 'P0001', null, 'approving despite a mismatch needs an explanation');
select lives_ok($$select public.kyb_site_review('c9000000-0000-0000-0000-000000000001', true, 'Visited the unit, address differs by building only')$$, 'admin approves with a reason');
select is((select kyb_tier::int from public.companies), 3, 'tier 3 reached');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$select public.kyb_record_gps_check('c9000000-0000-0000-0000-000000000001', null, 'x', 'x', 1, 'match')$$, '42501', null, 'owner cannot record GPS checks');
select is((select count(*)::int from public.gps_checks), 0, 'owner cannot read GPS checks');

-- ---------- search and public view ----------
set local role anon;
select is((select count(*)::int from public.search_stalls(p_verified => true)), 1, 'verified filter finds a tier 2+ company');
select is((select kyb_tier::int from public.public_company_profiles limit 1), 3, 'tier is public');
select throws_ok($$select gstin from public.public_company_profiles$$, '42703', null, 'GSTIN is not in the public view');
set local role authenticated;

-- ---------- cap ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select throws_ok($$select public.kyb_set_cap('c9000000-0000-0000-0000-000000000001', 1::smallint, '')$$, 'P0001', null, 'lowering a tier needs a reason');
select lives_ok($$select public.kyb_set_cap('c9000000-0000-0000-0000-000000000001', 1::smallint, 'Suspended pending investigation')$$, 'admin caps the tier');
select is((select kyb_tier::int from public.companies), 1, 'cap lowers the tier');
set local role anon;
select is((select count(*)::int from public.search_stalls(p_verified => true)), 0, 'capped company drops out of verified search');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select lives_ok($$select public.kyb_set_cap('c9000000-0000-0000-0000-000000000001', 3::smallint, '')$$, 'admin lifts the cap');
select is((select kyb_tier::int from public.companies), 3, 'tier restored');

-- ---------- IEC change re-opens review ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.companies set iec = 'AABCR99999' where id = 'c9000000-0000-0000-0000-000000000001';
select is((select kyb_tier::int from public.companies), 1, 'changing the IEC invalidates the approved certificate');
select is((select status::text from public.kyb_documents where kind = 'iec_certificate'), 'pending', 'IEC certificate goes back to pending');

-- ---------- audit log ----------
select is((select count(*)::int from public.kyb_audit_log), 0, 'owner cannot read the audit log');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select ok((select count(*) from public.kyb_audit_log where action = 'doc_approved') = 3, 'every approval is logged');
select ok((select bool_and(actor_id = '00000000-0000-0000-0000-0000000000ad') from public.kyb_audit_log where action = 'doc_approved'), 'the log records who approved');
select ok(exists (select 1 from public.kyb_audit_log where action = 'tier_changed' and (detail ->> 'to')::int = 3), 'tier changes are logged automatically');
select ok(exists (select 1 from public.kyb_audit_log where action = 'gps_check') and exists (select 1 from public.kyb_audit_log where action = 'site_review_approved'), 'GPS checks and site reviews are logged');
reset role;
select throws_ok($$update public.kyb_audit_log set action = 'x'$$, 'P0001', 'The audit log is append-only', 'audit rows cannot be edited');
select throws_ok($$delete from public.kyb_audit_log$$, 'P0001', 'The audit log is append-only', 'audit rows cannot be deleted');

select * from finish();
rollback;
