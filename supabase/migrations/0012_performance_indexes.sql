-- Phase 10: indexes for the hottest read paths (idempotent).
create index if not exists rfqs_buyer_created_idx on public.rfqs (buyer_id, created_at desc);
create index if not exists rfqs_stall_created_idx on public.rfqs (stall_id, created_at desc);
create index if not exists quotes_rfq_idx on public.quotes (rfq_id);
create index if not exists stall_videos_stall_status_idx on public.stall_videos (stall_id, status);
create index if not exists stalls_published_idx on public.stalls (updated_at desc) where status = 'published';
create index if not exists sample_orders_buyer_idx on public.sample_orders (buyer_id, created_at desc);
create index if not exists visit_bookings_buyer_idx on public.visit_bookings (buyer_id, starts_at desc);
create index if not exists lead_unlocks_company_month_idx on public.lead_unlocks (company_id, created_at desc);

-- Phase 10 security fix: helper functions that return a buyer's user id must not answer for exhibitors.
-- They are called from RLS policies as the signed-in user, so they stay executable, but now only
-- reveal the id to that buyer (or an admin). Policies keep working: for anyone else they return NULL.
create or replace function public.rfq_buyer(rid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select buyer_id from public.rfqs where id = rid and (buyer_id = auth.uid() or public.is_admin());
$$;
create or replace function public.order_buyer(oid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select buyer_id from public.sample_orders where id = oid and (buyer_id = auth.uid() or public.is_admin());
$$;
create or replace function public.escrow_buyer(oid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select buyer_id from public.escrow_orders where id = oid and (buyer_id = auth.uid() or public.is_admin());
$$;
revoke all on function public.rfq_buyer(uuid), public.order_buyer(uuid), public.escrow_buyer(uuid) from public, anon;
grant execute on function public.rfq_buyer(uuid), public.order_buyer(uuid), public.escrow_buyer(uuid) to authenticated;
