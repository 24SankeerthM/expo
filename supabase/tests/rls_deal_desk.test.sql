-- pgTAP tests for Phase 5: buyer anonymity, RFQ/quote/sample state machines, booking conflicts.
-- Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(76);

-- ---------- fixtures (as superuser) ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'x1@p5.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'x2@p5.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@p5.dev', '{"role":"buyer"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'b2@p5.dev', '{"role":"buyer"}');
update public.profiles set display_name = 'Priya Sharma' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set display_name = 'Ravi Kumar' where id = '00000000-0000-0000-0000-0000000000b2';
update public.buyer_profiles set city = 'Pune', industry = 'Packaging', company_name = 'Sharma Retail',
  phone = '+919800000001', contact_email = 'priya@sharma.example'
  where user_id = '00000000-0000-0000-0000-0000000000b1';
update public.buyer_profiles set city = 'Surat', industry = 'Textiles', company_name = 'Kumar Mills',
  phone = '+919800000002', contact_email = 'ravi@kumar.example'
  where user_id = '00000000-0000-0000-0000-0000000000b2';

insert into public.companies (id, owner_id, legal_name) values
  ('c5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Alpha Packaging'),
  ('c5000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'Beta Traders');
insert into public.stalls (id, company_id, slug, status) values
  ('d5000000-0000-0000-0000-000000000001', 'c5000000-0000-0000-0000-000000000001', 'alpha5', 'published'),
  ('d5000000-0000-0000-0000-000000000002', 'c5000000-0000-0000-0000-000000000002', 'beta5', 'published');
insert into public.products (id, stall_id, name, moq, price_tiers) values
  ('a5000000-0000-0000-0000-000000000001', 'd5000000-0000-0000-0000-000000000001', 'Corrugated Box', 100,
   '[{"min_qty":1,"price_inr":50}]');
insert into public.company_cards (company_id, contact_name, designation, phone, email) values
  ('c5000000-0000-0000-0000-000000000001', 'Anil Alpha', 'Director', '+919811111111', 'anil@alpha.example');

-- Weekly availability for both companies on the weekday of "3 days from now" (IST), 10:00-16:00, 60 min.
insert into public.availability_rules (company_id, weekday, start_min, end_min, slot_minutes)
select c, extract(dow from date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '3 days')::int, 600, 960, 60
from (values ('c5000000-0000-0000-0000-000000000001'::uuid), ('c5000000-0000-0000-0000-000000000002'::uuid)) v(c);

-- 10:00 IST on day+3 as a timestamptz
create function public.test_slot(h int) returns timestamptz language sql as $$
  select (date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '3 days' + make_interval(hours => h))
         at time zone 'Asia/Kolkata'
$$;
grant execute on function public.test_slot(int) to public;

-- ---------- RFQ creation (buyer 1) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
insert into public.rfqs (id, buyer_id, stall_id, qty)
  values ('b5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'd5000000-0000-0000-0000-000000000001', 500);
select is((select count(*)::int from public.rfqs), 1, 'buyer sees own RFQ');
select throws_ok($$insert into public.rfqs (buyer_id, stall_id, qty) values ('00000000-0000-0000-0000-0000000000b2', 'd5000000-0000-0000-0000-000000000001', 5)$$,
  '42501', null, 'buyer cannot create an RFQ as someone else');

-- ---------- ANONYMITY: exhibitor never reads buyer tables ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from public.rfqs), 0, 'exhibitor cannot read rfqs directly');
select is((select count(*)::int from public.buyer_profiles), 0, 'exhibitor cannot read buyer_profiles');
select is((select count(*)::int from public.buyer_consents), 0, 'exhibitor cannot read buyer_consents');
select is((select count(*)::int from public.visit_bookings), 0, 'exhibitor cannot read visit_bookings');
select is((select count(*)::int from public.sample_orders), 0, 'exhibitor cannot read sample_orders');
select is((select count(*)::int from public.card_exchanges), 0, 'exhibitor cannot read card_exchanges');
select throws_ok($$select public.buyer_alias('00000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'exhibitor cannot call buyer_alias');
select throws_ok($$select public.record_consent('00000000-0000-0000-0000-0000000000b1', 'c5000000-0000-0000-0000-000000000001', 'quote_accepted', null)$$,
  '42501', null, 'exhibitor cannot grant consent to themselves');
select throws_ok($$insert into public.buyer_consents (buyer_id, company_id, reason) values ('00000000-0000-0000-0000-0000000000b1', 'c5000000-0000-0000-0000-000000000001', 'quote_accepted')$$,
  '42501', null, 'exhibitor cannot insert a consent row');

select is((select count(*)::int from public.exhibitor_rfq_inbox), 1, 'inbox shows the RFQ');
select matches((select buyer_label from public.exhibitor_rfq_inbox), '^Buyer #\d+, Pune, Packaging$', 'inbox shows only the alias');
select ok((select not revealed and buyer_name is null and buyer_phone is null and buyer_email is null and buyer_company is null
           from public.exhibitor_rfq_inbox), 'no PII before consent');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from public.exhibitor_rfq_inbox), 0, 'other exhibitor sees nothing');
select throws_ok($$select public.send_quote('b5000000-0000-0000-0000-000000000001', 40, 7, now() + interval '5 days', 'x')$$,
  'P0002', null, 'other exhibitor cannot quote this RFQ');

-- ---------- RFQ / quote state machine ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.send_quote('b5000000-0000-0000-0000-000000000001', 45, 7, now() + interval '5 days', 'Ex-works')$$, 'owner sends a quote');
select is((select status::text from public.exhibitor_rfq_inbox), 'quoted', 'RFQ becomes quoted');
select throws_ok($$select public.send_quote('b5000000-0000-0000-0000-000000000001', 40, 7, now() + interval '5 days', '')$$,
  'P0001', 'This RFQ is not open for quotes', 'cannot quote a quoted RFQ');
select lives_ok($$select public.withdraw_quote((select id from public.quotes limit 1))$$, 'owner withdraws the quote');
select is((select status::text from public.exhibitor_rfq_inbox), 'open', 'RFQ reopens after withdrawal');
select lives_ok($$select public.send_quote('b5000000-0000-0000-0000-000000000001', 44, 6, now() + interval '5 days', 'Ex-works')$$, 'a new quote can be sent');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok($$select public.accept_quote((select id from public.quotes where status = 'sent' limit 1))$$,
  'P0002', null, 'another buyer cannot accept the quote (cannot even see it)');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok($$select public.accept_quote((select id from public.quotes where status = 'sent' limit 1))$$, 'buyer accepts');
select throws_ok($$select public.accept_quote((select id from public.quotes where status = 'accepted' limit 1))$$,
  'P0001', 'This quote is no longer open', 'cannot accept twice');
select is((select status::text from public.rfqs), 'accepted', 'RFQ is accepted');
select is((select count(*)::int from public.buyer_consents where revoked_at is null), 1, 'consent recorded with timestamp');

-- identity unlocks only for the company the buyer accepted
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select revealed and buyer_name = 'Priya Sharma' and buyer_phone = '+919800000001' from public.exhibitor_rfq_inbox),
  'identity visible after acceptance');
select is((select count(*)::int from public.buyer_profiles), 0, 'base table still closed after consent');

-- withdraw consent: back to alias
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok($$select public.revoke_consent((select id from public.buyer_consents limit 1))$$, 'buyer withdraws consent');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select not revealed and buyer_phone is null and buyer_name is null from public.exhibitor_rfq_inbox), 'alias again after revoke');

-- direct invalid transition (superuser bypasses RLS, trigger still guards)
reset role;
select throws_ok($$update public.rfqs set status = 'open' where id = 'b5000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Invalid RFQ transition: accepted to open', 'accepted is terminal for RFQs');
select throws_ok($$update public.quotes set status = 'sent' where status = 'accepted'$$,
  'P0001', null, 'accepted quote cannot go back to sent');

-- ---------- visiting card exchange (buyer 2, no other consent) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$select public.request_card_exchange('c5000000-0000-0000-0000-000000000001')$$, 'buyer requests card exchange');
select ok((select not unlocked and phone is null and email is null and gstin is null
           from public.get_exhibitor_card('c5000000-0000-0000-0000-000000000001')), 'card phone/email hidden until approval');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select not revealed and buyer_phone is null and buyer_label like 'Buyer #%, Surat, Textiles'
           from public.exhibitor_card_requests), 'exhibitor sees alias on the request');
select lives_ok($$select public.decide_card_exchange((select id from public.exhibitor_card_requests limit 1), true)$$, 'exhibitor approves');
select ok((select revealed and buyer_phone = '+919800000002' from public.exhibitor_card_requests), 'buyer contact revealed after approval');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select ok((select unlocked and phone = '+919811111111' and email = 'anil@alpha.example'
           from public.get_exhibitor_card('c5000000-0000-0000-0000-000000000001')), 'exhibitor card unlocked for the buyer');
select throws_ok($$select public.decide_card_exchange((select id from public.card_exchanges limit 1), true)$$,
  'P0002', null, 'buyer cannot approve their own request');

-- ---------- samples: escrow state machine ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
insert into public.sample_cart_items (buyer_id, product_id, qty)
  values ('00000000-0000-0000-0000-0000000000b1', 'a5000000-0000-0000-0000-000000000001', 2);
select throws_ok($$select public.checkout_samples('P', 'short', '1', '')$$, 'P0001', null, 'checkout needs a full shipping address');
select lives_ok($$select public.checkout_samples('Priya Sharma', '12 MG Road, Pune 411001', '+919800000001', '')$$, 'checkout creates an order');
select is((select status::text from public.sample_orders), 'requested', 'order starts requested');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select ship_address is null from public.exhibitor_sample_orders), 'no address before payment');
select throws_ok($$select public.sample_transition((select id from public.exhibitor_sample_orders), 'paid_in_escrow')$$,
  '42501', null, 'exhibitor cannot mark an order paid');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.sample_transition((select id from public.sample_orders), 'shipped')$$,
  '42501', null, 'buyer cannot mark shipped');
select lives_ok($$select public.sample_transition((select id from public.sample_orders), 'paid_in_escrow')$$, 'buyer pays into (mock) escrow');
select matches((select escrow_ref from public.sample_orders), '^MOCK-', 'escrow reference is a mock');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select ship_address like '12 MG Road%' and revealed from public.exhibitor_sample_orders), 'address visible after payment');
select lives_ok($$select public.sample_transition((select id from public.exhibitor_sample_orders), 'shipped', 'DTDC 123')$$, 'exhibitor ships');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.sample_transition((select id from public.sample_orders), 'closed')$$,
  'P0001', null, 'cannot close before receiving');
select lives_ok($$select public.sample_transition((select id from public.sample_orders), 'received')$$, 'buyer confirms receipt');
select lives_ok($$select public.sample_transition((select id from public.sample_orders), 'closed')$$, 'buyer closes the order');
select throws_ok($$select public.sample_transition((select id from public.sample_orders), 'cancelled')$$,
  'P0001', null, 'closed order cannot be cancelled');

-- ---------- visit booking conflicts ----------
select lives_ok($$select public.book_visit('c5000000-0000-0000-0000-000000000001', 'factory_audit', public.test_slot(10))$$, 'buyer 1 books 10:00');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok($$select public.book_visit('c5000000-0000-0000-0000-000000000001', 'coffee_meeting', public.test_slot(10))$$,
  'P0001', 'That time is no longer available', 'company cannot be double-booked');
select throws_ok($$select public.book_visit('c5000000-0000-0000-0000-000000000001', 'coffee_meeting', public.test_slot(7))$$,
  'P0001', null, 'outside availability is rejected');
select throws_ok($$select public.book_visit('c5000000-0000-0000-0000-000000000001', 'coffee_meeting', public.test_slot(10) + interval '15 minutes')$$,
  'P0001', null, 'off-grid start is rejected');
select throws_ok($$select public.book_visit('c5000000-0000-0000-0000-000000000001', 'coffee_meeting', now() + interval '2 hours')$$,
  'P0001', null, 'minimum notice is enforced');
select is((select count(*)::int from public.visit_bookings), 0, 'buyer 2 cannot read buyer 1 bookings');
select is((select count(*)::int from public.company_busy('c5000000-0000-0000-0000-000000000001', now(), now() + interval '10 days')), 1,
  'busy ranges are visible without identities');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.book_visit('c5000000-0000-0000-0000-000000000002', 'coffee_meeting', public.test_slot(10))$$,
  'P0001', 'That time is no longer available', 'a buyer cannot be in two places at once');
select lives_ok($$select public.reschedule_visit((select id from public.visit_bookings), public.test_slot(11))$$, 'buyer reschedules to 11:00');
select ok((select starts_at = public.test_slot(11) and ends_at = public.test_slot(12) from public.visit_bookings), 'reschedule moves the slot');
select ok(public.get_factory_address('c5000000-0000-0000-0000-000000000001') is null, 'no address configured: nothing leaks');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select revealed and buyer_name = 'Priya Sharma' from public.exhibitor_visit_bookings), 'booking reveals the buyer to that exhibitor');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from public.exhibitor_visit_bookings), 0, 'other exhibitor sees no bookings');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.cancel_visit((select id from public.exhibitor_visit_bookings))$$, 'exhibitor cancels');
select is((select cancelled_by from public.exhibitor_visit_bookings), 'exhibitor', 'cancellation records who cancelled');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$select public.book_visit('c5000000-0000-0000-0000-000000000001', 'coffee_meeting', public.test_slot(11))$$, 'cancelled slot can be rebooked');

-- ---------- availability rules ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$insert into public.availability_rules (company_id, weekday, start_min, end_min, slot_minutes)
  select company_id, weekday, 700, 800, 30 from public.availability_rules where company_id = 'c5000000-0000-0000-0000-000000000001' limit 1$$,
  '23P01', null, 'overlapping weekly windows are rejected');
select throws_ok($$insert into public.availability_rules (company_id, weekday, start_min, end_min, slot_minutes)
  values ('c5000000-0000-0000-0000-000000000002', 1, 600, 700, 60)$$, '42501', null, 'cannot edit another company''s availability');

-- ---------- notifications ----------
reset role;
insert into public.notifications (user_id, kind, title) values ('00000000-0000-0000-0000-0000000000b1', 'test', 'Hello');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.notifications), 0, 'users cannot read each other''s notifications');
select throws_ok($$insert into public.notifications (user_id, kind, title) values ('00000000-0000-0000-0000-0000000000b1', 'x', 'spoof')$$,
  '42501', null, 'clients cannot create notifications');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$update public.notifications set title = 'Changed'$$, 'P0001', null, 'notification text is immutable');
update public.notifications set read_at = now();
select is((select count(*)::int from public.notifications where read_at is not null), 1, 'user can mark read');

select * from finish();
rollback;
