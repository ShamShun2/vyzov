-- «Вызов»: таблицы и правила доступа для Supabase.
-- Как запустить: Supabase → SQL Editor → New query → вставить весь этот текст → Run.
-- Можно запускать повторно: ничего не сломается и данные не пропадут.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nick text not null unique check (nick ~ '^[a-z0-9_]{3,20}$'),
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  at timestamptz not null default now(),
  ex text not null check (char_length(ex) between 1 and 60),
  ex_name text not null check (char_length(ex_name) between 1 and 60),
  type text not null check (type in ('reps','weight','time','distance')),
  reps int check (reps between 0 and 100000),
  kg numeric(6,2) check (kg between 0 and 2000),
  sec int check (sec between 0 and 864000),
  km numeric(7,3) check (km between 0 and 10000),
  created_at timestamptz not null default now()
);
alter table public.entries add column if not exists pr boolean not null default false;
create index if not exists entries_user_at on public.entries (user_id, at desc);

create table if not exists public.friends (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('quick','period')),
  ex text not null check (char_length(ex) between 1 and 60),
  ex_name text not null check (char_length(ex_name) between 1 and 60),
  type text not null check (type in ('reps','weight','time','distance')),
  minutes int check (minutes between 1 and 60),
  starts_at timestamptz,
  ends_at timestamptz,
  cancelled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.challenge_members (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited','joined','declined')),
  score numeric not null default 0 check (score between 0 and 10000000),
  updated_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists challenge_members_user on public.challenge_members (user_id);

-- Вспомогательные проверки (работают в обход правил, чтобы правила не ссылались сами на себя).
create or replace function public.is_friend(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friends where user_id = auth.uid() and friend_id = uid);
$$;

create or replace function public.is_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenge_members where challenge_id = cid and user_id = auth.uid());
$$;

create or replace function public.is_creator(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenges where id = cid and creator = auth.uid());
$$;

-- Свободен ли ник (можно спросить до регистрации).
create or replace function public.nick_free(n text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from profiles where nick = lower(n));
$$;
grant execute on function public.nick_free(text) to anon, authenticated;

-- Время сервера: чтобы таймер вызова шёл одинаково на всех телефонах.
create or replace function public.server_now() returns timestamptz
language sql stable as $$ select now(); $$;
grant execute on function public.server_now() to anon, authenticated;

-- Старт быстрого вызова: через 5 секунд по часам сервера. Нажать может только автор.
create or replace function public.start_challenge(cid uuid) returns public.challenges
language plpgsql security definer set search_path = public as $$
declare c challenges;
begin
  update challenges
     set starts_at = now() + interval '5 seconds',
         ends_at = now() + interval '5 seconds' + make_interval(mins => coalesce(minutes, 10))
   where id = cid and creator = auth.uid() and kind = 'quick' and starts_at is null and not cancelled
  returning * into c;
  if c.id is null then
    select * into c from challenges where id = cid and (creator = auth.uid() or public.is_member(id));
  end if;
  return c;
end $$;
grant execute on function public.start_challenge(uuid) to authenticated;

-- Профиль создаётся сам при регистрации из ника и имени.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nick, name)
  values (new.id,
          lower(new.raw_user_meta_data->>'nick'),
          coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Спортсмен'));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.entries enable row level security;
alter table public.friends enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_members enable row level security;

drop policy if exists "profiles read" on public.profiles;
drop policy if exists "profiles update own" on public.profiles;
drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated using (true);
create policy "profiles insert own" on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "entries read" on public.entries;
drop policy if exists "entries insert" on public.entries;
drop policy if exists "entries update" on public.entries;
drop policy if exists "entries delete" on public.entries;
create policy "entries read" on public.entries for select to authenticated
  using (user_id = auth.uid() or public.is_friend(user_id));
create policy "entries insert" on public.entries for insert to authenticated
  with check (user_id = auth.uid());
create policy "entries update" on public.entries for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "entries delete" on public.entries for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "friends read" on public.friends;
drop policy if exists "friends insert" on public.friends;
drop policy if exists "friends delete" on public.friends;
create policy "friends read" on public.friends for select to authenticated
  using (user_id = auth.uid() or friend_id = auth.uid());
create policy "friends insert" on public.friends for insert to authenticated
  with check (user_id = auth.uid() or friend_id = auth.uid());
create policy "friends delete" on public.friends for delete to authenticated
  using (user_id = auth.uid() or friend_id = auth.uid());

drop policy if exists "challenges read" on public.challenges;
drop policy if exists "challenges insert" on public.challenges;
drop policy if exists "challenges update" on public.challenges;
create policy "challenges read" on public.challenges for select to authenticated
  using (creator = auth.uid() or public.is_member(id));
create policy "challenges insert" on public.challenges for insert to authenticated
  with check (creator = auth.uid());
create policy "challenges update" on public.challenges for update to authenticated
  using (creator = auth.uid()) with check (creator = auth.uid());

drop policy if exists "members read" on public.challenge_members;
drop policy if exists "members insert" on public.challenge_members;
drop policy if exists "members update" on public.challenge_members;
drop policy if exists "members delete" on public.challenge_members;
create policy "members read" on public.challenge_members for select to authenticated
  using (public.is_member(challenge_id) or public.is_creator(challenge_id));
create policy "members insert" on public.challenge_members for insert to authenticated
  with check (user_id = auth.uid()
              or (public.is_creator(challenge_id) and status = 'invited' and score = 0));
create policy "members update" on public.challenge_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "members delete" on public.challenge_members for delete to authenticated
  using (user_id = auth.uid() or public.is_creator(challenge_id));

-- Права для входа через приложение. В новых проектах Supabase их нет по умолчанию,
-- а доступ к строкам всё равно ограничивают правила выше.
grant select, insert, update, delete on public.profiles, public.entries, public.friends, public.challenges, public.challenge_members to authenticated;
revoke truncate on public.profiles, public.entries, public.friends, public.challenges, public.challenge_members from anon, authenticated;
grant execute on function public.is_friend(uuid), public.is_member(uuid), public.is_creator(uuid), public.start_challenge(uuid), public.server_now(), public.nick_free(text) to authenticated;
grant execute on function public.nick_free(text), public.server_now() to anon;
