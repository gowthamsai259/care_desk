-- Run after schema.sql. OAuth tokens and state are backend-only.
create table if not exists public.google_calendar_connections (
  id smallint primary key check (id = 1),
  owner_user_id uuid not null references public.app_users (id),
  access_token_encrypted text not null,
  refresh_token_encrypted text not null,
  token_expires_at timestamptz not null,
  calendar_id text not null default 'primary',
  scope text,
  updated_at timestamptz not null default now()
);

create table if not exists public.google_calendar_oauth_states (
  state_hash text primary key,
  user_id uuid not null references public.app_users (id) on delete cascade,
  expires_at timestamptz not null
);

alter table public.google_calendar_connections enable row level security;
alter table public.google_calendar_oauth_states enable row level security;
revoke all on table public.google_calendar_connections, public.google_calendar_oauth_states from anon, authenticated;
grant all on table public.google_calendar_connections, public.google_calendar_oauth_states to service_role;
