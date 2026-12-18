-- «Вызов», шаг 2: лига, серии, легенды, команды, проверка честности, уведомления.
-- Запускать после 001_setup.sql. Можно запускать повторно.

-- Записи: пометка «подозрительный скачок», подтверждение камерой и связь с быстрым вызовом.
alter table public.entries add column if not exists flag text check (flag in ('jump'));
alter table public.entries add column if not exists verified boolean not null default false;
alter table public.entries add column if not exists ch_id uuid references public.challenges(id) on delete set null;
create unique index if not exists entries_one_per_challenge on public.entries (user_id, ch_id) where ch_id is not null;

-- Участники вызова: команда (1 или 2) и подсчёт камерой.
alter table public.challenge_members add column if not exists team smallint check (team in (1, 2));
alter table public.challenge_members add column if not exists verified boolean not null default false;

-- Голоса друзей под записью: +1 «Подтверждаю», −1 «Сомневаюсь».
create table if not exists public.entry_votes (
  entry_id uuid not null references public.entries(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (entry_id, user_id)
);

-- Подписки на уведомления (читает только сервер).
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
-- Ключи для уведомлений: создаёт и читает только серверная функция.
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null
);

-- Величина записи для сравнения с рекордом.
create or replace function public.entry_value(t text, reps int, kg numeric, sec int, km numeric) returns numeric
language sql immutable as $$
  select case t when 'reps' then reps::numeric
                when 'weight' then kg * (1 + coalesce(reps, 1) / 30.0)
                when 'time' then sec::numeric
                else km end;
$$;

-- Засчитывается ли запись: без пометок и сомнений, или подтверждений больше, чем сомнений.
create or replace function public.entry_ok(eid uuid, eflag text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(vote) from entry_votes where entry_id = eid), 0) > 0
      or (eflag is null and not exists (select 1 from entry_votes where entry_id = eid and vote < 0));
$$;

-- Проверка записи на сервере: пределы, частота, резкий скачок, результат быстрого вызова.
create or replace function public.entries_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare best numeric; cnt int; recent int; m record;
begin
  if new.user_id is distinct from auth.uid() then raise exception 'Чужая запись'; end if;
  if (new.type = 'reps' and coalesce(new.reps, 0) > case when new.ch_id is null then 500 else 1500 end) or (new.type = 'weight' and (coalesce(new.kg, 0) > 500 or coalesce(new.reps, 0) > 100))
     or (new.type = 'time' and coalesce(new.sec, 0) > 21600) or (new.type = 'distance' and coalesce(new.km, 0) > 200) then
    raise exception 'Слишком большое число для одного подхода';
  end if;
  select count(*) into recent from entries where user_id = new.user_id and created_at > now() - interval '10 minutes';
  if recent >= 60 then raise exception 'Слишком много записей подряд, подождите немного'; end if;
  new.flag := null;
  if new.ch_id is not null then
    -- Результат быстрого вызова принимается, только если он совпадает со счётом на сервере.
    select cm.score, cm.verified, c.ends_at, c.kind into m
      from challenge_members cm join challenges c on c.id = cm.challenge_id
     where cm.challenge_id = new.ch_id and cm.user_id = new.user_id and cm.status = 'joined';
    if not found or m.kind <> 'quick' or m.ends_at is null or now() < m.ends_at or new.type <> 'reps' or new.reps <> m.score then
      raise exception 'Результат вызова не совпадает со счётом';
    end if;
    new.verified := m.verified;
    return new;
  end if;
  new.verified := false;
  select max(public.entry_value(type, reps, kg, sec, km)), count(*) into best, cnt
    from entries where user_id = new.user_id and ex = new.ex and ch_id is null;
  if cnt >= 3 and best > 0 and public.entry_value(new.type, new.reps, new.kg, new.sec, new.km) > best * 1.5 + 3 then
    new.flag := 'jump';
  end if;
  return new;
end $$;
drop trigger if exists entries_check on public.entries;
create trigger entries_check before insert on public.entries for each row execute function public.entries_check();
drop policy if exists "entries update" on public.entries;

-- Счёт в вызове: в быстром не больше 1,5 повтора в секунду и только во время вызова,
-- в вызове на срок счёт считает сервер из дневника, поэтому вручную он не меняется.
create or replace function public.members_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare c challenges; lim numeric;
begin
  if new.score is distinct from old.score then
    select * into c from challenges where id = new.challenge_id;
    if c.kind = 'period' or c.starts_at is null or now() < c.starts_at - interval '2 seconds'
       or now() > c.ends_at + interval '30 seconds' or new.status <> 'joined' then
      new.score := old.score;
    else
      lim := floor(extract(epoch from (least(now(), c.ends_at) - c.starts_at)) * 1.5) + 5;
      if new.score > lim then new.score := greatest(old.score, lim); end if;
    end if;
  end if;
  if new.verified and not old.verified and old.score > 0 then
    new.verified := false; -- камеру можно включить только до первого повтора
  end if;
  new.team := old.team;
  return new;
end $$;
drop trigger if exists members_check on public.challenge_members;
create trigger members_check before update on public.challenge_members for each row execute function public.members_check();

-- Счёт вызова на срок, посчитанный сервером из засчитанных записей.
create or replace function public.challenge_scores(cid uuid) returns table(user_id uuid, score numeric)
language sql stable security definer set search_path = public as $$
  select m.user_id,
         case c.type when 'weight' then coalesce(max(e.kg), 0)
                     when 'reps' then coalesce(sum(e.reps), 0)
                     when 'time' then coalesce(sum(e.sec), 0)
                     else round(coalesce(sum(e.km), 0), 2) end
    from challenge_members m
    join challenges c on c.id = m.challenge_id
    left join entries e on e.user_id = m.user_id and e.ex = c.ex and e.ch_id is null
                       and e.at >= c.starts_at and e.at <= c.ends_at and public.entry_ok(e.id, e.flag)
   where m.challenge_id = cid and m.status = 'joined' and (public.is_member(cid) or public.is_creator(cid))
   group by m.user_id, c.type;
$$;

-- Недельная лига: вы и ваши друзья. Подход на уровне своего рекорда = 10 очков,
-- новый рекорд до 15, слабый подход от 1. В день не больше 100 очков.
create or replace function public.league(week_start timestamptz, tz_min int default 300)
returns table(user_id uuid, points int, sets int, days int)
language sql stable security definer set search_path = public as $$
  with people as (
    select auth.uid() as id union select friend_id from friends where user_id = auth.uid()
  ), ok as (
    select e.user_id, e.ex, e.at, e.id, public.entry_value(e.type, e.reps, e.kg, e.sec, e.km) as v
      from entries e join people p on p.id = e.user_id
     where e.ch_id is null and e.at < week_start + interval '7 days' and public.entry_ok(e.id, e.flag)
  ), scored as (
    select user_id, at, v, max(v) over (partition by user_id, ex order by at, id rows between unbounded preceding and 1 preceding) as best from ok
  ), wk as (
    select user_id, ((at at time zone 'UTC') + make_interval(mins => tz_min))::date as d,
           case when best is null or best <= 0 then 10 else least(15, greatest(1, round(10 * v / best))) end as pts
      from scored where at >= week_start
  ), daily as (
    select user_id, d, least(100, sum(pts)) as p, count(*) as n from wk group by user_id, d
  )
  select p.id, coalesce(sum(daily.p), 0)::int, coalesce(sum(daily.n), 0)::int, count(daily.d)::int
    from people p left join daily on daily.user_id = p.id group by p.id;
$$;

-- Дни с тренировками за последние дни: для серий и титула «Легенда».
create or replace function public.social_days(tz_min int default 300, since_days int default 120)
returns table(user_id uuid, ex text, ex_name text, d date)
language sql stable security definer set search_path = public as $$
  select distinct e.user_id, e.ex, e.ex_name, ((e.at at time zone 'UTC') + make_interval(mins => tz_min))::date
    from entries e
   where e.at > now() - make_interval(days => since_days)
     and (e.user_id = auth.uid() or e.user_id in (select friend_id from friends where user_id = auth.uid()))
     and public.entry_ok(e.id, e.flag);
$$;

-- Голоса и счёт голосов, видимые тем, кто видит запись.
create or replace function public.can_see_entry(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from entries e where e.id = eid and (e.user_id = auth.uid() or public.is_friend(e.user_id)));
$$;
create or replace function public.can_vote(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from entries e where e.id = eid and e.user_id <> auth.uid() and public.is_friend(e.user_id));
$$;

alter table public.entry_votes enable row level security;
alter table public.push_subs enable row level security;
alter table public.push_keys enable row level security;

drop policy if exists "votes read" on public.entry_votes;
drop policy if exists "votes insert" on public.entry_votes;
drop policy if exists "votes update" on public.entry_votes;
drop policy if exists "votes delete" on public.entry_votes;
create policy "votes read" on public.entry_votes for select to authenticated using (public.can_see_entry(entry_id));
create policy "votes insert" on public.entry_votes for insert to authenticated with check (user_id = auth.uid() and public.can_vote(entry_id));
create policy "votes update" on public.entry_votes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_vote(entry_id));
create policy "votes delete" on public.entry_votes for delete to authenticated using (user_id = auth.uid());

drop policy if exists "push insert" on public.push_subs;
drop policy if exists "push delete" on public.push_subs;
create policy "push insert" on public.push_subs for insert to authenticated with check (user_id = auth.uid());
create policy "push delete" on public.push_subs for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.entry_votes to authenticated;
grant insert, delete on public.push_subs to authenticated;
revoke all on public.push_keys from anon, authenticated;
revoke truncate on public.entry_votes, public.push_subs from anon, authenticated;
grant execute on function public.entry_ok(uuid, text), public.challenge_scores(uuid), public.league(timestamptz, int),
  public.social_days(int, int), public.can_see_entry(uuid), public.can_vote(uuid),
  public.entry_value(text, int, numeric, int, numeric) to authenticated;
revoke execute on function public.entries_check(), public.members_check() from anon, authenticated, public;
