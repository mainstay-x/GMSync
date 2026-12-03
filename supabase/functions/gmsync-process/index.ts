// Reprocessa uma mensagem já recebida (por exemplo, depois de corrigir um cadastro
// ou de um erro do Claude). Aceita a chave service_role (rotinas do servidor) ou
// o login de um administrador do GMSync (botão "Ler de novo" nas telas).
import { adminClient, env, type Json, safeEqual } from "../_shared/whatsapp.ts";
import { processMessage } from "../_shared/process.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status: number, body: Json): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

async function isAdmin(token: string): Promise<boolean> {
  if (!token) return false;
  if (safeEqual(token, env("SUPABASE_SERVICE_ROLE_KEY"))) return true;
  const db = adminClient();
  const user = await db.auth.getUser(token);
  if (user.error || !user.data.user) return false;
  const profile = await db
    .from("gmsync_profiles")
    .select("role")
    .eq("user_id", user.data.user.id)
    .maybeSingle();
  return profile.data?.role === "admin";
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return reply(405, { error: "Use POST." });
  try {
    const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!(await isAdmin(bearer))) return reply(403, { error: "Acesso negado." });

    let input: Json;
    try {
      input = await request.json();
    } catch (_error) {
      return reply(400, { error: "Corpo inválido." });
    }

    // A tela conhece o id interno da mensagem; as rotinas, o id da Meta.
    let waMessageId = typeof input.wa_message_id === "string" ? input.wa_message_id : "";
    if (!waMessageId && typeof input.message_id === "string" && input.message_id) {
      const found = await adminClient()
        .from("gmsync_whatsapp_messages")
        .select("wa_message_id")
        .eq("id", input.message_id)
        .eq("direction", "in")
        .maybeSingle();
      if (found.error) throw new Error(found.error.message);
      waMessageId = found.data?.wa_message_id ?? "";
    }
    if (!waMessageId) return reply(400, { error: "Informe wa_message_id ou message_id de uma mensagem recebida." });

    await processMessage(waMessageId);
    const result = await adminClient()
      .from("gmsync_whatsapp_messages")
      .select("process_status, process_error")
      .eq("wa_message_id", waMessageId)
      .maybeSingle();
    return reply(200, {
      ok: result.data?.process_status === "done",
      process_status: result.data?.process_status ?? null,
      process_error: result.data?.process_error ?? null,
    });
  } catch (error) {
    console.error("gmsync-process", error instanceof Error ? error.message : error);
    return reply(500, { error: "Erro interno." });
  }
});
