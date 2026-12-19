-- migration-dental-chart.sql — مخطط الأسنان (نسخة ١)
-- مشروع الاختبار بس: gyifkdpizefbsxkvazyh  ·  متتشغلش على الإنتاج
-- السجل بيتراكم: كل تغيير على سن = صف جديد. مفيش UPDATE ولا DELETE (مفيش grants ليهم)
-- فتاريخ السن مايتمسحش، والحالة الحالية = آخر صف لكل سن.

create table if not exists public.tooth_chart (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  tooth_number integer not null check (tooth_number between 11 and 85),
  dentition text not null default 'permanent' check (dentition in ('permanent','primary')),
  condition text not null default 'سليم',
  note text not null default '',
  changed_by text not null default '',
  changed_by_name text not null default '',
  changed_at timestamptz not null default now()
);

create index if not exists tooth_chart_patient_idx on public.tooth_chart (patient_id, changed_at desc);
create index if not exists tooth_chart_tooth_idx on public.tooth_chart (patient_id, tooth_number, changed_at desc);

alter table public.tooth_chart enable row level security;

-- قراءة: أي موظف مسجل (الاستقبال يشوف المخطط)
drop policy if exists tooth_chart_select on public.tooth_chart;
create policy tooth_chart_select on public.tooth_chart for select to authenticated
  using (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email')));

-- كتابة: الدكتور والمدير بس
drop policy if exists tooth_chart_insert on public.tooth_chart;
create policy tooth_chart_insert on public.tooth_chart for insert to authenticated
  with check (exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.role in ('doctor','manager')));

grant select, insert on public.tooth_chart to authenticated;
