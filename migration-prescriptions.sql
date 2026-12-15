create table if not exists public.prescriptions (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  appointment_id text,
  doctor_name text default '',
  diagnosis text default '',
  notes text default '',
  items jsonb not null default '[]'::jsonb,
  created_by text default '',
  created_at timestamptz not null default now()
);
create index if not exists prescriptions_patient_idx on public.prescriptions (patient_id, created_at desc);
alter table public.prescriptions enable row level security;
drop policy if exists prescriptions_select on public.prescriptions;
create policy prescriptions_select on public.prescriptions for select to authenticated
  using (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager')));
drop policy if exists prescriptions_write on public.prescriptions;
create policy prescriptions_write on public.prescriptions for insert to authenticated with check (
  exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager'))
);
drop policy if exists prescriptions_update on public.prescriptions;
create policy prescriptions_update on public.prescriptions for update to authenticated
  using (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager')))
  with check (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager')));
grant select, insert, update on public.prescriptions to authenticated;
