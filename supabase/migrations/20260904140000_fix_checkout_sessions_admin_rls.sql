-- Same auth.users RLS bug as order_bumps: policies must not query auth.users
-- directly as authenticated (permission denied aborts the whole query).
-- Incremental only: drops + recreates one policy, no data changes.

drop policy if exists "Admins can view checkout sessions" on public.checkout_sessions;
create policy "Admins can view checkout sessions" on public.checkout_sessions
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');
