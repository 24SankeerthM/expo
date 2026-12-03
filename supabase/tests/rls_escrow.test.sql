-- pgTAP tests for Phase 8: escrow state machine, funding idempotency, ledger balance, authorisation, disputes, timers.
-- Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(39);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'x1@p8.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'x2@p8.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@p8.dev', '{"role":"buyer"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'b2@p8.dev', '{"role":"buyer"}'),
  ('00000000-0000-0000-0000-0000000000ad', 'ad@p8.dev', '{"role":"buyer"}');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000ad';
update public.buyer_profiles set city = 'Pune', industry = 'Packaging', company_name = 'Sharma Retail'
  where user_id = '00000000-0000-0000-0000-0000000000b1';
insert into public.companies (id, owner_id, legal_name) values
  ('c8000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Alpha Packaging'),
  ('c8000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'Beta Traders');
insert into public.stalls (id, company_id, slug, status) values
  ('d8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'alpha8', 'published');
insert into public.products (id, stall_id, name, moq, price_tiers) values
  ('a8000000-0000-0000-0000-000000000001', 'd8000000-0000-0000-0000-000000000001', 'Corrugated Box', 100,
   '[{"min_qty":1,"price_inr":50}]');

-- buyer 1 checks out a sample order (Rs 100)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
insert into public.sample_cart_items (buyer_id, product_id, qty)
  values ('00000000-0000-0000-0000-0000000000b1', 'a8000000-0000-0000-0000-000000000001', 2);
select public.checkout_samples('Priya Sharma', '12 MG Road, Pune 411001', '+919800000001', '');

select lives_ok($$select public.escrow_create_for_sample((select id from public.sample_orders))$$, 'buyer creates the escrow order');
select is((select amount_paise from public.escrow_orders), 10000::bigint, 'amount is stored in paise');
select is(public.escrow_create_for_sample((select id from public.sample_orders)), (select id from public.escrow_orders), 'creating twice returns the same order');
select throws_ok($$update public.escrow_orders set status = 'funded'$$, '42501', null, 'buyer cannot mark an order funded directly');
select throws_ok($$select public.escrow_mark_funded('x', 'y', 10000)$$, '42501', null, 'funding is service-role only');
select throws_ok($$select public.escrow_release((select id from public.escrow_orders))$$, 'P0001', null, 'cannot release an unfunded order');

-- exhibitors never read escrow_orders directly
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from public.escrow_orders), 0, 'exhibitor cannot read escrow_orders');
select is((select count(*)::int from public.exhibitor_escrow_orders), 1, 'exhibitor sees the order through the alias view');
select ok((select ship_address is null from public.exhibitor_escrow_orders), 'no shipping address before payment');
select is(public.escrow_buyer((select id from public.exhibitor_escrow_orders)), null::uuid, 'helper does not leak the buyer id to the exhibitor');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from public.exhibitor_escrow_orders), 0, 'other exhibitor sees nothing');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.escrow_orders), 0, 'other buyer sees nothing');

-- funding (service role)
reset role;
set local role service_role;
select lives_ok($$select public.escrow_attach_razorpay((select id from public.escrow_orders), 'order_T1')$$, 'order attached to a Razorpay order');
select throws_ok($$select public.escrow_mark_funded('order_T1', 'pay_T1', 9999)$$, 'P0001', null, 'wrong amount is refused');
select is(public.escrow_mark_funded('order_T1', 'pay_T1', 10000), 'funded', 'correct payment funds the order');
select is(public.escrow_mark_funded('order_T1', 'pay_T1', 10000), 'duplicate', 'replayed payment is a no-op');
select throws_ok($$select public.escrow_mark_funded('order_T1', 'pay_OTHER', 10000)$$, 'P0001', null, 'a different payment on a funded order is refused');
select is((select count(*)::int from public.ledger_txns), 1, 'only one ledger txn after the replay');
set constraints all immediate;
select is((select sum(amount_paise)::bigint from public.ledger_entries), 0::bigint, 'ledger sums to zero after funding');
select is((select status::text from public.sample_orders), 'paid_in_escrow', 'sample order is paid_in_escrow');
reset role;

-- exhibitor now sees shipping (consent recorded) and moves the order along
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select ship_address is not null from public.exhibitor_escrow_orders), 'shipping address visible after payment');
select throws_ok($$select public.escrow_submit_proof((select id from public.exhibitor_escrow_orders), 'x/y.mp4', 'DTDC', 'T123', current_date, '')$$,
  '42501', null, 'a foreign video key is refused');
select throws_ok($$select public.escrow_release((select id from public.exhibitor_escrow_orders))$$, 'P0002', null, 'exhibitor cannot release funds');
select lives_ok($$select public.escrow_start_production((select id from public.exhibitor_escrow_orders))$$, 'exhibitor marks in production');
select lives_ok($$select public.escrow_submit_proof((select id from public.exhibitor_escrow_orders),
  '00000000-0000-0000-0000-0000000000a1/11111111-1111-1111-1111-111111111111.mp4', 'DTDC', 'T123', current_date, 'packed')$$, 'exhibitor submits proof');
select throws_ok($$select public.escrow_confirm_delivery((select id from public.exhibitor_escrow_orders))$$, 'P0002', null, 'exhibitor cannot confirm delivery');

-- buyer cannot confirm before admin verification
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.escrow_confirm_delivery((select id from public.escrow_orders))$$, 'P0001', null, 'delivery cannot be confirmed before dispatch is verified');

-- admin verifies
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.escrow_review_proof((select id from public.dispatch_proofs), true, '')$$, '42501', null, 'buyer cannot verify a proof');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select lives_ok($$select public.escrow_review_proof((select id from public.dispatch_proofs), true, '')$$, 'admin verifies dispatch');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok($$select public.escrow_confirm_delivery((select id from public.escrow_orders))$$, 'buyer confirms delivery');
select is((select status::text from public.escrow_orders), 'delivered', 'status is delivered');
select lives_ok($$select public.escrow_release((select id from public.escrow_orders))$$, 'buyer releases funds');
select is((select status::text from public.escrow_orders), 'released', 'status is released');
select throws_ok($$select public.escrow_open_dispute((select id from public.escrow_orders), 'It was not what I ordered at all')$$, 'P0001', null, 'a released order cannot be disputed');
select throws_ok($$update public.escrow_orders set status = 'funded'$$, '42501', null, 'terminal state cannot be rewritten by the client');

-- balances: held is empty, payable holds the money, whole ledger sums to zero
reset role;
set constraints all immediate;
select is((select sum(amount_paise)::bigint from public.ledger_entries), 0::bigint, 'ledger sums to zero after release');
select is((select coalesce(sum(amount_paise), 0)::bigint from public.ledger_entries where account = 'escrow_held'), 0::bigint, 'nothing left in escrow_held');
select is((select count(*)::int from public.payouts), 1, 'one simulated payout');
select throws_ok($$delete from public.ledger_entries$$, null, null, 'ledger entries are immutable');

select * from finish();
rollback;
