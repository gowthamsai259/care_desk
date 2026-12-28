-- Run after schema.sql and directory.sql.
create table if not exists public.patient_appointments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete restrict,
  calendar_event_id text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint patient_appointments_positive_duration check (ends_at > starts_at)
);

create unique index if not exists patient_appointments_live_slot_idx
  on public.patient_appointments (doctor_id, starts_at)
  where status in ('pending', 'confirmed');
create unique index if not exists patient_appointments_calendar_event_idx
  on public.patient_appointments (calendar_event_id)
  where calendar_event_id is not null;
create index if not exists patient_appointments_user_recent_idx
  on public.patient_appointments (user_id, starts_at desc);

alter table public.patient_appointments enable row level security;
revoke all on table public.patient_appointments from anon, authenticated;
grant all on table public.patient_appointments to service_role;
