-- migration-treatment-plan.sql — خطة العلاج (نسخة ١)
-- مشروع الاختبار بس: gyifkdpizefbsxkvazyh  ·  متتشغلش على الإنتاج
create table if not exists public.treatment_plan_items (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  tooth_number integer,
  procedure text not null default '',
  price numeric not null default 0,
  status text not null default 'suggested' check (status in ('suggested','pending','done','cancelled')),
  appointment_id text,
  invoice_id text,
  note text not null default '',
  created_by text not null default '',
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tpi_patient_idx on public.treatment_plan_items (patient_id, created_at desc);
create index if not exists tpi_invoice_idx on public.treatment_plan_items (invoice_id);

alter table public.treatment_plan_items enable row level security;

-- قراءة: كل الموظفين (الاستقبال يشوف الخطة)
drop policy if exists tpi_select on public.treatment_plan_items;
create policy tpi_select on public.treatment_plan_items for select to authenticated
  using (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email')));

-- كتابة/تعديل: الدكتور والمدير
drop policy if exists tpi_insert on public.treatment_plan_items;
create policy tpi_insert on public.treatment_plan_items for insert to authenticated
  with check (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager')));

drop policy if exists tpi_update on public.treatment_plan_items;
create policy tpi_update on public.treatment_plan_items for update to authenticated
  using (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager')))
  with check (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager')));

drop policy if exists tpi_delete on public.treatment_plan_items;
create policy tpi_delete on public.treatment_plan_items for delete to authenticated
  using (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager')));

grant select, insert, update, delete on public.treatment_plan_items to authenticated;
revoke truncate, references, trigger on public.treatment_plan_items from authenticated, anon;
revoke all on public.treatment_plan_items from anon;
