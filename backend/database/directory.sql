-- Run after schema.sql. The directory is shared by the Care Desk admin workspace.
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departments_name_length check (char_length(trim(name)) between 2 and 100)
);

create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete restrict,
  full_name text not null,
  specialty text not null,
  email text,
  bio text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint doctors_name_length check (char_length(trim(full_name)) between 2 and 120),
  constraint doctors_specialty_length check (char_length(trim(specialty)) between 2 and 120)
);

create index if not exists doctors_department_active_idx on public.doctors (department_id, active, full_name);

alter table public.departments enable row level security;
alter table public.doctors enable row level security;
revoke all on table public.departments, public.doctors from anon, authenticated;
grant all on table public.departments, public.doctors to service_role;
