-- pgTAP tests for Phase 6: chat and video calls. Run with: supabase test db  (needs Supabase CLI + Docker)
begin;
select plan(49);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'x1@p6.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'x2@p6.dev', '{"role":"exhibitor"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@p6.dev', '{"role":"buyer"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'b2@p6.dev', '{"role":"buyer"}');
update public.profiles set display_name = 'Priya Sharma' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set display_name = 'Ravi Kumar' where id = '00000000-0000-0000-0000-0000000000b2';
update public.buyer_profiles set city = 'Pune', industry = 'Packaging', company_name = 'Sharma Retail', phone = '+919800000001'
  where user_id = '00000000-0000-0000-0000-0000000000b1';
update public.buyer_profiles set city = 'Surat', industry = 'Textiles', company_name = 'Kumar Mills', phone = '+919800000002'
  where user_id = '00000000-0000-0000-0000-0000000000b2';
insert into public.companies (id, owner_id, legal_name) values
  ('c6000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Alpha Packaging'),
  ('c6000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'Beta Traders');
insert into public.stalls (id, company_id, slug, status) values
  ('d6000000-0000-0000-0000-000000000001', 'c6000000-0000-0000-0000-000000000001', 'alpha6', 'published'),
  ('d6000000-0000-0000-0000-000000000002', 'c6000000-0000-0000-0000-000000000002', 'beta6', 'published');
-- buyer 2 sent an RFQ to Alpha, so Alpha may open a chat with them
insert into public.rfqs (id, buyer_id, stall_id, qty) values
  ('b6000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', 'd6000000-0000-0000-0000-000000000001', 10);

set local role authenticated;

-- ---------- exhibitor-started chat: alias until the buyer replies ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$select public.start_conversation('c6000000-0000-0000-0000-000000000001', null)$$, '42501', null,
  'exhibitor cannot open a chat without an RFQ from that buyer');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$select public.start_conversation(null, 'b6000000-0000-0000-0000-000000000001')$$, '42501', null,
  'another exhibitor cannot use someone else''s RFQ to open a chat');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.start_conversation(null, 'b6000000-0000-0000-0000-000000000001')$$, 'exhibitor opens a chat from the RFQ');
select is((select count(*)::int from public.exhibitor_conversations), 1, 'exhibitor sees the conversation through the view');
select ok((select not revealed and buyer_name is null and buyer_company is null and buyer_label like 'Buyer #%, Surat, Textiles'
           from public.exhibitor_conversations), 'only the alias is visible before the buyer replies');
select is((select count(*)::int from public.conversations), 0, 'exhibitor cannot read the conversations table');
select lives_ok($$select public.send_message((select id from public.exhibitor_conversations), 'Hello, can we talk MOQ?')$$, 'exhibitor sends a message');
select ok((select mine and body like 'Hello%' from public.exhibitor_messages), 'exhibitor sees own message via the view');
select throws_ok($$select public.send_message((select id from public.exhibitor_conversations), '   ')$$, 'P0001', null, 'empty message rejected');
select throws_ok($$select public.send_message((select id from public.exhibitor_conversations), repeat('x', 2001))$$, 'P0001', null, 'oversized message rejected');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.buyer_consents), 0, 'no consent while the buyer has not replied');
select is((select count(*)::int from public.conversations), 1, 'buyer sees the conversation');
select is((select count(*)::int from public.messages), 1, 'buyer sees the message');

-- ---------- outsiders ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from public.conversations), 0, 'other buyer sees no conversations');
select is((select count(*)::int from public.messages), 0, 'other buyer sees no messages');
select throws_ok($$select public.send_message('00000000-0000-0000-0000-000000000000', 'x')$$, 'P0002', null, 'unknown conversation');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from public.exhibitor_conversations), 0, 'other exhibitor sees no conversations');
select is((select count(*)::int from public.exhibitor_messages), 0, 'other exhibitor sees no messages');
select throws_ok($$select public.send_message((select id from public.conversations limit 1), 'x')$$, 'P0002', null, 'other exhibitor cannot post');

-- ---------- buyer reply = consent ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$select public.send_message((select id from public.conversations), 'Sure, 500 units?')$$, 'buyer replies');
select is((select count(*)::int from public.buyer_consents where reason = 'chat_started' and revoked_at is null), 1, 'reply records chat consent');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select revealed and buyer_name = 'Ravi Kumar' and buyer_company = 'Kumar Mills' from public.exhibitor_conversations), 'identity revealed after the buyer replies');
select is((select count(*)::int from public.buyer_profiles), 0, 'base buyer table still closed');

-- ---------- read receipts and immutability ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$select public.mark_conversation_read((select id from public.conversations))$$, 'buyer marks read');
select ok((select bool_and(read_at is not null) from public.messages where sender_id <> '00000000-0000-0000-0000-0000000000b2'), 'exhibitor messages are marked read');
select throws_ok($$insert into public.messages (conversation_id, sender_id, body) values ((select id from public.conversations), '00000000-0000-0000-0000-0000000000b2', 'spoof')$$,
  '42501', null, 'clients cannot insert messages directly');
select throws_ok($$insert into public.call_sessions (conversation_id, room, started_by) values ((select id from public.conversations), 'expo-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-0000000000b2')$$,
  '42501', null, 'clients cannot create call sessions directly');
select throws_ok($$insert into public.conversations (buyer_id, company_id, initiated_by) values ('00000000-0000-0000-0000-0000000000b2', 'c6000000-0000-0000-0000-000000000002', 'buyer')$$,
  '42501', null, 'clients cannot create conversations directly');
reset role;
select throws_ok($$update public.messages set body = 'edited' where body like 'Hello%'$$, 'P0001', 'Messages cannot be edited', 'message text is immutable');
set local role authenticated;

-- ---------- calls ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.start_call((select id from public.exhibitor_conversations))$$, 'exhibitor starts a call');
select matches((select room from public.call_sessions), '^expo-[0-9a-f]{32}$', 'room name is random and well formed');
select is((select is_new from public.start_call((select id from public.exhibitor_conversations))), false, 'second start returns the live call');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.buyer_consents where reason = 'video_started'), 0, 'exhibitor starting a call is not buyer consent');
select lives_ok($$select public.start_call((select id from public.conversations))$$, 'buyer joins the call');
select is((select count(*)::int from public.buyer_consents where reason = 'video_started'), 1, 'buyer joining records video consent');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from public.call_sessions), 0, 'other buyer cannot see the room');
select throws_ok($$select public.start_call((select id from public.conversations limit 1))$$, 'P0002', null, 'other buyer cannot start a call');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from public.call_sessions), 0, 'other exhibitor cannot see the room');
select throws_ok($$select public.end_call((select id from public.call_sessions limit 1))$$, 'P0002', null, 'outsider cannot end the call');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.end_call((select id from public.call_sessions where ended_at is null))$$, 'participant ends the call');
select is((select is_new from public.start_call((select id from public.exhibitor_conversations))), true, 'a new call gets a new room');

-- ---------- buyer-started chat ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.start_conversation('c6000000-0000-0000-0000-0000000000ff', null)$$, 'P0002', null, 'unknown company');
select lives_ok($$select public.start_conversation('c6000000-0000-0000-0000-000000000002', null)$$, 'buyer starts a chat with a stall');
select is((select count(*)::int from public.buyer_consents where reason = 'chat_started'), 1, 'starting a chat records consent');
select is((select count(*)::int from (select public.start_conversation('c6000000-0000-0000-0000-000000000002', null)) x), 1, 'starting again is idempotent');
select is((select count(*)::int from public.conversations), 1, 'still one conversation per buyer and company');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select ok((select revealed and buyer_name = 'Priya Sharma' from public.exhibitor_conversations), 'exhibitor sees the buyer who started the chat');

-- ---------- rate limit ----------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$select count(public.send_message((select id from public.conversations), 'm' || g)) from generate_series(1, 19) g$$, 'burst up to the limit is fine');
select throws_ok($$select public.send_message((select id from public.conversations), 'one too many')$$, 'P0001', null, 'sending too fast is blocked');

select * from finish();
rollback;
