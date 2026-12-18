-- Права для серверной функции уведомлений (в новых проектах Supabase их нет по умолчанию).
do $$ begin if exists (select 1 from pg_roles where rolname = $q$service_role$q$) then grant select, insert, update, delete on public.push_keys, public.push_subs to service_role; grant select on public.challenges, public.challenge_members, public.profiles to service_role; end if; end $$;
