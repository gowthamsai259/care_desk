-- Care Desk stores password hashes, never raw passwords. Supabase Auth is not used.
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text not null,
  password_hash text not null,
  phone_number text,
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_sessions (
  token_hash text primary key,
  user_id uuid not null references public.app_users (id) on delete cascade,
  role text not null check (role in ('patient', 'admin')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users (id) on delete cascade,
  title text not null default 'Care conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.app_users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 4000),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists app_sessions_user_expiry_idx on public.app_sessions (user_id, expires_at);
create index if not exists conversations_user_created_idx on public.conversations (user_id, created_at desc);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at);

alter table public.app_users enable row level security;
alter table public.app_sessions enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

revoke all on table public.app_users, public.app_sessions, public.conversations, public.messages from anon, authenticated;
grant all on table public.app_users, public.app_sessions, public.conversations, public.messages to service_role;
