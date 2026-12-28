-- Model provider credentials are encrypted by the NestJS backend.
create table if not exists public.model_providers (
  provider text primary key check (provider in ('OpenAI', 'Anthropic', 'Google')),
  api_key_encrypted text not null,
  available_models jsonb not null default '[]'::jsonb,
  selected_models jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.model_defaults (
  id smallint primary key check (id = 1),
  provider text,
  model text,
  updated_at timestamptz not null default now(),
  check ((provider is null and model is null) or (provider is not null and model is not null))
);

alter table public.model_providers enable row level security;
alter table public.model_defaults enable row level security;

revoke all on table public.model_providers, public.model_defaults from anon, authenticated;
grant all on table public.model_providers, public.model_defaults to service_role;
