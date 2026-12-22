-- TurnoBarber: Esquema SQL de referencia para Supabase (PostgreSQL)
-- Ejecuta este script en Supabase SQL Editor si estás creando el proyecto desde cero.

create extension if not exists pgcrypto;

create table if not exists public.barbershops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  owner_name text not null,
  phone text not null,
  address text,
  access_pin text not null,
  open_time text not null default '09:00',
  close_time text not null default '20:00',
  break_start text,
  break_end text,
  slot_interval_min integer not null default 30,
  is_active boolean not null default false,
  subscription_ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.barbers (
  id uuid primary key default gen_random_uuid(),
  barbershop_id uuid not null references public.barbershops(id) on delete cascade,
  name text not null,
  specialty text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  barbershop_id uuid not null references public.barbershops(id) on delete cascade,
  name text not null,
  duration_min integer not null default 30,
  price_usd numeric(10, 2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  barbershop_id uuid not null references public.barbershops(id) on delete cascade,
  barber_id uuid not null references public.barbers(id) on delete cascade,
  service_id uuid references public.services(id) on delete set null,
  client_name text not null,
  client_phone text not null default '',
  appointment_date date not null,
  start_time text not null,
  end_time text not null,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'en_silla', 'completado', 'no_show', 'bloqueado')),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_barbershops_slug on public.barbershops(slug);
create index if not exists idx_barbers_shop on public.barbers(barbershop_id);
create index if not exists idx_services_shop on public.services(barbershop_id);
create index if not exists idx_appointments_shop_date on public.appointments(barbershop_id, appointment_date);
create index if not exists idx_appointments_barber_date on public.appointments(barber_id, appointment_date);

-- Habilita Supabase Realtime para la tabla appointments
alter publication supabase_realtime add table public.appointments;
