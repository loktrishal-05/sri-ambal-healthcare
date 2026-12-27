-- Checks that anonymous visitors can ONLY insert bookings and contact messages.
-- Run each part separately in Supabase > SQL Editor.

-- PART 1 (read-only): every row should say PASS.
with t(name) as (values ('appointments'), ('contact_messages'))
select name as table_name, 'row level security is on' as check,
       case when c.relrowsecurity then 'PASS' else 'FAIL' end as result
from t join pg_class c on c.oid = ('public.' || name)::regclass
union all
select name, 'anon ' || case when p = 'INSERT' then 'can ' else 'cannot ' end || p,
       case when has_table_privilege('anon', 'public.' || name, p) = (p = 'INSERT') then 'PASS' else 'FAIL' end
from t cross join unnest(array['INSERT', 'SELECT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
union all
select tablename, 'policy "' || policyname || '" gives anon ' || cmd,
       case when cmd = 'INSERT' then 'PASS' else 'FAIL' end
from pg_policies
where schemaname = 'public' and tablename in ('appointments', 'contact_messages')
  and roles && array['anon', 'public']::name[]
order by 1, 2;
-- A "cannot SELECT/UPDATE/DELETE" FAIL with RLS on and no matching policy is not a leak today
-- (RLS still hides the rows), but PART 3 removes the spare privilege.

-- PART 2 (real attempt as anon). It ALWAYS ends in an error on purpose: the error text is the
-- report, and it rolls everything back, so no test row is kept.
do $$
declare report text := ''; n int; ok boolean;
begin
  set local role anon;
  begin
    insert into public.appointments (booking_ref, patient_name, phone, speciality, status)
    values ('RLS-TEST', 'RLS TEST', '0000000000', 'Test', 'pending');
    ok := true;
  exception when others then ok := false; report := report || ' [' || sqlerrm || ']';
  end;
  report := report || ' insert=' || case when ok then 'PASS' else 'FAIL' end;
  begin
    select count(*) into n from public.appointments;
  exception when insufficient_privilege then n := 0;
  end;
  report := report || ' read=' || case when n = 0 then 'PASS' else 'FAIL' end;
  begin
    update public.appointments set status = 'x' where booking_ref = 'RLS-TEST';
    get diagnostics n = row_count;
  exception when insufficient_privilege then n := 0;
  end;
  report := report || ' update=' || case when n = 0 then 'PASS' else 'FAIL' end;
  begin
    delete from public.appointments where booking_ref = 'RLS-TEST';
    get diagnostics n = row_count;
  exception when insufficient_privilege then n := 0;
  end;
  report := report || ' delete=' || case when n = 0 then 'PASS' else 'FAIL' end;
  raise exception 'RLS REPORT (rolled back):%', report;
end $$;

-- PART 3 (changes permissions): run only if something above says FAIL.
-- It drops existing policies that apply to anon/public on these two tables. If staff rely on one of
-- them, recreate it "to authenticated" first.
/*
begin;
do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public' and tablename in ('appointments', 'contact_messages')
             and roles && array['anon', 'public']::name[]
  loop execute format('drop policy %I on public.%I', p.policyname, p.tablename); end loop;
end $$;
alter table public.appointments enable row level security;
alter table public.contact_messages enable row level security;
revoke all on public.appointments, public.contact_messages from anon, public;
grant insert on public.appointments, public.contact_messages to anon;
create policy anon_insert_only on public.appointments for insert to anon with check (status = 'pending');
create policy anon_insert_only on public.contact_messages for insert to anon with check (true);
commit;
*/
