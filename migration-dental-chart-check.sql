-- فحص قبل/بعد — بيتشغل في SQL Editor
select 'tooth_chart موجود؟' as بند,
       (select count(*) from information_schema.tables where table_schema='public' and table_name='tooth_chart') as القيمة;
select 'عدد الصفوف' as بند, count(*) as القيمة from public.tooth_chart;
select 'السياسات' as بند, count(*) as القيمة from pg_policies where schemaname='public' and tablename='tooth_chart';
select policyname, cmd, roles::text from pg_policies where schemaname='public' and tablename='tooth_chart';
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema='public' and table_name='tooth_chart' order by grantee, privilege_type;
