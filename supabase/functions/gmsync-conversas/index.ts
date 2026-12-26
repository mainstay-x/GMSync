import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const COREX_URL = "https://aygqljoobkjccipsqebi.supabase.co/functions/v1/corex-gmsync";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const user = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const [founder, unlocked] = await Promise.all([user.rpc("gmsync_is_founder"), user.rpc("gmsync_investor_unlocked")]);
  if (founder.data !== true) return json({ erro: "Sem permissão." }, 403);
  if (unlocked.data !== true) return json({ erro: "Digite a senha de novo." }, 403);

  const { data: secret } = await db.from("gmsync_internal_secrets").select("value").eq("name", "plano").maybeSingle();
  const res = await fetch(COREX_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-gmsync-secret": secret?.value ?? "" },
    body: JSON.stringify({ acao: "conversas" }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.conversas)) return json({ erro: "O Corex não respondeu." }, 502);
  return json({ conversas: data.conversas });
});
