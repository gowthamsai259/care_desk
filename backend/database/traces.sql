-- Run this once in the Supabase SQL editor to enable admin conversation traces.
create table if not exists public.trace_events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.conversations (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.app_users (id) on delete cascade,
  event_type text not null check (event_type in ('llm_call', 'tool_call')),
  name text not null,
  provider text,
  model text,
  status text not null check (status in ('success', 'failed')),
  request jsonb not null default 'null'::jsonb,
  response jsonb,
  error_message text,
  started_at timestamptz not null default now(),
  duration_ms integer not null default 0 check (duration_ms >= 0),
  created_at timestamptz not null default now()
);

-- Keep the chat session UUID explicit on every trace record. Existing trace
-- rows use conversation_id as their session identifier.
alter table public.trace_events add column if not exists session_id uuid references public.conversations (id) on delete cascade;
update public.trace_events set session_id = conversation_id where session_id is null;
alter table public.trace_events alter column session_id set not null;

create index if not exists trace_events_conversation_started_idx
  on public.trace_events (conversation_id, started_at);
create index if not exists trace_events_session_started_idx
  on public.trace_events (session_id, started_at);
create index if not exists trace_events_user_started_idx
  on public.trace_events (user_id, started_at desc);

alter table public.trace_events enable row level security;
revoke all on table public.trace_events from anon, authenticated;
grant all on table public.trace_events to service_role;
