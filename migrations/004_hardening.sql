-- Закрыть служебные функции от гостей без входа (по советам проверки безопасности Supabase).
revoke execute on function public.can_see_entry(uuid), public.can_vote(uuid), public.challenge_scores(uuid), public.entry_ok(uuid, text),
  public.league(timestamptz, int), public.social_days(int, int), public.is_friend(uuid), public.is_member(uuid), public.is_creator(uuid),
  public.start_challenge(uuid), public.handle_new_user() from public, anon;
alter function public.entry_value(text, int, numeric, int, numeric) set search_path = public;
