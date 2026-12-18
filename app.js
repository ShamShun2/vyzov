/* «Вызов»: дневник тренировок и соревнования с друзьями.
   Разделы файла:
   1. Помощники (форматы, даты, экранирование)
   2. Упражнения
   3. Данные: демо-режим (на телефоне) и общая база Supabase
   4. Состояние и загрузка
   5. Экраны: вход, дневник, друзья, вызовы, профиль
   6. Шторки: запись подхода, новый вызов
   7. Действия, опрос базы, запуск */
'use strict';

/* ---------- 1. Помощники ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function plural(n, f) { n = Math.abs(Math.round(n)) % 100; const a = n % 10; if (n > 10 && n < 20) return f[2]; if (a > 1 && a < 5) return f[1]; if (a === 1) return f[0]; return f[2]; }
const num = n => (Math.round((+n || 0) * 100) / 100).toLocaleString('ru-RU');
function mmss(s) { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; }
const raz = n => `${num(n)} ${plural(n, ['раз', 'раза', 'раз'])}`;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36));
let skew = 0; // разница часов телефона и сервера
const now = () => Date.now() + skew;
const ts = d => new Date(d).getTime();
function dayKey(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
function dayLabel(k) {
  const t = dayKey(now()), y = dayKey(now() - 864e5);
  if (k === t) return 'Сегодня'; if (k === y) return 'Вчера';
  const [Y, M, D] = k.split('-').map(Number); const d = new Date(Y, M - 1, D);
  return `${D} ${MONTHS[M - 1]}, ${WD[d.getDay()]}`;
}
function ago(d) {
  const m = Math.round((now() - ts(d)) / 6e4);
  if (m < 1) return 'только что'; if (m < 60) return `${m} мин назад`;
  const h = Math.round(m / 60); if (h < 24) return `${h} ч назад`;
  return dayLabel(dayKey(d)).toLowerCase();
}
function left(ms) {
  if (ms <= 0) return 'закончился';
  const m = Math.ceil(ms / 6e4); if (m < 60) return `осталось ${m} мин`;
  const h = Math.round(m / 60); if (h < 48) return `осталось ${h} ${plural(h, ['час', 'часа', 'часов'])}`;
  const d = Math.round(h / 24); return `осталось ${d} ${plural(d, ['день', 'дня', 'дней'])}`;
}
const COLORS = ['#ff6a1a', '#3b82f6', '#10b981', '#a855f7', '#ef4444', '#f59e0b', '#0ea5e9', '#ec4899'];
function av(p, cls = '') {
  const name = p?.name || '?'; let h = 0; for (const c of (p?.id || name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="av ${cls}" style="background:${COLORS[h % COLORS.length]}" aria-hidden="true">${esc(name.trim().charAt(0).toUpperCase())}</span>`;
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return store.mem[k] ?? d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { store.mem[k] = v; } },
  del(k) { try { localStorage.removeItem(k); } catch { delete store.mem[k]; } },
  mem: {}
};

/* ---------- 2. Упражнения ---------- */
// type: reps — повторы, weight — вес × повторы, time — время, distance — километры (и время по желанию)
const EXERCISES = [
  { id: 'pushups', name: 'Отжимания', type: 'reps', g: 'Без железа' },
  { id: 'pullups', name: 'Подтягивания', type: 'reps', g: 'Без железа' },
  { id: 'squats', name: 'Приседания', type: 'reps', g: 'Без железа' },
  { id: 'abs', name: 'Пресс', type: 'reps', g: 'Без железа' },
  { id: 'dips', name: 'Брусья', type: 'reps', g: 'Без железа' },
  { id: 'burpees', name: 'Берпи', type: 'reps', g: 'Без железа' },
  { id: 'jumprope', name: 'Скакалка', type: 'reps', g: 'Без железа' },
  { id: 'plank', name: 'Планка', type: 'time', g: 'Без железа' },
  { id: 'run', name: 'Бег', type: 'distance', g: 'Без железа' },
  { id: 'bench', name: 'Жим лёжа', type: 'weight', g: 'Зал' },
  { id: 'bsquat', name: 'Присед со штангой', type: 'weight', g: 'Зал' },
  { id: 'deadlift', name: 'Становая тяга', type: 'weight', g: 'Зал' },
  { id: 'ohp', name: 'Жим стоя', type: 'weight', g: 'Зал' },
  { id: 'curl', name: 'Бицепс', type: 'weight', g: 'Зал' },
  { id: 'row', name: 'Тяга в наклоне', type: 'weight', g: 'Зал' }
];
const TYPE_NAMES = { reps: 'Повторы', weight: 'Вес и повторы', time: 'Время', distance: 'Километры' };
function allExercises() {
  const list = EXERCISES.map(e => ({ ...e }));
  const seen = new Set(list.map(e => e.id));
  const add = (id, name, type) => { if (!seen.has(id)) { seen.add(id); list.push({ id, name, type, g: 'Мои' }); } };
  for (const c of store.get(customKey(), [])) add(c.id, c.name, c.type);
  for (const e of S.entries) add(e.ex, e.ex_name, e.type);
  for (const c of S.challenges) add(c.ex, c.ex_name, c.type);
  return list;
}
const customKey = () => 'vyzov-custom-' + (S.me?.id || 'x');
function exById(id) { return allExercises().find(e => e.id === id); }

function bestVal(e) {
  if (e.type === 'reps') return +e.reps || 0;
  if (e.type === 'weight') return (+e.kg || 0) * 1000 + (+e.reps || 0);
  if (e.type === 'time') return +e.sec || 0;
  return +e.km || 0;
}
function fmtSet(e) {
  if (e.type === 'reps') return raz(e.reps);
  if (e.type === 'weight') return `${num(e.kg)} кг × ${e.reps}`;
  if (e.type === 'time') return mmss(e.sec);
  return `${num(e.km)} км` + (e.sec ? ` за ${mmss(e.sec)}` : '');
}
function scoreOf(type, list) {
  if (type === 'weight') return list.reduce((m, e) => Math.max(m, +e.kg || 0), 0);
  if (type === 'reps') return list.reduce((s, e) => s + (+e.reps || 0), 0);
  if (type === 'time') return list.reduce((s, e) => s + (+e.sec || 0), 0);
  return Math.round(list.reduce((s, e) => s + (+e.km || 0), 0) * 100) / 100;
}
function fmtScore(type, v) {
  if (type === 'reps') return raz(v);
  if (type === 'weight') return `${num(v)} кг`;
  if (type === 'time') return mmss(v);
  return `${num(v)} км`;
}
const RULES = {
  reps: 'Побеждает тот, кто сделает больше повторов за всё время вызова.',
  weight: 'Побеждает тот, кто поднимет самый большой вес в одном подходе.',
  time: 'Побеждает тот, у кого больше общее время.',
  distance: 'Побеждает тот, кто пробежит больше километров.'
};
function bests(entries) {
  const b = {};
  for (const e of entries) if (!b[e.ex] || bestVal(e) > bestVal(b[e.ex])) b[e.ex] = e;
  return b;
}

/* ---------- 3. Данные ---------- */
// Оба варианта отдают одно и то же: профиль, записи, друзей, вызовы.

// 3a. Демо: всё хранится только на этом телефоне, друзья выдуманные и «тренируются» сами.
function demoApi() {
  const KEY = 'vyzov-demo-v1';
  const ME = { id: 'me', nick: 'ya', name: 'Вы' };
  const BOTS = [
    { id: 'bot-gafar', nick: 'gafar', name: 'Гафар', pace: 1.15 },
    { id: 'bot-timur', nick: 'timur', name: 'Тимур', pace: 0.9 },
    { id: 'bot-dana', nick: 'dana', name: 'Дана', pace: 0.75 }
  ];
  let rnd = 7; const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  function seed() {
    const d = { entries: [], challenges: [], members: [], friends: ['bot-gafar', 'bot-timur'], profiles: [ME, ...BOTS] };
    const day = 864e5, t0 = Date.now();
    const plan = [['pushups', 'Отжимания', 'reps'], ['pullups', 'Подтягивания', 'reps'], ['squats', 'Приседания', 'reps'], ['bench', 'Жим лёжа', 'weight'], ['run', 'Бег', 'distance'], ['plank', 'Планка', 'time']];
    const mk = (user, i, ex, pace) => {
      const at = new Date(t0 - i * day - (8 + rand() * 10) * 36e5).toISOString();
      const [id, name, type] = ex; const sets = type === 'run' || type === 'distance' ? 1 : 3;
      for (let s = 0; s < sets; s++) {
        const e = { id: uid(), user_id: user, at, ex: id, ex_name: name, type, pr: false };
        if (type === 'reps') e.reps = Math.round((id === 'pullups' ? 9 : id === 'squats' ? 30 : 24) * pace * (0.8 + rand() * 0.45) * (1 - s * 0.12) + (30 - i) * 0.15);
        if (type === 'weight') { e.kg = Math.round(55 * pace + (30 - i) * 0.4) ; e.reps = 8 - s; }
        if (type === 'distance') { e.km = Math.round((2.5 + rand() * 3) * pace * 10) / 10; e.sec = Math.round(e.km * (330 + rand() * 60)); }
        if (type === 'time') e.sec = Math.round(60 * pace * (1 + rand()));
        d.entries.push(e);
      }
    };
    for (let i = 29; i >= 1; i--) {
      if (i % 2) mk('me', i, plan[i % 4], 1);
      for (const b of BOTS) if (rand() < 0.55) mk(b.id, i, plan[Math.floor(rand() * plan.length)], b.pace);
    }
    markPrs(d.entries);
    // Идущий вызов на неделю и законченный быстрый вызов.
    const c1 = { id: uid(), creator: 'bot-gafar', kind: 'period', ex: 'pullups', ex_name: 'Подтягивания', type: 'reps', minutes: null, starts_at: new Date(t0 - 3 * day).toISOString(), ends_at: new Date(t0 + 4 * day).toISOString(), cancelled: false, created_at: new Date(t0 - 3 * day).toISOString() };
    const c2 = { id: uid(), creator: 'me', kind: 'quick', ex: 'pushups', ex_name: 'Отжимания', type: 'reps', minutes: 10, starts_at: new Date(t0 - 2 * day).toISOString(), ends_at: new Date(t0 - 2 * day + 6e5).toISOString(), cancelled: false, created_at: new Date(t0 - 2 * day).toISOString() };
    d.challenges.push(c1, c2);
    d.members.push(
      { challenge_id: c1.id, user_id: 'bot-gafar', status: 'joined', score: 0 },
      { challenge_id: c1.id, user_id: 'me', status: 'invited', score: 0 },
      { challenge_id: c1.id, user_id: 'bot-timur', status: 'joined', score: 0 },
      { challenge_id: c2.id, user_id: 'me', status: 'joined', score: 58 },
      { challenge_id: c2.id, user_id: 'bot-gafar', status: 'joined', score: 63 });
    return d;
  }
  function markPrs(list) {
    const best = {};
    for (const e of [...list].sort((a, b) => ts(a.at) - ts(b.at))) {
      const k = e.user_id + '|' + e.ex; e.pr = best[k] != null && bestVal(e) > best[k];
      best[k] = Math.max(best[k] ?? -1, bestVal(e));
    }
  }
  let db = store.get(KEY, null) || seed();
  const save = () => store.set(KEY, db);
  save();
  // Выдуманные друзья сами принимают вызов и набирают повторы.
  function tick() {
    const t = Date.now();
    for (const m of db.members) {
      const bot = BOTS.find(b => b.id === m.user_id); if (!bot) continue;
      const c = db.challenges.find(x => x.id === m.challenge_id); if (!c || c.cancelled) continue;
      if (m.status === 'invited' && t - ts(c.created_at) > 2500 + BOTS.indexOf(bot) * 1500) m.status = 'joined';
      if (m.status !== 'joined') continue;
      if (c.kind === 'quick' && c.starts_at) {
        const sec = Math.max(0, Math.min(t, ts(c.ends_at)) - ts(c.starts_at)) / 1000;
        const pace = bot.pace * 0.11; // повторов в секунду
        m.score = Math.max(0, Math.floor(sec * pace + Math.sin(sec / 9) * 2));
      } else if (c.kind === 'period') {
        const list = db.entries.filter(e => e.user_id === bot.id && e.ex === c.ex && ts(e.at) >= ts(c.starts_at) && ts(e.at) <= ts(c.ends_at));
        m.score = scoreOf(c.type, list) + Math.floor(Math.max(0, Math.min(t, ts(c.ends_at)) - ts(c.starts_at)) / 36e5 * bot.pace * 0.4);
      }
    }
    save();
  }
  const prof = id => db.profiles.find(p => p.id === id);
  return {
    mode: 'demo',
    async session() { return ME; },
    async serverNow() { return Date.now(); },
    async myEntries() { return db.entries.filter(e => e.user_id === 'me'); },
    async userEntries(id) { return db.entries.filter(e => e.user_id === id); },
    async addEntry(e) { const row = { ...e, id: uid(), user_id: 'me', at: e.at || new Date().toISOString() }; db.entries.push(row); save(); return row; },
    async deleteEntry(id) { db.entries = db.entries.filter(e => e.id !== id); save(); },
    async friends() { return db.friends.map(prof).filter(Boolean); },
    async profiles(ids) { return ids.map(prof).filter(Boolean); },
    async findNick(n) { return db.profiles.find(p => p.nick === n.toLowerCase()) || null; },
    async addFriend(id) { if (id !== 'me' && !db.friends.includes(id)) db.friends.push(id); save(); },
    async removeFriend(id) { db.friends = db.friends.filter(f => f !== id); save(); },
    async feed(ids) { return db.entries.filter(e => ids.includes(e.user_id)).sort((a, b) => ts(b.at) - ts(a.at)).slice(0, 60); },
    async challenges() {
      tick();
      return db.challenges.filter(c => c.creator === 'me' || db.members.some(m => m.challenge_id === c.id && m.user_id === 'me'))
        .sort((a, b) => ts(b.created_at) - ts(a.created_at))
        .map(c => ({ ...c, challenge_members: db.members.filter(m => m.challenge_id === c.id).map(m => ({ ...m })) }));
    },
    async createChallenge(c, ids) {
      const row = { ...c, id: uid(), creator: 'me', cancelled: false, created_at: new Date().toISOString() };
      db.challenges.push(row);
      db.members.push({ challenge_id: row.id, user_id: 'me', status: 'joined', score: 0 });
      for (const id of ids) db.members.push({ challenge_id: row.id, user_id: id, status: 'invited', score: 0 });
      save(); return row;
    },
    async respond(cid, status) { const m = db.members.find(m => m.challenge_id === cid && m.user_id === 'me'); if (m) m.status = status; save(); },
    async start(cid) {
      const c = db.challenges.find(c => c.id === cid);
      if (c && !c.starts_at) { c.starts_at = new Date(Date.now() + 5000).toISOString(); c.ends_at = new Date(Date.now() + 5000 + (c.minutes || 10) * 6e4).toISOString(); save(); }
    },
    async setScore(cid, score) { const m = db.members.find(m => m.challenge_id === cid && m.user_id === 'me'); if (m) { m.score = score; save(); } },
    async cancel(cid) { const c = db.challenges.find(c => c.id === cid); if (c) c.cancelled = true; save(); },
    async rename(name) { ME.name = name; const p = prof('me'); if (p) p.name = name; save(); },
    async signOut() { store.del(KEY); db = seed(); save(); },
    reset() { store.del(KEY); }
  };
}

// 3b. Общая база Supabase: вход по почте и паролю, друзья видят друг друга.
async function liveApi(cfg) {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const sb = createClient(cfg.supabaseUrl.trim(), cfg.supabaseKey.trim());
  let me = null;
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  async function all(q) { // база отдаёт не больше 1000 строк за раз
    const out = []; for (let i = 0; i < 20; i++) { const part = ok(await q().range(i * 1000, i * 1000 + 999)); out.push(...part); if (part.length < 1000) break; } return out;
  }
  async function loadMe(user) {
    let p = ok(await sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
    if (!p && user.user_metadata?.nick) p = ok(await sb.from('profiles').insert({ id: user.id, nick: String(user.user_metadata.nick).toLowerCase(), name: user.user_metadata.name || 'Спортсмен' }).select().single());
    return (me = p);
  }
  return {
    mode: 'live',
    async session() { const { data } = await sb.auth.getSession(); return data.session ? loadMe(data.session.user) : null; },
    async serverNow() { const t0 = Date.now(); const v = ok(await sb.rpc('server_now')); const t1 = Date.now(); return ts(v) + (Date.now() - (t0 + t1) / 2); },
    async nickFree(n) { return ok(await sb.rpc('nick_free', { n })); },
    async signUp(email, password, nick, name) {
      const data = ok(await sb.auth.signUp({ email, password, options: { data: { nick, name } } }));
      if (!data.session) return null;
      return loadMe(data.user);
    },
    async signIn(email, password) { const data = ok(await sb.auth.signInWithPassword({ email, password })); return loadMe(data.user); },
    async signOut() { await sb.auth.signOut(); me = null; },
    async myEntries() { return all(() => sb.from('entries').select('*').eq('user_id', me.id).order('at', { ascending: false })); },
    async userEntries(id) { return ok(await sb.from('entries').select('*').eq('user_id', id).order('at', { ascending: false }).limit(1000)); },
    async addEntry(e) { return ok(await sb.from('entries').insert(e).select().single()); },
    async deleteEntry(id) { ok(await sb.from('entries').delete().eq('id', id)); },
    async friends() {
      const rows = ok(await sb.from('friends').select('user_id,friend_id').or(`user_id.eq.${me.id},friend_id.eq.${me.id}`));
      const ids = [...new Set(rows.map(r => r.user_id === me.id ? r.friend_id : r.user_id))];
      return ids.length ? ok(await sb.from('profiles').select('*').in('id', ids)) : [];
    },
    async profiles(ids) { return ids.length ? ok(await sb.from('profiles').select('*').in('id', ids)) : []; },
    async findNick(n) { return ok(await sb.from('profiles').select('*').eq('nick', n.toLowerCase()).maybeSingle()); },
    async addFriend(id) {
      ok(await sb.from('friends').upsert([{ user_id: me.id, friend_id: id }, { user_id: id, friend_id: me.id }], { onConflict: 'user_id,friend_id', ignoreDuplicates: true }));
    },
    async removeFriend(id) { ok(await sb.from('friends').delete().or(`and(user_id.eq.${me.id},friend_id.eq.${id}),and(user_id.eq.${id},friend_id.eq.${me.id})`)); },
    async feed(ids) { return ids.length ? ok(await sb.from('entries').select('*').in('user_id', ids).order('at', { ascending: false }).limit(60)) : []; },
    async challenges() { return ok(await sb.from('challenges').select('*, challenge_members(*)').order('created_at', { ascending: false }).limit(60)); },
    async createChallenge(c, ids) {
      const row = ok(await sb.from('challenges').insert(c).select().single());
      ok(await sb.from('challenge_members').insert([{ challenge_id: row.id, user_id: me.id, status: 'joined', score: 0 }, ...ids.map(id => ({ challenge_id: row.id, user_id: id, status: 'invited', score: 0 }))]));
      return row;
    },
    async respond(cid, status) { ok(await sb.from('challenge_members').update({ status, updated_at: new Date().toISOString() }).eq('challenge_id', cid).eq('user_id', me.id)); },
    async start(cid) { ok(await sb.rpc('start_challenge', { cid })); },
    async setScore(cid, score) { ok(await sb.from('challenge_members').update({ score, updated_at: new Date().toISOString() }).eq('challenge_id', cid).eq('user_id', me.id)); },
    async cancel(cid) { ok(await sb.from('challenges').update({ cancelled: true }).eq('id', cid)); },
    async rename(name) { ok(await sb.from('profiles').update({ name }).eq('id', me.id)); me.name = name; }
  };
}

/* ---------- 4. Состояние и загрузка ---------- */
const S = {
  api: null, me: null, entries: [], friends: [], feed: [], challenges: [], profiles: {},
  route: ['diary'], userCache: {}, live: {}, authTab: 'in', authErr: '', busy: false
};
const isDemo = () => S.api?.mode === 'demo';
function remember(list) { for (const p of list) if (p) S.profiles[p.id] = p; }
const P = id => S.profiles[id] || { id, name: '…', nick: '' };

async function loadAll() {
  const [entries, friends] = await Promise.all([S.api.myEntries(), S.api.friends()]);
  S.entries = entries.sort((a, b) => ts(b.at) - ts(a.at));
  S.friends = friends.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  remember([S.me, ...friends]);
  await Promise.all([loadChallenges(), loadFeed()]);
}
async function loadFeed() { S.feed = await S.api.feed(S.friends.map(f => f.id)); }
async function loadChallenges() {
  S.challenges = await S.api.challenges();
  const missing = [...new Set(S.challenges.flatMap(c => [c.creator, ...c.challenge_members.map(m => m.user_id)]))].filter(id => !S.profiles[id]);
  if (missing.length) remember(await S.api.profiles(missing));
  await syncPeriodScores();
  autosaveQuick();
}
const myMember = c => c.challenge_members.find(m => m.user_id === S.me.id);
function phase(c) {
  if (c.cancelled) return 'cancelled';
  if (c.kind === 'quick') {
    if (!c.starts_at) return 'waiting';
    const t = now(); if (t < ts(c.starts_at)) return 'countdown'; if (t < ts(c.ends_at)) return 'live'; return 'done';
  }
  return now() < ts(c.ends_at) ? 'live' : 'done';
}
function periodScore(c) {
  return scoreOf(c.type, S.entries.filter(e => e.ex === c.ex && ts(e.at) >= ts(c.starts_at) && ts(e.at) <= ts(c.ends_at)));
}
// Счёт в вызове на срок считается из своих записей и отправляется в базу.
async function syncPeriodScores() {
  for (const c of S.challenges) {
    if (c.kind !== 'period' || c.cancelled) continue;
    const m = myMember(c); if (!m || m.status !== 'joined') continue;
    if (now() > ts(c.ends_at) + 864e5) continue;
    const s = periodScore(c);
    if (+m.score !== s) { m.score = s; try { await S.api.setScore(c.id, s); } catch (e) { console.warn(e); } }
  }
}
// Итог быстрого вызова сам попадает в дневник.
async function autosaveQuick() {
  for (const c of S.challenges) {
    if (c.kind !== 'quick' || phase(c) !== 'done') continue;
    const m = myMember(c); const k = 'vyzov-saved-' + c.id;
    const score = Math.max(+m?.score || 0, S.live[c.id]?.score || 0);
    if (!m || m.status !== 'joined' || score <= 0 || store.get(k, false)) continue;
    if (now() - ts(c.ends_at) > 7 * 864e5) continue;
    store.set(k, true);
    try { await addEntry({ ex: c.ex, ex_name: c.ex_name, type: 'reps', reps: score, at: c.ends_at }, true); } catch (e) { store.del(k); }
  }
}
async function addEntry(e, quiet) {
  const prev = S.entries.filter(x => x.ex === e.ex);
  const best = prev.reduce((m, x) => Math.max(m, bestVal(x)), -1);
  const isPr = prev.length > 0 && bestVal(e) > best;
  const row = await S.api.addEntry({ ...e, pr: isPr });
  S.entries.unshift(row); S.entries.sort((a, b) => ts(b.at) - ts(a.at));
  if (!quiet) toast(isPr ? `Новый рекорд: ${fmtSet(row)}!` : 'Записано');
  syncPeriodScores();
  return row;
}

/* ---------- 5. Экраны ---------- */
const ICONS = {
  diary: '<path d="M6 3h11a2 2 0 0 1 2 2v15a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M8 8h7M8 12h7M8 16h4"/>',
  friends: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5.5"/>',
  challenges: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
};
const icon = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const TABS = [['diary', 'Дневник'], ['friends', 'Друзья'], ['challenges', 'Вызовы'], ['me', 'Профиль']];

function invites() { return S.challenges.filter(c => !['done', 'cancelled'].includes(phase(c)) && myMember(c)?.status === 'invited'); }
function renderNav() {
  const nav = $('#nav'); if (!S.me) { nav.hidden = true; return; }
  nav.hidden = false;
  const n = invites().length, tab = S.route[0] === 'friend' ? 'friends' : S.route[0] === 'ch' ? 'challenges' : S.route[0];
  nav.innerHTML = TABS.map(([id, label]) => `<button data-act="tab" data-id="${id}" ${tab === id ? 'aria-current="page"' : ''}>${icon(id)}<span>${label}</span>${id === 'challenges' && n ? `<i class="dot">${n}</i>` : ''}</button>`).join('');
}
function render() {
  renderNav();
  const main = $('#main');
  if (!S.me) { main.innerHTML = viewAuth(); return; }
  const [r, id] = S.route;
  main.innerHTML = r === 'friends' ? viewFriends() : r === 'friend' ? viewFriend(id) : r === 'challenges' ? viewChallenges() : r === 'ch' ? viewChallenge(id) : r === 'me' ? viewMe() : viewDiary();
}
function go(...route) { route = route.filter(x => x != null); const same = route.join('/') === S.route.join('/'); S.route = route; if (!same) $('#main').scrollTop = 0; render(); tickTimers(); }
const demoTag = () => isDemo() ? '<span class="demo">Демо: друзья выдуманные, всё хранится на этом телефоне</span>' : '';

// Вход и регистрация (только для общей базы).
function viewAuth() {
  const up = S.authTab === 'up';
  return `<section class="band"><div class="auth"><div class="logo"><i>⚡</i>Вызов</div><div class="kick" style="margin-top:10px">Записывай тренировки и соревнуйся с друзьями</div></div></section>
  <div class="wrap"><form class="auth" id="authForm" autocomplete="on" style="margin-top:20px">
    <div class="seg" role="group"><button type="button" data-act="authTab" data-id="in" aria-pressed="${!up}">Войти</button><button type="button" data-act="authTab" data-id="up" aria-pressed="${up}">Регистрация</button></div>
    ${S.authErr ? `<p class="err">${esc(S.authErr)}</p>` : ''}
    <label class="fld"><span>Почта</span><input class="inp" name="email" type="email" autocomplete="email" required></label>
    <label class="fld"><span>Пароль</span><input class="inp" name="password" type="password" minlength="6" autocomplete="${up ? 'new-password' : 'current-password'}" required>${up ? '<div class="hint">Не короче 6 символов.</div>' : ''}</label>
    ${up ? `<label class="fld"><span>Ник</span><input class="inp" name="nick" autocapitalize="off" autocomplete="username" pattern="[A-Za-z0-9_]{3,20}" required><div class="hint">Латиницей, 3–20 символов. По нему вас найдут друзья.</div></label>
    <label class="fld"><span>Имя</span><input class="inp" name="name" maxlength="40" required></label>` : ''}
    <button class="btn pri wide" ${S.busy ? 'disabled' : ''}>${up ? 'Создать аккаунт' : 'Войти'}</button>
  </form></div>`;
}

function weekStats() {
  const wk = now() - 7 * 864e5;
  const sets = S.entries.filter(e => ts(e.at) >= wk).length;
  const days = new Set(S.entries.map(e => dayKey(e.at)));
  let streak = 0, d = new Date(now()); if (!days.has(dayKey(d))) d = new Date(now() - 864e5);
  while (days.has(dayKey(d))) { streak++; d = new Date(d.getTime() - 864e5); }
  const prs = S.entries.filter(e => e.pr && ts(e.at) >= now() - 30 * 864e5).length;
  return { sets, streak, prs };
}
function groupByDay(list) {
  const out = []; let cur;
  for (const e of list) { const k = dayKey(e.at); if (!cur || cur.k !== k) out.push(cur = { k, items: [] }); cur.items.push(e); }
  return out.map(d => {
    const by = []; for (const e of d.items) { let g = by.find(x => x.ex === e.ex); if (!g) by.push(g = { ex: e.ex, name: e.ex_name, type: e.type, sets: [] }); g.sets.push(e); }
    for (const g of by) g.sets.reverse();
    return { k: d.k, ex: by };
  });
}
function challengeAlert() {
  const live = S.challenges.find(c => c.kind === 'quick' && ['waiting', 'countdown', 'live'].includes(phase(c)) && myMember(c) && myMember(c).status !== 'declined');
  const inv = invites()[0];
  const c = live || inv; if (!c) return '';
  const m = myMember(c), who = P(c.creator).name;
  const t = m.status === 'invited' ? `${who} бросает вам вызов` : phase(c) === 'live' ? 'Вызов идёт прямо сейчас' : 'Вызов ждёт старта';
  return `<button class="alert" data-act="open" data-id="${c.id}"><span style="font-size:28px">⚡</span><span class="t"><b>${esc(t)}</b><span>${esc(c.ex_name)} · ${c.kind === 'quick' ? `${c.minutes} мин` : left(ts(c.ends_at) - now())}</span></span><span>›</span></button>`;
}
function viewDiary() {
  const st = weekStats(); const days = groupByDay(S.entries.slice(0, 400)).slice(0, 30);
  const b = bests(S.entries); const recs = Object.values(b).sort((a, c) => ts(c.at) - ts(a.at));
  return `<section class="band"><div class="kick">Привет, ${esc(S.me.name)}</div><h1>Дневник</h1>${demoTag()}
    <div class="stats"><div><b>${st.sets}</b><span>${plural(st.sets, ['подход', 'подхода', 'подходов'])} за неделю</span></div><div><b>${st.streak}</b><span>${plural(st.streak, ['день', 'дня', 'дней'])} подряд</span></div><div><b>${st.prs}</b><span>${plural(st.prs, ['рекорд', 'рекорда', 'рекордов'])} за месяц</span></div></div>
    <div class="acts"><button class="btn pri" data-act="log">＋ Записать подход</button><button class="btn ghost" data-act="newCh" data-kind="quick">⚡ Вызов на 10 минут</button></div></section>
  <div class="wrap">${challengeAlert()}${installHint()}
    ${recs.length ? `<h2>Мои рекорды</h2><div class="recs">${recs.map(e => `<button class="rec" data-act="log" data-ex="${esc(e.ex)}"><span>${esc(e.ex_name)}</span><b>${esc(fmtSet(e))}</b></button>`).join('')}</div>` : ''}
    ${days.length ? days.map(d => `<h2>${dayLabel(d.k)}<small>${d.ex.reduce((s, g) => s + g.sets.length, 0)} ${plural(d.ex.reduce((s, g) => s + g.sets.length, 0), ['подход', 'подхода', 'подходов'])}</small></h2>
      <div class="list">${d.ex.map(g => `<button class="row" data-act="day" data-k="${d.k}" data-ex="${esc(g.ex)}"><span class="t"><b>${esc(g.name)}${g.sets.some(s => s.pr) ? ' 🏆' : ''}</b><span>${g.sets.map(s => esc(fmtSet(s))).join(' · ')}</span></span><span class="meta">${g.type === 'reps' ? raz(scoreOf('reps', g.sets)) : ''}</span></button>`).join('')}</div>`).join('')
      : `<div class="empty"><b>Пока пусто</b><p>Запишите первый подход: отжимания, подтягивания, жим или пробежку.</p><button class="btn pri" data-act="log">＋ Записать подход</button></div>`}
  </div>`;
}
function installHint() {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (standalone || store.get('vyzov-hide-install', false)) return '';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return `<div class="note"><b>Поставьте на экран «Домой»</b>${ios ? 'В Safari: «Поделиться» → «На экран „Домой“».' : 'В меню браузера: «Добавить на главный экран».'} Тогда «Вызов» откроется как обычное приложение. <button class="btn danger" style="min-height:36px;padding:0" data-act="hideInstall">Скрыть</button></div>`;
}

function inviteLink() { return `${location.origin}${location.pathname}?add=${encodeURIComponent(S.me.id)}`; }
function lastOf(id) { return S.feed.find(e => e.user_id === id); }
function viewFriends() {
  return `<section class="band"><h1>Друзья</h1><div class="kick" style="margin-top:8px">Добавьте друга и сравнивайте результаты</div>${demoTag()}</section>
  <div class="wrap">
    <h2>Позвать друга</h2>
    <div class="card"><p>Отправьте другу ссылку. Когда он откроет её и войдёт, вы станете друзьями.</p>
      <div class="link">${esc(inviteLink())}</div>
      <div class="two"><button class="btn pri" data-act="share">Отправить</button><button class="btn" data-act="copy">Скопировать</button></div>
      <form id="nickForm" style="margin-top:16px"><label class="fld" style="margin:0"><span>Или найти по нику</span>
        <div class="step"><input class="inp" name="nick" autocapitalize="off" placeholder="например, gafar" style="font:inherit;text-align:left"><button class="btn dark" style="width:auto;padding:0 18px;font-size:16px">Найти</button></div></label></form>
      <div class="hint">Ваш ник: @${esc(S.me.nick)}</div>
    </div>
    <h2>Мои друзья<small>${S.friends.length}</small></h2>
    ${S.friends.length ? `<div class="list">${S.friends.map(f => { const l = lastOf(f.id); return `<button class="row" data-act="friend" data-id="${esc(f.id)}">${av(f)}<span class="t"><b>${esc(f.name)}</b><span>${l ? `${esc(l.ex_name)}: ${esc(fmtSet(l))}, ${ago(l.at)}` : '@' + esc(f.nick)}</span></span><span class="meta">›</span></button>`; }).join('')}</div>`
      : '<div class="empty"><b>Друзей пока нет</b><p>Отправьте ссылку выше, и друг появится здесь.</p></div>'}
    ${S.feed.length ? `<h2>Что делают друзья</h2><div class="list">${S.feed.slice(0, 25).map(e => `<button class="row" data-act="friend" data-id="${esc(e.user_id)}">${av(P(e.user_id), 'sm')}<span class="t"><b>${esc(P(e.user_id).name)}${e.pr ? ' побил рекорд 🏆' : ''}</b><span>${esc(e.ex_name)}: ${esc(fmtSet(e))}</span></span><span class="meta">${ago(e.at)}</span></button>`).join('')}</div>` : ''}
  </div>`;
}
function viewFriend(id) {
  const f = P(id), list = S.userCache[id];
  if (!list) { loadUser(id); }
  const mine = bests(S.entries), theirs = bests(list || []);
  const common = Object.keys(theirs).filter(k => mine[k]);
  const onlyThem = Object.keys(theirs).filter(k => !mine[k]);
  let lead = 0, behind = 0;
  for (const k of common) { const a = bestVal(mine[k]), b = bestVal(theirs[k]); if (a > b) lead++; else if (b > a) behind++; }
  const isFriend = S.friends.some(x => x.id === id);
  return `<section class="band"><button class="back" data-act="tab" data-id="friends">‹ Друзья</button>
    <div class="bar" style="margin-top:10px;justify-content:flex-start;gap:14px">${av(f, 'lg')}<div><h1 class="sm">${esc(f.name)}</h1><div class="kick">@${esc(f.nick)}</div></div></div>
    ${common.length ? `<div class="stats"><div><b>${lead}</b><span>где впереди вы</span></div><div><b>${behind}</b><span>где впереди ${esc(f.name)}</span></div><div><b>${(list || []).filter(e => ts(e.at) > now() - 7 * 864e5).length}</b><span>подходов у друга за неделю</span></div></div>` : ''}
    <div class="acts"><button class="btn pri" data-act="newCh" data-kind="quick" data-friend="${esc(id)}">⚡ Вызов на 10 минут</button><button class="btn ghost" data-act="newCh" data-kind="period" data-friend="${esc(id)}">📅 Вызов на неделю</button></div></section>
  <div class="wrap">
    ${!list ? '<p class="emptyrow">Загрузка…</p>' : `
    ${common.length ? `<h2>Рекорды: вы и ${esc(f.name)}</h2><div class="card cmp"><span class="h">Упражнение</span><span class="h">Вы</span><span class="h">${esc(f.name)}</span>
      ${common.map(k => { const a = bestVal(mine[k]), b = bestVal(theirs[k]); return `<span class="n">${esc(mine[k].ex_name)}</span><span class="v ${a > b ? 'lead' : ''}">${esc(fmtSet(mine[k]))}</span><span class="v ${b > a ? 'lead' : ''}">${esc(fmtSet(theirs[k]))}</span>`; }).join('')}</div>` : ''}
    ${onlyThem.length ? `<h2>Только у ${esc(f.name)}</h2><div class="recs">${onlyThem.map(k => `<div class="rec"><span>${esc(theirs[k].ex_name)}</span><b>${esc(fmtSet(theirs[k]))}</b></div>`).join('')}</div>` : ''}
    ${groupByDay(list.slice(0, 200)).slice(0, 10).map(d => `<h2>${dayLabel(d.k)}</h2><div class="list">${d.ex.map(g => `<div class="row"><span class="t"><b>${esc(g.name)}${g.sets.some(s => s.pr) ? ' 🏆' : ''}</b><span>${g.sets.map(s => esc(fmtSet(s))).join(' · ')}</span></span></div>`).join('')}</div>`).join('') || `<div class="empty"><b>Тренировок пока нет</b><p>Как только ${esc(f.name)} что-то запишет, оно появится здесь.</p></div>`}`}
    ${isFriend ? `<button class="btn danger wide" style="margin-top:24px" data-act="unfriend" data-id="${esc(id)}">Удалить из друзей</button>` : `<button class="btn pri wide" style="margin-top:24px" data-act="addFriend" data-id="${esc(id)}">Добавить в друзья</button>`}
  </div>`;
}
async function loadUser(id) {
  if (loadUser.busy?.[id]) return; (loadUser.busy ||= {})[id] = true;
  try { S.userCache[id] = (await S.api.userEntries(id)).sort((a, b) => ts(b.at) - ts(a.at)); if (S.route[0] === 'friend' && S.route[1] === id) render(); }
  catch (e) { S.userCache[id] = []; toast('Не получилось загрузить: ' + errText(e)); render(); }
  finally { loadUser.busy[id] = false; }
}

function ranking(c) {
  const ms = c.challenge_members.filter(m => m.status !== 'declined').map(m => {
    let score = +m.score || 0;
    if (m.user_id === S.me.id) { if (c.kind === 'period' && m.status === 'joined') score = periodScore(c); if (c.kind === 'quick' && S.live[c.id]) score = Math.max(score, S.live[c.id].score); }
    return { ...m, score };
  });
  return ms.sort((a, b) => (b.status === 'joined') - (a.status === 'joined') || b.score - a.score);
}
function chTitle(c) { return `${c.ex_name} · ${c.kind === 'quick' ? `${c.minutes} мин` : periodName(c)}`; }
function periodName(c) { const d = Math.round((ts(c.ends_at) - ts(c.starts_at)) / 864e5); return d === 7 ? 'неделя' : d === 30 ? 'месяц' : `${d} ${plural(d, ['день', 'дня', 'дней'])}`; }
function chStatus(c) {
  const ph = phase(c), m = myMember(c);
  if (ph === 'cancelled') return 'отменён';
  if (m?.status === 'invited' && ph !== 'done') return `зовёт ${P(c.creator).name}`;
  if (ph === 'waiting') return 'ждёт старта';
  if (ph === 'countdown') return 'начинается';
  if (ph === 'live') return c.kind === 'quick' ? `идёт, ${mmss((ts(c.ends_at) - now()) / 1000)}` : left(ts(c.ends_at) - now());
  const r = ranking(c).filter(x => x.status === 'joined'); const w = r[0];
  if (!w || w.score <= 0) return 'закончился';
  if (r[1] && r[1].score === w.score) return 'ничья';
  return w.user_id === S.me.id ? 'вы победили 🏆' : `победил(а) ${P(w.user_id).name}`;
}
function chRow(c) {
  const ms = c.challenge_members.filter(m => m.status !== 'declined');
  const ph = phase(c), hot = myMember(c)?.status === 'invited' && !['done', 'cancelled'].includes(ph);
  return `<button class="row" data-act="open" data-id="${c.id}"><span style="font-size:24px;width:30px;text-align:center">${c.kind === 'quick' ? '⚡' : '📅'}</span><span class="t"><b>${esc(chTitle(c))}</b><span>${esc(chStatus(c))}</span></span><span class="avs">${ms.slice(0, 4).map(m => av(P(m.user_id), 'sm')).join('')}</span>${hot ? '<span class="badge hot">Новый</span>' : ''}</button>`;
}
function viewChallenges() {
  const inv = invites();
  const act = S.challenges.filter(c => !['done', 'cancelled'].includes(phase(c)) && !inv.includes(c) && myMember(c)?.status !== 'declined');
  const old = S.challenges.filter(c => phase(c) === 'done' && myMember(c)?.status === 'joined').slice(0, 20);
  return `<section class="band"><h1>Вызовы</h1><div class="kick" style="margin-top:8px">Соревнуйтесь с друзьями на срок или прямо сейчас</div>${demoTag()}
    <div class="acts"><button class="btn pri" data-act="newCh" data-kind="quick">⚡ На 10 минут</button><button class="btn ghost" data-act="newCh" data-kind="period">📅 На неделю</button></div></section>
  <div class="wrap">
    ${inv.length ? `<h2>Вас зовут</h2><div class="list">${inv.map(chRow).join('')}</div>` : ''}
    ${act.length ? `<h2>Идут сейчас</h2><div class="list">${act.map(chRow).join('')}</div>` : ''}
    ${!inv.length && !act.length ? `<div class="empty"><b>Вызовов пока нет</b><p>Бросьте вызов другу: кто больше отожмётся за 10 минут или подтянется за неделю.</p><button class="btn pri" data-act="newCh" data-kind="quick">⚡ Бросить вызов</button></div>` : ''}
    ${old.length ? `<h2>Завершённые</h2><div class="list">${old.map(chRow).join('')}</div>` : ''}
  </div>`;
}
function board(c) {
  const r = ranking(c); let place = 0, prev = null;
  return `<div class="list">${r.map((m, i) => {
    if (m.status === 'joined' && m.score !== prev) { place = i + 1; prev = m.score; }
    const p = P(m.user_id), me = m.user_id === S.me.id;
    return `<div class="row ${me ? 'me' : ''}"><span class="place ${place === 1 && m.status === 'joined' && m.score > 0 ? 'p1' : ''}">${m.status === 'joined' ? place : ''}</span>${av(p, 'sm')}<span class="t"><b>${esc(me ? 'Вы' : p.name)}</b><span>${m.status === 'invited' ? 'ещё не принял(а)' : m.status === 'joined' ? (c.creator === m.user_id ? 'автор вызова' : 'в игре') : ''}</span></span><span class="meta big" data-score="${esc(m.user_id)}">${m.status === 'joined' ? esc(fmtScore(c.type, m.score)) : '—'}</span></div>`;
  }).join('')}</div>`;
}
function viewChallenge(id) {
  const c = S.challenges.find(x => x.id === id);
  if (!c) return `<section class="band"><button class="back" data-act="tab" data-id="challenges">‹ Вызовы</button><h1 class="sm" style="margin-top:10px">Вызов не найден</h1></section><div class="wrap"><p class="emptyrow">Возможно, он ещё загружается или вас в него не звали.</p></div>`;
  const ph = phase(c), m = myMember(c), mine = c.creator === S.me.id, others = c.challenge_members.filter(x => x.user_id !== c.creator);
  const joinedOthers = others.filter(x => x.status === 'joined').length;
  let body = '';
  const respond = m?.status === 'invited' && ph !== 'done' && ph !== 'cancelled' ? `<div class="two" style="margin-top:16px"><button class="btn pri" data-act="accept" data-id="${c.id}">Принять вызов</button><button class="btn" data-act="decline" data-id="${c.id}">Отказаться</button></div>` : '';
  if (c.kind === 'quick') {
    if (ph === 'waiting') {
      body = `<div class="card" style="margin-top:16px;text-align:center"><p style="font-size:44px;margin:0">⏳</p><p><b>${mine ? (joinedOthers ? 'Соперник готов! Жмите старт.' : 'Ждём, когда друг примет вызов') : m?.status === 'joined' ? `Ждём, когда ${esc(P(c.creator).name)} нажмёт старт` : `${esc(P(c.creator).name)} зовёт вас`}</b></p>
        <p class="mute">${c.minutes} ${plural(c.minutes, ['минута', 'минуты', 'минут'])}: кто больше сделает «${esc(c.ex_name)}». Считаете сами: жмите кнопку после каждого повтора.</p>
        ${mine ? `<button class="btn pri wide" data-act="start" data-id="${c.id}" ${joinedOthers ? '' : 'disabled'}>Старт!</button>${!joinedOthers ? '<div class="hint">Кнопка включится, когда друг примет вызов.</div>' : ''}<button class="btn wide" style="margin-top:10px" data-act="shareCh" data-id="${c.id}">Отправить другу ссылку</button>` : ''}</div>${respond}`;
    } else if (ph === 'countdown' || ph === 'live') {
      const playing = m?.status === 'joined';
      const sc = S.live[c.id]?.score ?? +m?.score ?? 0;
      body = `<div class="timer ${ph === 'countdown' ? 'go' : ''}" data-timer="${c.id}">${ph === 'countdown' ? Math.ceil((ts(c.starts_at) - now()) / 1000) : mmss((ts(c.ends_at) - now()) / 1000)}</div>
        <div class="hint" style="text-align:center">${ph === 'countdown' ? 'Приготовьтесь!' : 'до конца'}</div>
        ${playing ? `<div class="counter"><b data-my="${c.id}">${sc}</b><span>${esc(c.ex_name.toLowerCase())}</span></div>
        <button class="tap" data-act="plus" data-id="${c.id}" data-n="1" ${ph === 'countdown' ? 'disabled' : ''}>+1</button>
        <div class="taps"><button data-act="plus" data-id="${c.id}" data-n="-1" ${ph === 'countdown' ? 'disabled' : ''}>−1</button><button data-act="plus" data-id="${c.id}" data-n="5" ${ph === 'countdown' ? 'disabled' : ''}>+5</button><button data-act="plus" data-id="${c.id}" data-n="10" ${ph === 'countdown' ? 'disabled' : ''}>+10</button></div>` : respond}`;
    } else if (ph === 'done') {
      body = `<div class="note ${chStatus(c).startsWith('вы победили') ? 'ok' : ''}" style="text-align:center"><b style="font:700 22px Unbounded,sans-serif">${esc(chStatus(c)[0].toUpperCase() + chStatus(c).slice(1))}</b>${m?.status === 'joined' && (+m.score > 0 || S.live[c.id]?.score > 0) ? 'Ваш результат уже в дневнике.' : ''}</div>
        <button class="btn pri wide" style="margin-top:14px" data-act="rematch" data-id="${c.id}">⚡ Реванш</button>`;
    } else body = '<p class="emptyrow">Вызов отменён.</p>';
  } else {
    const prog = Math.min(1, (now() - ts(c.starts_at)) / (ts(c.ends_at) - ts(c.starts_at)));
    body = `<div class="card" style="margin-top:16px"><p><b>${ph === 'live' ? left(ts(c.ends_at) - now()) : ph === 'done' ? esc(chStatus(c)[0].toUpperCase() + chStatus(c).slice(1)) : 'Вызов отменён'}</b></p>${ph === 'live' ? `<div class="progress"><i style="width:${(prog * 100).toFixed(1)}%"></i></div>` : ''}<p class="hint" style="margin-top:10px">${RULES[c.type]} Засчитываются подходы «${esc(c.ex_name)}» из дневника с начала вызова.</p></div>
      ${respond}${ph === 'live' && m?.status === 'joined' ? `<button class="btn pri wide" style="margin-top:16px" data-act="log" data-ex="${esc(c.ex)}">＋ Записать подход</button>` : ''}`;
  }
  const canCancel = mine && ['waiting', 'live'].includes(ph) && !(c.kind === 'quick' && ph === 'live');
  return `<section class="band"><button class="back" data-act="tab" data-id="challenges">‹ Вызовы</button><h1 class="sm" style="margin-top:10px">${c.kind === 'quick' ? '⚡' : '📅'} ${esc(chTitle(c))}</h1><div class="kick">${mine ? 'Ваш вызов' : `Вызов от ${esc(P(c.creator).name)}`}</div></section>
  <div class="wrap">${body}<h2>Таблица</h2><div id="board">${board(c)}</div>
    ${canCancel ? `<button class="btn danger wide" style="margin-top:20px" data-act="cancelCh" data-id="${c.id}">Отменить вызов</button>` : ''}</div>`;
}

function viewMe() {
  const total = S.entries.length, days = new Set(S.entries.map(e => dayKey(e.at))).size;
  return `<section class="band"><div class="bar" style="justify-content:flex-start;gap:14px">${av(S.me, 'lg')}<div><h1 class="sm">${esc(S.me.name)}</h1><div class="kick">@${esc(S.me.nick)}</div></div></div>${demoTag()}
    <div class="stats"><div><b>${total}</b><span>${plural(total, ['подход', 'подхода', 'подходов'])} всего</span></div><div><b>${days}</b><span>${plural(days, ['день', 'дня', 'дней'])} с тренировкой</span></div><div><b>${S.friends.length}</b><span>${plural(S.friends.length, ['друг', 'друга', 'друзей'])}</span></div></div></section>
  <div class="wrap">
    <h2>Имя</h2><form id="nameForm" class="step"><input class="inp" name="name" maxlength="40" value="${esc(S.me.name)}" style="font:inherit;text-align:left"><button class="btn dark" style="width:auto;padding:0 18px;font-size:16px">Сохранить</button></form>
    ${isDemo() ? `<div class="note"><b>Это демо-версия</b>Друзья здесь выдуманные, а записи хранятся только на этом телефоне. Чтобы соревноваться с настоящими друзьями, к приложению подключают общую базу. Это делается один раз, инструкция лежит в файле README.</div>
      <button class="btn wide" style="margin-top:16px" data-act="resetDemo">Начать демо заново</button>`
      : `<button class="btn wide" style="margin-top:24px" data-act="logout">Выйти</button>`}
    <p class="hint" style="text-align:center;margin-top:24px">«Вызов», версия 1</p>
  </div>`;
}

/* ---------- 6. Шторки ---------- */
function openSheet(html) { const s = $('#sheet'); s.innerHTML = `<div class="sh" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`; s.hidden = false; }
function closeSheet() { const s = $('#sheet'); s.hidden = true; s.innerHTML = ''; S.log = null; S.nc = null; if (ask.done) { const f = ask.done; ask.done = null; f(false); } }
// Своё окно подтверждения вместо стандартного: работает везде, в том числе внутри других приложений.
function ask(text, yes = 'Да', danger = false) {
  return new Promise(res => {
    ask.done = v => { ask.done = null; closeSheet(); res(v); };
    openSheet(`<h3>${esc(text)}</h3><div class="two"><button class="btn ${danger ? 'dark' : 'pri'}" data-act="askYes">${esc(yes)}</button><button class="btn" data-act="askNo">Нет</button></div>`);
  });
}
const head = t => `<h3>${t}<button class="x" data-act="close" aria-label="Закрыть">✕</button></h3>`;

// Выбор упражнения (для записи и для вызова).
function exPicker(selected, act, filter) {
  const list = allExercises().filter(filter || (() => true));
  const groups = [...new Set(list.map(e => e.g))];
  return groups.map(g => `<div class="grp">${esc(g)}</div><div class="chips">${list.filter(e => e.g === g).map(e => `<button class="chip" data-act="${act}" data-ex="${esc(e.id)}" aria-pressed="${e.id === selected}">${esc(e.name)}</button>`).join('')}</div>`).join('')
    + `<div class="chips" style="margin-top:12px"><button class="chip add" data-act="customEx" data-then="${act}">＋ Своё упражнение</button></div>`;
}
function sheetLog() {
  const L = S.log;
  if (!L.ex) { openSheet(head('Что делаете?') + exPicker(null, 'pickEx')); return; }
  const ex = exById(L.ex) || { id: L.ex, name: L.ex, type: 'reps' };
  const mine = S.entries.filter(e => e.ex === ex.id);
  const best = bests(mine)[ex.id];
  const today = mine.filter(e => dayKey(e.at) === dayKey(now())).reverse();
  const lastDay = mine.find(e => dayKey(e.at) !== dayKey(now()));
  const lastSets = lastDay ? mine.filter(e => dayKey(e.at) === dayKey(lastDay.at)).reverse() : [];
  const v = L.v, stepper = (k, step, label) => `<label class="fld"><span>${label}</span><div class="step"><button type="button" data-act="bump" data-k="${k}" data-n="${-step}" aria-label="Меньше">−</button><input class="inp" inputmode="decimal" data-k="${k}" value="${esc(v[k] ?? '')}"><button type="button" data-act="bump" data-k="${k}" data-n="${step}" aria-label="Больше">+</button></div></label>`;
  const fields = ex.type === 'reps' ? stepper('reps', 1, 'Повторов')
    : ex.type === 'weight' ? `<div class="two">${stepper('kg', 2.5, 'Вес, кг')}${stepper('reps', 1, 'Повторов')}</div>`
    : ex.type === 'time' ? `<div class="two">${stepper('min', 1, 'Минут')}${stepper('s', 5, 'Секунд')}</div>`
    : `${stepper('km', 0.5, 'Километров')}<div class="two">${stepper('min', 1, 'Минут (если засекали)')}${stepper('s', 5, 'Секунд')}</div>`;
  openSheet(`${head(esc(ex.name))}
    <p class="mute" style="margin-top:-6px">${best ? `Рекорд: <b>${esc(fmtSet(best))}</b>` : 'Первый раз, рекорд будет ваш'}${lastSets.length ? `<br>В прошлый раз: ${lastSets.map(s => esc(fmtSet(s))).join(', ')}` : ''}</p>
    <form id="logForm">${fields}<button class="btn pri wide">Записать подход</button></form>
    ${today.length ? `<div class="grp">Сегодня</div><div class="sets">${today.map(s => `<span class="set ${s.pr ? 'pr' : ''}">${esc(fmtSet(s))}${s.pr ? ' 🏆' : ''}<button data-act="delEntry" data-id="${esc(s.id)}" aria-label="Удалить">✕</button></span>`).join('')}</div>` : ''}
    <div class="two" style="margin-top:18px"><button class="btn" data-act="logOther">Другое упражнение</button><button class="btn dark" data-act="close">Готово</button></div>`);
}
function startLog(exId) {
  const ex = exId && exById(exId);
  const last = ex && S.entries.find(e => e.ex === ex.id);
  const v = {};
  if (ex) {
    if (ex.type === 'reps') v.reps = last?.reps ?? 10;
    if (ex.type === 'weight') { v.kg = last?.kg ?? 20; v.reps = last?.reps ?? 8; }
    if (ex.type === 'time') { const s = last?.sec ?? 60; v.min = Math.floor(s / 60); v.s = s % 60; }
    if (ex.type === 'distance') { v.km = last?.km ?? 3; v.min = ''; v.s = ''; }
  }
  S.log = { ex: ex ? ex.id : null, v };
  sheetLog();
}
function readForm(form) { for (const i of form.querySelectorAll('input[data-k]')) S.log.v[i.dataset.k] = i.value; }
async function saveLog(form) {
  readForm(form);
  const ex = exById(S.log.ex), v = S.log.v, n = k => parseFloat(String(v[k] ?? '').replace(',', '.')) || 0;
  const e = { ex: ex.id, ex_name: ex.name, type: ex.type };
  if (ex.type === 'reps') { e.reps = Math.round(n('reps')); if (e.reps <= 0) return toast('Сколько повторов?'); }
  if (ex.type === 'weight') { e.kg = n('kg'); e.reps = Math.round(n('reps')); if (e.reps <= 0) return toast('Сколько повторов?'); }
  if (ex.type === 'time') { e.sec = Math.round(n('min') * 60 + n('s')); if (e.sec <= 0) return toast('Сколько времени?'); }
  if (ex.type === 'distance') { e.km = Math.round(n('km') * 1000) / 1000; e.sec = Math.round(n('min') * 60 + n('s')) || null; if (e.km <= 0) return toast('Сколько километров?'); }
  try { await addEntry(e); sheetLog(); render(); } catch (err) { toast('Не сохранилось: ' + errText(err)); }
}
function sheetCustom(then) {
  openSheet(`${head('Своё упражнение')}<form id="customForm" data-then="${esc(then)}">
    <label class="fld"><span>Название</span><input class="inp" name="name" maxlength="40" required placeholder="например, Выпады"></label>
    <div class="grp">Что записываем</div><div class="chips" style="margin-bottom:18px">${Object.entries(TYPE_NAMES).map(([k, t], i) => `<label class="chip" style="display:inline-flex;align-items:center;gap:6px"><input type="radio" name="type" value="${k}" ${i ? '' : 'checked'}>${t}</label>`).join('')}</div>
    <button class="btn pri wide">Добавить</button></form>`);
}

// Новый вызов.
function sheetNewCh() {
  const N = S.nc, quick = N.kind === 'quick';
  const okEx = e => !quick || e.type === 'reps';
  if (N.ex && !okEx(exById(N.ex) || {})) N.ex = null;
  const ex = N.ex && exById(N.ex);
  openSheet(`${head('Новый вызов')}
    <div class="seg" role="group"><button data-act="ncKind" data-id="quick" aria-pressed="${quick}">⚡ Прямо сейчас</button><button data-act="ncKind" data-id="period" aria-pressed="${!quick}">📅 На срок</button></div>
    <p class="mute" style="margin-top:-4px">${quick ? 'Все делают одно упражнение одновременно, у каждого свой счётчик. Побеждает тот, кто больше сделает.' : 'Каждый записывает подходы в дневник, таблица считается сама.'}</p>
    <div class="grp">Упражнение</div>${exPicker(N.ex, 'ncEx', okEx)}
    <div class="grp">${quick ? 'Сколько минут' : 'Сколько длится'}</div><div class="chips">${(quick ? [[3, '3 мин'], [5, '5 мин'], [10, '10 мин'], [15, '15 мин']] : [[1, '1 день'], [3, '3 дня'], [7, 'Неделя'], [30, 'Месяц']]).map(([k, t]) => `<button class="chip" data-act="ncDur" data-n="${k}" aria-pressed="${(quick ? N.minutes : N.days) === k}">${t}</button>`).join('')}</div>
    <div class="grp">Кого зовём</div>
    ${S.friends.length ? `<div class="chips">${S.friends.map(f => `<button class="chip" data-act="ncFriend" data-id="${esc(f.id)}" aria-pressed="${N.friends.includes(f.id)}">${esc(f.name)}</button>`).join('')}</div>`
      : `<p class="mute">Сначала добавьте друга во вкладке «Друзья».</p>`}
    ${ex ? `<p class="hint" style="margin-top:14px">${quick ? `Побеждает тот, кто сделает больше повторов в упражнении «${esc(ex.name)}».` : RULES[ex.type]}</p>` : ''}
    <button class="btn pri wide" style="margin-top:18px" data-act="ncGo" ${ex && N.friends.length ? '' : 'disabled'}>Бросить вызов</button>`);
}
function startNewCh(kind, friend, ex) {
  S.nc = { kind, ex: ex || (kind === 'quick' ? 'pushups' : 'pullups'), minutes: 10, days: 7, friends: friend ? [friend] : S.friends.length === 1 ? [S.friends[0].id] : [] };
  sheetNewCh();
}
async function createCh() {
  const N = S.nc, ex = exById(N.ex);
  const c = { kind: N.kind, ex: ex.id, ex_name: ex.name, type: ex.type };
  if (N.kind === 'quick') c.minutes = N.minutes;
  else { const t = now(); c.starts_at = new Date(t).toISOString(); c.ends_at = new Date(t + N.days * 864e5).toISOString(); }
  try {
    const row = await S.api.createChallenge(c, N.friends);
    closeSheet(); await loadChallenges(); go('ch', row.id);
    toast(N.kind === 'quick' ? 'Вызов отправлен. Ждём друга!' : 'Вызов брошен!');
  } catch (e) { toast('Не получилось: ' + errText(e)); }
}

/* ---------- 7. Действия ---------- */
function errText(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'неверная почта или пароль';
  if (/already registered|already been registered/i.test(m)) return 'эта почта уже зарегистрирована, войдите';
  if (/Email not confirmed/i.test(m)) return 'почта не подтверждена: откройте письмо от базы';
  if (/password/i.test(m) && /6/.test(m)) return 'пароль не короче 6 символов';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'нет связи с интернетом';
  if (/rate limit/i.test(m)) return 'слишком много попыток, подождите минуту';
  return m || 'ошибка';
}
async function share(url, text) {
  if (navigator.share) { try { await navigator.share({ title: 'Вызов', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copy(text + ' ' + url);
}
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { toast('Не получилось скопировать, выделите ссылку вручную'); } }
const pushTimers = {};
function bumpLive(cid, n) {
  const c = S.challenges.find(x => x.id === cid); if (!c || phase(c) !== 'live') return;
  const m = myMember(c);
  const L = S.live[cid] ||= { score: +m?.score || 0 };
  L.score = Math.max(0, L.score + n);
  const el = document.querySelector(`[data-my="${cid}"]`); if (el) el.textContent = L.score;
  const sc = document.querySelector(`[data-score="${S.me.id}"]`); if (sc) sc.textContent = fmtScore('reps', L.score);
  if (navigator.vibrate) navigator.vibrate(12);
  clearTimeout(pushTimers[cid]);
  pushTimers[cid] = setTimeout(() => pushScore(cid), 500);
}
async function pushScore(cid) {
  const L = S.live[cid]; if (!L) return;
  try { await S.api.setScore(cid, L.score); const m = myMember(S.challenges.find(x => x.id === cid) || { challenge_members: [] }); if (m) m.score = L.score; }
  catch (e) { toast('Счёт не отправился: ' + errText(e)); }
}

const ACTIONS = {
  tab: d => go(d.id),
  askYes: () => ask.done?.(true),
  askNo: () => ask.done?.(false),
  authTab: d => { S.authTab = d.id; S.authErr = ''; render(); },
  log: d => startLog(d.ex),
  logOther: () => { S.log = { ex: null, v: {} }; sheetLog(); },
  pickEx: d => startLog(d.ex),
  bump: d => { const f = $('#logForm'); readForm(f); const v = S.log.v; const cur = parseFloat(String(v[d.k] ?? '').replace(',', '.')) || 0; v[d.k] = Math.max(0, Math.round((cur + +d.n) * 100) / 100); f.querySelector(`input[data-k="${d.k}"]`).value = v[d.k]; },
  delEntry: async d => { try { await S.api.deleteEntry(d.id); S.entries = S.entries.filter(e => e.id !== d.id); syncPeriodScores(); if (S.log) sheetLog(); else closeSheet(); render(); } catch (e) { toast('Не удалилось: ' + errText(e)); } },
  day: d => {
    const list = S.entries.filter(e => dayKey(e.at) === d.k && e.ex === d.ex).reverse();
    openSheet(`${head(esc(list[0]?.ex_name || ''))}<p class="mute" style="margin-top:-6px">${dayLabel(d.k)}</p><div class="sets">${list.map(s => `<span class="set ${s.pr ? 'pr' : ''}">${esc(fmtSet(s))}${s.pr ? ' 🏆' : ''}<button data-act="delEntry" data-id="${esc(s.id)}" aria-label="Удалить">✕</button></span>`).join('')}</div>
      <div class="two" style="margin-top:18px"><button class="btn pri" data-act="log" data-ex="${esc(d.ex)}">＋ Ещё подход</button><button class="btn" data-act="close">Закрыть</button></div>`);
  },
  customEx: d => sheetCustom(d.then),
  close: () => closeSheet(),
  hideInstall: () => { store.set('vyzov-hide-install', true); render(); },
  friend: d => { if (d.id === S.me.id) return go('me'); delete S.userCache[d.id]; go('friend', d.id); },
  share: () => share(inviteLink(), `Давай соревноваться в «Вызове»! Добавь меня в друзья:`),
  copy: () => copy(inviteLink()),
  unfriend: async d => { if (!(await ask(`Удалить ${P(d.id).name} из друзей?`, 'Удалить', true))) return; try { await S.api.removeFriend(d.id); S.friends = S.friends.filter(f => f.id !== d.id); await loadFeed(); go('friends'); } catch (e) { toast(errText(e)); } },
  addFriend: d => addFriendFlow(d.id),
  newCh: d => startNewCh(d.kind, d.friend),
  ncKind: d => { S.nc.kind = d.id; sheetNewCh(); },
  ncEx: d => { S.nc.ex = d.ex; sheetNewCh(); },
  ncDur: d => { if (S.nc.kind === 'quick') S.nc.minutes = +d.n; else S.nc.days = +d.n; sheetNewCh(); },
  ncFriend: d => { const f = S.nc.friends; const i = f.indexOf(d.id); i < 0 ? f.push(d.id) : f.splice(i, 1); sheetNewCh(); },
  ncGo: () => createCh(),
  open: d => go('ch', d.id),
  accept: async d => { try { await S.api.respond(d.id, 'joined'); await loadChallenges(); render(); toast('Вызов принят!'); } catch (e) { toast(errText(e)); } },
  decline: async d => { try { await S.api.respond(d.id, 'declined'); await loadChallenges(); go('challenges'); } catch (e) { toast(errText(e)); } },
  start: async d => { try { await S.api.start(d.id); await loadChallenges(); render(); tickTimers(); } catch (e) { toast('Не стартовало: ' + errText(e)); } },
  plus: d => bumpLive(d.id, +d.n),
  shareCh: d => share(`${location.origin}${location.pathname}?ch=${encodeURIComponent(d.id)}`, 'Принимай вызов!'),
  rematch: d => { const c = S.challenges.find(x => x.id === d.id); startNewCh('quick', null, c.ex); S.nc.minutes = c.minutes; S.nc.friends = c.challenge_members.map(m => m.user_id).filter(id => id !== S.me.id && S.friends.some(f => f.id === id)); sheetNewCh(); },
  cancelCh: async d => { if (!(await ask('Отменить этот вызов?', 'Отменить', true))) return; try { await S.api.cancel(d.id); await loadChallenges(); go('challenges'); } catch (e) { toast(errText(e)); } },
  resetDemo: async () => { if (!(await ask('Стереть демо-записи и начать заново?', 'Стереть', true))) return; S.api.reset(); await boot(); },
  logout: async () => { await S.api.signOut(); S.me = null; S.entries = []; S.friends = []; S.challenges = []; S.feed = []; S.route = ['diary']; render(); }
};
document.addEventListener('click', e => {
  const sheet = $('#sheet');
  if (e.target === sheet) return closeSheet();
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const f = ACTIONS[b.dataset.act]; if (!f) return;
  e.preventDefault(); f(b.dataset);
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, fd = new FormData(f);
  if (f.id === 'logForm') return saveLog(f);
  if (f.id === 'authForm') return authSubmit(fd);
  if (f.id === 'nickForm') {
    const n = String(fd.get('nick') || '').trim().replace(/^@/, ''); if (!n) return;
    try { const p = await S.api.findNick(n); if (!p) return toast('Такого ника нет'); if (p.id === S.me.id) return toast('Это вы'); remember([p]); addFriendFlow(p.id); } catch (err) { toast(errText(err)); }
  }
  if (f.id === 'nameForm') {
    const n = String(fd.get('name') || '').trim().slice(0, 40); if (!n) return;
    try { await S.api.rename(n); S.me.name = n; remember([S.me]); render(); toast('Сохранено'); } catch (err) { toast(errText(err)); }
  }
  if (f.id === 'customForm') {
    const name = String(fd.get('name') || '').trim().slice(0, 40), type = String(fd.get('type') || 'reps'); if (!name) return;
    const found = allExercises().find(x => x.name.toLowerCase() === name.toLowerCase());
    const id = found ? found.id : 'c:' + name.toLowerCase();
    if (!found) store.set(customKey(), [...store.get(customKey(), []), { id, name, type }]);
    if (f.dataset.then === 'ncEx') { S.nc.ex = id; sheetNewCh(); } else startLog(id);
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

async function addFriendFlow(id) {
  if (id === S.me.id) return;
  if (S.friends.some(f => f.id === id)) { toast(`${P(id).name} уже в друзьях`); return go('friend', id); }
  try {
    await S.api.addFriend(id);
    S.friends = (await S.api.friends()).sort((a, b) => a.name.localeCompare(b.name, 'ru')); remember(S.friends);
    await loadFeed(); toast(`${P(id).name} теперь в друзьях`); go('friend', id);
  } catch (e) { toast('Не получилось добавить: ' + errText(e)); }
}
async function authSubmit(fd) {
  const email = String(fd.get('email') || '').trim(), password = String(fd.get('password') || '');
  S.busy = true; S.authErr = ''; render();
  try {
    if (S.authTab === 'up') {
      const nick = String(fd.get('nick') || '').trim().toLowerCase(), name = String(fd.get('name') || '').trim().slice(0, 40);
      if (!/^[a-z0-9_]{3,20}$/.test(nick)) throw new Error('Ник: латиница, цифры или _, от 3 до 20 символов');
      if (!(await S.api.nickFree(nick))) throw new Error('Такой ник уже занят, придумайте другой');
      const me = await S.api.signUp(email, password, nick, name);
      if (!me) { S.authTab = 'in'; throw new Error('Мы отправили письмо на почту. Откройте его, подтвердите адрес и войдите.'); }
      S.me = me;
    } else S.me = await S.api.signIn(email, password);
    if (!S.me) throw new Error('Профиль не найден');
    await afterLogin();
  } catch (e) { S.authErr = /^[А-Я]/.test(e.message || '') ? e.message : 'Не получилось: ' + errText(e); }
  S.busy = false; render();
}

// Ссылки ?add=… (дружба) и ?ch=… (вызов) запоминаются до входа.
function readLinks() {
  const q = new URLSearchParams(location.search);
  if (q.get('add')) sessionStorage.setItem('vyzov-add', q.get('add'));
  if (q.get('ch')) sessionStorage.setItem('vyzov-ch', q.get('ch'));
  if (q.has('add') || q.has('ch')) history.replaceState(null, '', location.pathname);
}
async function afterLogin() {
  remember([S.me]);
  try { skew = (await S.api.serverNow()) - Date.now(); } catch { skew = 0; }
  await loadAll();
  const add = sessionStorage.getItem('vyzov-add'), ch = sessionStorage.getItem('vyzov-ch');
  sessionStorage.removeItem('vyzov-add'); sessionStorage.removeItem('vyzov-ch');
  if (ch && S.challenges.some(c => c.id === ch)) { go('ch', ch); }
  else if (add && add !== S.me.id && !(isDemo() && add === 'me')) {
    try { const [p] = await S.api.profiles([add]); if (p) { remember([p]); if (S.friends.some(f => f.id === p.id)) go('friend', p.id); else { go('diary'); if (await ask(`Добавить ${p.name} (@${p.nick}) в друзья?`, 'Добавить')) await addFriendFlow(p.id); } } else { toast('Ссылка-приглашение не сработала'); go('diary'); } } catch (e) { toast(errText(e)); go('diary'); }
  } else go(S.route[0] || 'diary', S.route[1]);
  startPolling();
}

// Опрос базы: во время быстрого вызова каждые 3 секунды, иначе раз в 20 секунд.
let pollT = null, lastPoll = 0;
function startPolling() { clearInterval(pollT); pollT = setInterval(poll, 1000); }
async function poll() {
  if (!S.me || document.hidden || poll.busy) return;
  const onQuick = S.route[0] === 'ch' && S.challenges.find(c => c.id === S.route[1] && c.kind === 'quick' && ['waiting', 'countdown', 'live'].includes(phase(c)));
  const gap = onQuick ? 3000 : 20000;
  if (Date.now() - lastPoll < gap) return;
  poll.busy = true; lastPoll = Date.now();
  try {
    const before = JSON.stringify(S.challenges.map(c => [c.id, c.starts_at, c.cancelled, c.challenge_members.map(m => [m.user_id, m.status, +m.score])]));
    await loadChallenges();
    if (S.route[0] === 'friends') await loadFeed();
    const after = JSON.stringify(S.challenges.map(c => [c.id, c.starts_at, c.cancelled, c.challenge_members.map(m => [m.user_id, m.status, +m.score])]));
    // Во время быстрого вызова обновляется только таблица, чтобы не терялись нажатия на +1.
    const b = $('#board'), c = onQuick && S.challenges.find(x => x.id === S.route[1]);
    if (c && b && phase(c) === 'live' && lastPhase[c.id] === 'live' && myMember(c)?.status === 'joined') { b.innerHTML = board(c); renderNav(); }
    else if (before !== after || S.route[0] === 'friends') { render(); tickTimers(); }
  } catch (e) { console.warn(e); }
  poll.busy = false;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastPoll = 0; poll(); } });

// Таймер быстрого вызова обновляется 4 раза в секунду.
let lastPhase = {};
function tickTimers() {
  if (S.route[0] !== 'ch') return;
  const c = S.challenges.find(x => x.id === S.route[1]); if (!c || c.kind !== 'quick') return;
  const ph = phase(c);
  if (lastPhase[c.id] && lastPhase[c.id] !== ph) {
    lastPhase[c.id] = ph;
    if (ph === 'live' && navigator.vibrate) navigator.vibrate([80, 60, 80]);
    if (ph === 'done') { if (S.live[c.id]) pushScore(c.id); lastPoll = 0; setTimeout(async () => { await loadChallenges(); render(); }, 1500); }
    render(); return;
  }
  lastPhase[c.id] = ph;
  const el = document.querySelector(`[data-timer="${c.id}"]`); if (!el) return;
  el.textContent = ph === 'countdown' ? Math.max(1, Math.ceil((ts(c.starts_at) - now()) / 1000)) : mmss((ts(c.ends_at) - now()) / 1000);
}
setInterval(tickTimers, 250);

/* ---------- Запуск ---------- */
async function boot() {
  readLinks();
  const cfg = window.VYZOV_CONFIG || {};
  try {
    S.api = cfg.supabaseUrl && cfg.supabaseKey ? await liveApi(cfg) : demoApi();
  } catch (e) {
    $('#main').innerHTML = `<section class="band"><h1>Вызов</h1><div class="kick">Не получилось подключиться к базе: ${esc(errText(e))}. Проверьте интернет и обновите страницу.</div></section>`;
    return;
  }
  S.userCache = {}; S.live = {};
  try { S.me = await S.api.session(); } catch (e) { S.me = null; toast(errText(e)); }
  if (S.me) { try { await afterLogin(); } catch (e) { toast('Не получилось загрузить: ' + errText(e)); render(); } }
  else render();
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
