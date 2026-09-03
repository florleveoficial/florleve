create table if not exists public.chat_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email text not null unique,
  display_name text not null,
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'blocked')),
  is_online boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists chat_agents_user_id_key on public.chat_agents(user_id) where user_id is not null;

create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'closed')),
  assigned_agent_id uuid references public.chat_agents(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('customer', 'agent')),
  sender_id uuid references auth.users(id) on delete set null,
  message text not null check (char_length(trim(message)) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists chat_conversations_customer_idx on public.chat_conversations(customer_user_id, updated_at desc);
create index if not exists chat_conversations_inbox_idx on public.chat_conversations(status, last_message_at desc);
create index if not exists chat_messages_conversation_idx on public.chat_messages(conversation_id, created_at);

create or replace function public.chat_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists chat_agents_set_updated_at on public.chat_agents;
create trigger chat_agents_set_updated_at
before update on public.chat_agents
for each row execute function public.chat_set_updated_at();

drop trigger if exists chat_conversations_set_updated_at on public.chat_conversations;
create trigger chat_conversations_set_updated_at
before update on public.chat_conversations
for each row execute function public.chat_set_updated_at();

create or replace function public.is_chat_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(trim(coalesce(auth.jwt() ->> 'email', ''))) = 'florleveoficial@gmail.com';
$$;

create or replace function public.is_approved_chat_agent()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.chat_agents
    where approval_status = 'approved'
      and (user_id = auth.uid() or lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  );
$$;

alter table public.chat_agents enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists chat_agents_admin_all on public.chat_agents;
create policy chat_agents_admin_all on public.chat_agents
for all to authenticated
using (public.is_chat_admin())
with check (public.is_chat_admin());

drop policy if exists chat_agents_own_read on public.chat_agents;
create policy chat_agents_own_read on public.chat_agents
for select to authenticated
using (user_id = auth.uid() or lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))));

drop policy if exists chat_conversations_customer_read on public.chat_conversations;
create policy chat_conversations_customer_read on public.chat_conversations
for select to authenticated
using (customer_user_id = auth.uid());

drop policy if exists chat_conversations_staff_read on public.chat_conversations;
create policy chat_conversations_staff_read on public.chat_conversations
for select to authenticated
using (public.is_chat_admin() or public.is_approved_chat_agent());

drop policy if exists chat_messages_customer_read on public.chat_messages;
create policy chat_messages_customer_read on public.chat_messages
for select to authenticated
using (exists (
  select 1 from public.chat_conversations c
  where c.id = conversation_id and c.customer_user_id = auth.uid()
));

drop policy if exists chat_messages_staff_read on public.chat_messages;
create policy chat_messages_staff_read on public.chat_messages
for select to authenticated
using (public.is_chat_admin() or public.is_approved_chat_agent());

create or replace function public.create_chat_conversation(p_name text, p_phone text, p_message text default null)
returns public.chat_conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  conversation public.chat_conversations;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'invalid customer name'; end if;
  if char_length(trim(coalesce(p_phone, ''))) not between 8 and 30 then raise exception 'invalid customer phone'; end if;

  insert into public.chat_conversations (customer_user_id, customer_name, customer_phone)
  values (auth.uid(), trim(p_name), trim(p_phone))
  returning * into conversation;

  if nullif(trim(coalesce(p_message, '')), '') is not null then
    insert into public.chat_messages (conversation_id, sender_type, sender_id, message)
    values (conversation.id, 'customer', auth.uid(), left(trim(p_message), 4000));
    update public.chat_conversations set last_message_at = now() where id = conversation.id returning * into conversation;
  end if;
  return conversation;
end;
$$;

create or replace function public.send_chat_message(p_conversation_id uuid, p_message text)
returns public.chat_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  conversation public.chat_conversations;
  sender public.chat_messages;
  sender_kind text;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if char_length(trim(coalesce(p_message, ''))) not between 1 and 4000 then raise exception 'invalid message'; end if;
  select * into conversation from public.chat_conversations where id = p_conversation_id for update;
  if conversation.id is null or conversation.status = 'closed' then raise exception 'conversation unavailable'; end if;

  if conversation.customer_user_id = auth.uid() then
    sender_kind := 'customer';
  elsif public.is_chat_admin() or (public.is_approved_chat_agent() and exists (
    select 1 from public.chat_agents a
    where a.approval_status = 'approved'
      and a.id = conversation.assigned_agent_id
      and (a.user_id = auth.uid() or lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  )) then
    sender_kind := 'agent';
  else
    raise exception 'not authorized';
  end if;

  insert into public.chat_messages (conversation_id, sender_type, sender_id, message)
  values (conversation.id, sender_kind, auth.uid(), trim(p_message))
  returning * into sender;
  update public.chat_conversations set last_message_at = now(), updated_at = now() where id = conversation.id;
  return sender;
end;
$$;

create or replace function public.claim_chat_conversation(p_conversation_id uuid)
returns public.chat_conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  agent public.chat_agents;
  conversation public.chat_conversations;
begin
  if auth.uid() is null or not (public.is_chat_admin() or public.is_approved_chat_agent()) then raise exception 'not authorized'; end if;
  select * into agent from public.chat_agents
  where approval_status = 'approved'
    and (user_id = auth.uid() or lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  order by created_at limit 1;
  if agent.id is null and public.is_chat_admin() then
    insert into public.chat_agents (user_id, email, display_name, approval_status)
    values (auth.uid(), lower(trim(coalesce(auth.jwt() ->> 'email', ''))), 'Admin Flor Leve', 'approved')
    on conflict (email) do update set user_id = excluded.user_id, approval_status = 'approved'
    returning * into agent;
  end if;
  update public.chat_conversations
  set assigned_agent_id = agent.id, status = 'active', updated_at = now()
  where id = p_conversation_id and assigned_agent_id is null and status = 'waiting'
  returning * into conversation;
  if conversation.id is null then raise exception 'conversation already assigned or closed'; end if;
  if agent.user_id is null then update public.chat_agents set user_id = auth.uid() where id = agent.id; end if;
  return conversation;
end;
$$;

create or replace function public.close_chat_conversation(p_conversation_id uuid)
returns public.chat_conversations
language plpgsql
security definer
set search_path = public
as $$
declare conversation public.chat_conversations;
begin
  update public.chat_conversations c
  set status = 'closed', updated_at = now()
  where c.id = p_conversation_id
    and (public.is_chat_admin() or c.customer_user_id = auth.uid() or exists (
      select 1 from public.chat_agents a
      where a.id = c.assigned_agent_id and a.approval_status = 'approved' and (a.user_id = auth.uid() or lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
    ))
  returning * into conversation;
  if conversation.id is null then raise exception 'not authorized'; end if;
  return conversation;
end;
$$;

create or replace function public.set_chat_agent_online(p_online boolean)
returns public.chat_agents
language plpgsql
security definer
set search_path = public
as $$
declare agent public.chat_agents;
begin
  update public.chat_agents a
  set is_online = p_online, user_id = coalesce(a.user_id, auth.uid()), updated_at = now()
  where approval_status = 'approved'
    and (a.user_id = auth.uid() or lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  returning * into agent;
  if agent.id is null then raise exception 'not an approved chat agent'; end if;
  return agent;
end;
$$;

create or replace function public.get_chat_availability()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.chat_agents where approval_status = 'approved' and is_online);
$$;

revoke all on function public.is_chat_admin() from public, anon, authenticated;
revoke all on function public.is_approved_chat_agent() from public, anon, authenticated;
revoke all on function public.create_chat_conversation(text, text, text) from public, anon;
revoke all on function public.send_chat_message(uuid, text) from public, anon;
revoke all on function public.claim_chat_conversation(uuid) from public, anon;
revoke all on function public.close_chat_conversation(uuid) from public, anon;
revoke all on function public.set_chat_agent_online(boolean) from public, anon;
grant execute on function public.create_chat_conversation(text, text, text) to authenticated;
grant execute on function public.send_chat_message(uuid, text) to authenticated;
grant execute on function public.claim_chat_conversation(uuid) to authenticated;
grant execute on function public.close_chat_conversation(uuid) to authenticated;
grant execute on function public.set_chat_agent_online(boolean) to authenticated;
grant execute on function public.get_chat_availability() to anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.chat_conversations;
exception when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object then null;
end;
$$;
