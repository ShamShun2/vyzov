// «Вызов»: уведомления на телефон.
// GET  → публичный ключ для подписки (ключи создаются сами при первом запуске и хранятся в таблице push_keys).
// POST { action: 'notify', kind: 'invite' | 'start', challenge_id } с токеном пользователя
//      → уведомление участникам вызова. Отправлять может только автор вызова.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

async function keys() {
  const { data } = await admin.from("push_keys").select("public_key, private_key").eq("id", 1).maybeSingle();
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  const row = { id: 1, public_key: k.publicKey, private_key: k.privateKey };
  const { error } = await admin.from("push_keys").insert(row);
  if (error) { // кто-то успел раньше
    const again = await admin.from("push_keys").select("public_key, private_key").eq("id", 1).single();
    return again.data!;
  }
  return row;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const k = await keys();
    if (req.method === "GET") return json({ publicKey: k.public_key });

    const body = await req.json().catch(() => ({}));
    if (body.action === "key") return json({ publicKey: k.public_key });
    if (body.action !== "notify") return json({ error: "unknown action" }, 400);

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(token);
    const me = u?.user?.id;
    if (!me) return json({ error: "not signed in" }, 401);

    const { data: c } = await admin.from("challenges").select("*").eq("id", body.challenge_id).maybeSingle();
    if (!c || c.creator !== me || c.cancelled) return json({ error: "not allowed" }, 403);
    const { data: members } = await admin.from("challenge_members").select("user_id, status").eq("challenge_id", c.id);
    const { data: author } = await admin.from("profiles").select("name").eq("id", me).single();

    let to: string[] = [], title = "", text = "";
    if (body.kind === "invite") {
      to = (members || []).filter((m) => m.status === "invited").map((m) => m.user_id);
      title = `${author?.name || "Друг"} бросает вам вызов`;
      text = c.kind === "quick" ? `${c.ex_name}, ${c.minutes} мин прямо сейчас` : `${c.ex_name}, до ${new Date(c.ends_at).toLocaleDateString("ru-RU")}`;
    } else if (body.kind === "start") {
      to = (members || []).filter((m) => m.status === "joined" && m.user_id !== me).map((m) => m.user_id);
      title = "Вызов начался!";
      text = `${c.ex_name}: жмите +1 после каждого повтора`;
    } else return json({ error: "unknown kind" }, 400);
    if (!to.length) return json({ sent: 0 });

    webpush.setVapidDetails("https://shamshun2.github.io/vyzov/", k.public_key, k.private_key);
    const { data: subs } = await admin.from("push_subs").select("endpoint, p256dh, auth").in("user_id", to);
    const payload = JSON.stringify({ title, body: text, url: `./?ch=${c.id}`, tag: c.id });
    let sent = 0;
    await Promise.all((subs || []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 600 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from("push_subs").delete().eq("endpoint", s.endpoint);
      }
    }));
    return json({ sent });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
