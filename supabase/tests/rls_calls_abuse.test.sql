-- pgTAP tests for Phase 6 part 2: Call now, block/report, accept-quote chat, WhatsApp consent, throttles.
-- Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(41);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'x1@p8.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'x2@p8.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@p8.dev', '{"role":"buyer"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'b2@p8.dev', '{"role":"buyer"}'),
  ('00000000-0000-0000-0000-0000000000b3', 'b3@p8.dev', '{"role":"buyer"}'),
  ('00000000-0000-0000-0000-0000000000ad', 'ad@p8.dev', '{"role":"buyer"}');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000ad';
update public.profiles set display_name = 'Priya Sharma' where id = '00000000-0000-0000-0000-0000000000b1';
update public.buyer_profiles set city = 'Pune', industry = 'Packaging', phone = '+919800000001' where user_id = '00000000-0000-0000-0000-0000000000b1';
update public.buyer_profiles set city = 'Surat', industry = 'Textiles', phone = '' where user_id = '00000000-0000-0000-0000-0000000000b2';
insert into public.companies (id, owner_id, legal_name) values
  ('c8000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Alpha Packaging'), ('c8000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'Beta Traders');
insert into public.stalls (id, company_id, slug, status) values
  ('d8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'alpha8', 'published'),
  ('d8000000-0000-0000-0000-000000000002', 'c8000000-0000-0000-0000-000000000002', 'beta8', 'published');
insert into public.stall_presence (stall_id, is_live_now) values ('d8000000-0000-0000-0000-000000000001', false);

set local role authenticated;

-- ---------- Call now ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.request_call('d8000000-0000-0000-0000-000000000001')$$, 'P0001', 'This stall is not live right now', 'cannot call a stall that is not live');
reset role;
update public.stall_presence set is_live_now = true, last_seen = now() where stall_id = 'd8000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok($$select public.request_call('d8000000-0000-0000-0000-000000000001')$$, 'buyer calls a live stall');
select throws_ok($$select public.request_call('d8000000-0000-0000-0000-000000000001')$$, 'P0001', 'You are already calling this stall', 'one ringing call per stall');
select matches((select room from public.call_requests), '^expo-[0-9a-f]{32}$', 'room is generated server-side');
select is((select count(*)::int from public.buyer_consents where reason = 'video_started'), 1, 'calling records consent');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from public.exhibitor_call_requests where status = 'ringing'), 1, 'exhibitor sees the ringing call');
select ok((select revealed and buyer_name = 'Priya Sharma' from public.exhibitor_call_requests), 'caller identity visible because the buyer called');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from public.call_requests), 0, 'other exhibitor cannot see the call');
select throws_ok($$select public.answer_call((select id from public.exhibitor_call_requests limit 1), true)$$, 'P0002', null, 'other exhibitor cannot answer');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.answer_call((select id from public.exhibitor_call_requests where status = 'ringing'), true)$$, 'exhibitor accepts');
select is((select count(*)::int from public.call_sessions where ended_at is null), 1, 'accepting opens the shared call session');
select throws_ok($$select public.answer_call((select id from public.exhibitor_call_requests limit 1), false)$$, 'P0001', null, 'cannot answer twice');

-- decline and missed
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$select public.request_call('d8000000-0000-0000-0000-000000000001')$$, 'second buyer calls');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.answer_call((select id from public.exhibitor_call_requests where status = 'ringing'), false)$$, 'exhibitor declines');
select is((select status::text from public.exhibitor_call_requests where buyer_label like '%Surat%'), 'declined', 'declined call recorded');
reset role;
update public.call_requests set status = 'ringing', created_at = now() - interval '2 minutes' where buyer_id = '00000000-0000-0000-0000-0000000000b2';
select public.expire_calls();
select is((select status::text from public.call_requests where buyer_id = '00000000-0000-0000-0000-0000000000b2'), 'missed', 'unanswered call becomes a missed call');

-- hourly call cap (5 per buyer)
insert into public.call_requests (stall_id, company_id, buyer_id, conversation_id, room, status)
select 'd8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', (select id from public.conversations where buyer_id = '00000000-0000-0000-0000-0000000000b1'), 'expo-' || md5(g::text), 'missed'
from generate_series(1, 4) g;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.request_call('d8000000-0000-0000-0000-000000000001')$$, 'P0001', 'Too many calls. Try again later.', 'calls are rate limited');

-- ---------- block ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.block_conversation((select id from public.exhibitor_conversations where buyer_label like '%Pune%'), true)$$, 'exhibitor blocks');
select throws_ok($$select public.send_message((select id from public.exhibitor_conversations where buyer_label like '%Pune%'), 'hi')$$, 'P0001', 'This conversation is blocked', 'blocked: exhibitor cannot message');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.send_message((select id from public.conversations), 'hi')$$, 'P0001', 'This conversation is blocked', 'blocked: buyer cannot message either');
select throws_ok($$select public.block_conversation((select id from public.conversations), false)$$, '42501', null, 'only the blocker can unblock');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.block_conversation((select id from public.exhibitor_conversations where buyer_label like '%Pune%'), false)$$, 'blocker unblocks');
select lives_ok($$select public.send_message((select id from public.exhibitor_conversations where buyer_label like '%Pune%'), 'hi again')$$, 'messages flow after unblock');

-- ---------- report ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok($$select public.report_conversation((select id from public.exhibitor_conversations limit 1), 'spam', 'x')$$, 'P0002', null, 'outsider cannot report a conversation');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok($$select public.report_conversation((select id from public.conversations), 'harassment', 'rude')$$, 'participant reports');
select is((select count(*)::int from public.user_reports), 1, 'reporter sees own report');
select is((select (blocked_by is not null) from public.conversations), true, 'reporting blocks the conversation');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from public.user_reports), 0, 'the other party cannot read reports');
select throws_ok($$select public.resolve_report((select id from public.user_reports limit 1), 'dismissed', '')$$, '42501', null, 'non-admin cannot resolve');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select is((select count(*)::int from public.user_reports), 1, 'admin sees reports');
select lives_ok($$select public.resolve_report((select id from public.user_reports limit 1), 'actioned', 'warned')$$, 'admin resolves');
select throws_ok($$select public.resolve_report((select id from public.user_reports limit 1), 'dismissed', '')$$, 'P0002', null, 'a resolved report cannot be resolved again');

-- ---------- WhatsApp consent ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select ok((select not share_whatsapp from public.buyer_profiles), 'WhatsApp sharing is off by default');
select lives_ok($$update public.buyer_profiles set share_whatsapp = true$$, 'buyer opts in to WhatsApp');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select buyer_whatsapp from public.exhibitor_conversations where buyer_label like '%Pune%'), '919800000001'::text, 'exhibitor gets digits only after opt-in');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
update public.buyer_profiles set share_whatsapp = false;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select buyer_whatsapp from public.exhibitor_conversations where buyer_label like '%Pune%'), null::text, 'opt-out removes the number');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok($$update public.buyer_profiles set share_whatsapp = true$$, '23514', null, 'cannot share WhatsApp without a phone number');

-- ---------- accepting a quote opens a conversation ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b3","role":"authenticated"}';
insert into public.rfqs (id, buyer_id, stall_id, qty) values ('b8000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b3', 'd8000000-0000-0000-0000-000000000001', 10);
select is((select count(*)::int from public.conversations where company_id = 'c8000000-0000-0000-0000-000000000001'), 0, 'no conversation before the quote is accepted');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.send_quote('b8000000-0000-0000-0000-000000000001', 40, 5, now() + interval '3 days', '')$$, 'exhibitor quotes');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b3","role":"authenticated"}';
select lives_ok($$select public.accept_quote((select id from public.quotes limit 1))$$, 'buyer accepts the quote');
select is((select count(*)::int from public.conversations where company_id = 'c8000000-0000-0000-0000-000000000001'), 1, 'accepting a quote creates the conversation');

select * from finish();
rollback;
