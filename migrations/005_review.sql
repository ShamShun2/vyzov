-- «Вызов», шаг 5: лазейки, найденные при проверке кода.
-- 1) Нельзя вписать себя в чужой вызов сразу со счётом: сам себя добавляет только автор,
--    остальных добавляет автор как «приглашён» со счётом 0.
drop policy if exists "members insert" on public.challenge_members;
create policy "members insert" on public.challenge_members for insert to authenticated
  with check (public.is_creator(challenge_id) and (user_id = auth.uid() or (status = 'invited' and score = 0)));

create or replace function public.members_insert_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.score := 0; new.verified := false;
  if new.user_id = auth.uid() then new.status := 'joined'; else new.status := 'invited'; end if;
  return new;
end $$;
drop trigger if exists members_insert_check on public.challenge_members;
create trigger members_insert_check before insert on public.challenge_members for each row execute function public.members_insert_check();

-- 2) Время вызова задаёт сервер: быстрый вызов создаётся без старта, вызов на срок начинается «сейчас»
--    и длится не больше 31 дня. Потом автор может только отменить вызов, а старт ставит start_challenge.
create or replace function public.challenges_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare len interval;
begin
  if tg_op = 'INSERT' then
    new.cancelled := false; new.created_at := now();
    if new.kind = 'quick' then
      new.starts_at := null; new.ends_at := null; new.minutes := least(greatest(coalesce(new.minutes, 10), 1), 60);
    else
      len := coalesce(new.ends_at - new.starts_at, interval '7 days');
      if len < interval '1 hour' then len := interval '1 hour'; end if;
      if len > interval '31 days' then len := interval '31 days'; end if;
      new.starts_at := now(); new.ends_at := now() + len; new.minutes := null;
    end if;
    return new;
  end if;
  -- изменение: менять можно только «отменён» (и только на «да») и старт быстрого вызова через start_challenge
  new.id := old.id; new.creator := old.creator; new.kind := old.kind; new.ex := old.ex; new.ex_name := old.ex_name;
  new.type := old.type; new.minutes := old.minutes; new.created_at := old.created_at;
  new.cancelled := old.cancelled or new.cancelled;
  if not (old.kind = 'quick' and old.starts_at is null and new.starts_at is not null
          and new.starts_at between now() and now() + interval '10 seconds'
          and new.ends_at = new.starts_at + make_interval(mins => coalesce(old.minutes, 10))) then
    new.starts_at := old.starts_at; new.ends_at := old.ends_at;
  end if;
  return new;
end $$;
drop trigger if exists challenges_check on public.challenges;
create trigger challenges_check before insert or update on public.challenges for each row execute function public.challenges_check();

-- 3) Дату подхода нельзя поставить задним числом больше чем на 2 дня или в будущее.
--    Итог быстрого вызова записывается временем конца вызова.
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
  new.flag := null; new.created_at := now();
  if new.ch_id is not null then
    select cm.score, cm.verified, c.ends_at, c.kind into m
      from challenge_members cm join challenges c on c.id = cm.challenge_id
     where cm.challenge_id = new.ch_id and cm.user_id = new.user_id and cm.status = 'joined';
    if not found or m.kind <> 'quick' or m.ends_at is null or now() < m.ends_at or new.type <> 'reps' or new.reps <> m.score then
      raise exception 'Результат вызова не совпадает со счётом';
    end if;
    new.verified := m.verified; new.at := m.ends_at;
    return new;
  end if;
  new.verified := false;
  if new.at is null or new.at > now() + interval '5 minutes' then new.at := now(); end if;
  if new.at < now() - interval '2 days' then raise exception 'Задним числом можно записать только последние 2 дня'; end if;
  select max(public.entry_value(type, reps, kg, sec, km)), count(*) into best, cnt
    from entries where user_id = new.user_id and ex = new.ex and ch_id is null;
  if cnt >= 3 and best > 0 and public.entry_value(new.type, new.reps, new.kg, new.sec, new.km) > best * 1.5 + 3 then
    new.flag := 'jump';
  end if;
  return new;
end $$;

-- 4) В вызов на срок идут только подходы, записанные до его конца.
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
                       and e.at >= c.starts_at and e.at <= c.ends_at and e.created_at <= c.ends_at + interval '5 minutes'
                       and public.entry_ok(e.id, e.flag)
   where m.challenge_id = cid and m.status = 'joined' and (public.is_member(cid) or public.is_creator(cid))
   group by m.user_id, c.type;
$$;

revoke execute on function public.members_insert_check(), public.challenges_check(), public.entries_check() from public, anon, authenticated;
revoke execute on function public.challenge_scores(uuid) from public, anon;
grant execute on function public.challenge_scores(uuid) to authenticated;
