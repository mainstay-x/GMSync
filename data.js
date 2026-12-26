"use strict";

// Camada de dados dos lançamentos e cadastros.
// Com config.js preenchido, lê e grava no Supabase; sem ele, usa dados de
// demonstração guardados no navegador. As telas usam sempre a mesma interface.
window.GMData = (function () {
  const config = window.GMSYNC_CONFIG || {};
  const remote = Boolean(config.supabaseUrl && config.supabaseAnonKey);
  const LOGIN_DOMAIN = "gmsync.mainstay-x.com.br";
  const DEMO_KEY = "gmsync-lancamentos-demo-v1";
  const BUCKET = "gmsync-whatsapp";
  const STUCK_MS = 15 * 60 * 1000; // mensagem "pending" há mais tempo que isso ficou sem leitura

  const TABLES = {
    projects: "gmsync_projects",
    categories: "gmsync_categories",
    teams: "gmsync_teams",
    senders: "gmsync_whatsapp_senders",
    entries: "gmsync_entries",
    purchases: "gmsync_purchases",
    items: "gmsync_purchase_items",
    labor: "gmsync_labor",
    stages: "gmsync_project_stages",
  };
  const KEY = { purchases: "entry_id" }; // chave de cada tabela; o padrão é "id"
  const keyOf = (name) => KEY[name] || "id";

  let client = null;
  let cache = null;

  function empty() {
    return { projects: [], categories: [], teams: [], senders: [], entries: [], purchases: [], items: [], labor: [], messages: [], stages: [], pending: [] };
  }
  function uid() {
    return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
  }
  function fail(error) {
    if (error) throw new Error(error.message || String(error));
  }

  // ---------------------------------------------------------------- demonstração
  function placeholder(label, tone) {
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450"><rect width="600" height="450" fill="${tone}"/>` +
      `<path d="M0 340 150 230l110 80 120-130 220 160v110H0z" fill="#00000014"/>` +
      `<text x="300" y="215" text-anchor="middle" font-family="sans-serif" font-size="26" fill="#00000066">${label}</text>` +
      `<text x="300" y="250" text-anchor="middle" font-family="sans-serif" font-size="15" fill="#00000050">imagem de demonstração</text></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function seed() {
    const now = Date.now();
    const ago = (hours) => new Date(now - hours * 3600000).toISOString();
    const day = (hours) => ago(hours).slice(0, 10);
    const P = { vs1: uid(), vs2: uid(), casa: uid() };
    const C = { bruto: uid(), acab: uid(), gesso: uid(), eletrica: uid(), requinte: uid() };
    const T = { ze: uid(), gesso: uid(), eletrica: uid() };
    const S = { gerson: uid(), carlos: uid() };
    const E = Array.from({ length: 9 }, uid);
    const entry = (i, sender, project, kind, summary, hours, extra) => ({
      id: E[i], message_id: null, sender_id: sender, project_id: project, kind, summary,
      text_content: null, media_path: null, occurred_on: day(hours), needs_review: false, review_reasons: [],
      created_at: ago(hours), updated_at: ago(hours), ...extra,
    });
    return {
      projects: [
        { id: P.vs1, name: "Vale do Sol 1", aliases: ["VS1"], client: "Empresa Alpha", location: "Rio de Janeiro, RJ", active: true },
        { id: P.vs2, name: "Vale do Sol 2", aliases: ["VS2"], client: "Logística Brasil", location: "Duque de Caxias, RJ", active: true },
        { id: P.casa, name: "Casa Fabiola & Julio", aliases: ["casa"], client: "", location: "", active: true },
      ],
      categories: [
        { id: C.bruto, name: "Material bruto", position: 1, active: true, guidance: "Cimento, areia, brita, tijolo, bloco, ferro, vergalhão, madeira de obra, argamassa, cal, tubos e conexões de esgoto e água." },
        { id: C.acab, name: "Acabamentos", position: 2, active: true, guidance: "Pisos, revestimentos, rejunte, tintas, massa corrida, louças e metais comuns, portas, rodapés, esquadrias." },
        { id: C.gesso, name: "Gesso", position: 3, active: true, guidance: "Placas de gesso, drywall, perfis, sancas, molduras, massa e cola de gesso." },
        { id: C.eletrica, name: "Elétrica", position: 4, active: true, guidance: "Fios, cabos, eletrodutos, disjuntores, quadros, tomadas, interruptores e lâmpadas comuns." },
        { id: C.requinte, name: "Requinte", position: 5, active: true, guidance: "Itens de alto padrão que valorizam o imóvel: spots e trilhos de luz, fitas de LED decorativas, torneiras gourmet, fechadura eletrônica, cubas e metais de design, automação." },
      ],
      teams: [
        { id: T.ze, name: "Equipe do Zé", aliases: ["Zé", "pedreiros"], active: true },
        { id: T.gesso, name: "Gesseiros", aliases: ["gesso"], active: true },
        { id: T.eletrica, name: "Eletricistas", aliases: ["elétrica"], active: true },
      ],
      senders: [
        { id: S.gerson, name: "Gerson", phone: "5521999990001", active: true },
        { id: S.carlos, name: "Carlos", phone: "5521999990002", active: true },
      ],
      entries: [
        entry(0, S.carlos, null, "purchase", "Nota da Casa das Tintas e Elétrica", 2, {
          media_path: placeholder("Foto da nota", "#efe9dc"), text_content: "nota de hoje",
          needs_review: true, review_reasons: ["obra não identificada", "item sem categoria"],
        }),
        entry(1, S.carlos, P.vs1, "labor", "Diárias da semana", 5, {
          text_content: "Paguei quatro diárias pro Zé e duas pro Tonho do telhado, tudo na Vale do Sol 1.",
          media_path: "audio-demo", needs_review: true, review_reasons: ["equipe não cadastrada", "valor da mão de obra não informado"],
        }),
        entry(2, S.gerson, P.vs1, "purchase", "Nota do Depósito Central", 26, {
          media_path: placeholder("Foto da nota", "#e9ecef"), text_content: "material da laje VS1",
        }),
        entry(3, S.gerson, P.vs2, "purchase", "Nota da Gesso & Cia", 50, { media_path: placeholder("Foto da nota", "#ece6ee") }),
        entry(4, S.carlos, P.vs2, "labor", "Gesseiros, forro do 2º andar", 52, { text_content: "Três diárias dos gesseiros, 540 reais, Vale do Sol 2." , media_path: "audio-demo" }),
        entry(5, S.carlos, P.vs1, "photo", "Laje concretada", 27, { media_path: placeholder("Laje", "#dfe6e4"), text_content: "laje VS1 concretada" }),
        entry(6, S.carlos, P.vs1, "photo", "Alvenaria do térreo", 74, { media_path: placeholder("Alvenaria", "#e6e0d6") }),
        entry(7, S.gerson, P.vs2, "photo", "Forro de gesso em andamento", 51, { media_path: placeholder("Forro", "#e3e3ea") }),
        entry(8, S.gerson, P.vs1, "diary", "Chuva forte parou a concretagem às 15h", 30, {
          text_content: "Chuva forte parou a concretagem às 15h. Retomamos amanhã cedo.",
        }),
      ],
      purchases: [
        { entry_id: E[0], supplier: "Casa das Tintas e Elétrica", document_number: "CF 88213", purchase_date: day(2), total: 1262.4 },
        { entry_id: E[2], supplier: "Depósito Central", document_number: "NF 4471", purchase_date: day(26), total: 2390 },
        { entry_id: E[3], supplier: "Gesso & Cia", document_number: "NF 902", purchase_date: day(50), total: 1180 },
      ],
      items: [
        { id: uid(), entry_id: E[0], position: 1, description: "Tinta acrílica fosca 18 L", quantity: 2, unit: "lt", unit_price: 289.9, total: 579.8, category_id: C.acab },
        { id: uid(), entry_id: E[0], position: 2, description: "Spot de embutir LED 7 W", quantity: 12, unit: "un", unit_price: 34.9, total: 418.8, category_id: C.requinte },
        { id: uid(), entry_id: E[0], position: 3, description: "Cabo flexível 2,5 mm 100 m", quantity: 1, unit: "rl", unit_price: 189, total: 189, category_id: C.eletrica },
        { id: uid(), entry_id: E[0], position: 4, description: "Kit suporte SX-40", quantity: 2, unit: "un", unit_price: 37.4, total: 74.8, category_id: null },
        { id: uid(), entry_id: E[2], position: 1, description: "Cimento CP II 50 kg", quantity: 40, unit: "sc", unit_price: 36, total: 1440, category_id: C.bruto },
        { id: uid(), entry_id: E[2], position: 2, description: "Areia média", quantity: 5, unit: "m³", unit_price: 130, total: 650, category_id: C.bruto },
        { id: uid(), entry_id: E[2], position: 3, description: "Vergalhão CA-50 10 mm", quantity: 10, unit: "br", unit_price: 30, total: 300, category_id: C.bruto },
        { id: uid(), entry_id: E[3], position: 1, description: "Placa de gesso 60×60", quantity: 200, unit: "un", unit_price: 4.9, total: 980, category_id: C.gesso },
        { id: uid(), entry_id: E[3], position: 2, description: "Cola de gesso 5 kg", quantity: 8, unit: "sc", unit_price: 25, total: 200, category_id: C.gesso },
      ],
      labor: [
        { id: uid(), entry_id: E[1], team_id: T.ze, team_heard: null, description: "4 diárias", amount: 800, days: 4 },
        { id: uid(), entry_id: E[1], team_id: null, team_heard: "Tonho do telhado", description: "2 diárias", amount: null, days: 2 },
        { id: uid(), entry_id: E[4], team_id: T.gesso, team_heard: null, description: "Forro do 2º andar", amount: 540, days: 3 },
      ],
      messages: [
        {
          id: uid(), sender_id: S.gerson, type: "image", body: "nota do eletricista", transcript: null,
          media_path: placeholder("Foto da nota", "#f0e4e4"), process_status: "error",
          process_error: "Limite de uso do Claude atingido; reprocessar depois.", created_at: ago(1),
        },
      ],
    };
  }

  function loadDemo() {
    try {
      const saved = JSON.parse(localStorage.getItem(DEMO_KEY));
      if (saved && saved.entries) return { ...empty(), ...saved };
    } catch (_error) { /* dados corrompidos: recomeça do exemplo */ }
    const fresh = { ...empty(), ...seed() };
    localStorage.setItem(DEMO_KEY, JSON.stringify(fresh));
    return fresh;
  }
  function persistDemo() {
    localStorage.setItem(DEMO_KEY, JSON.stringify(cache));
  }

  // ---------------------------------------------------------------- Supabase
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = src;
      tag.onload = resolve;
      tag.onerror = () => reject(new Error("Não foi possível carregar a biblioteca do Supabase."));
      document.head.appendChild(tag);
    });
  }
  const ready = remote
    ? loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js").then(() => {
      client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true },
      });
    })
    : Promise.resolve();

  async function loadRemote() {
    const simple = ["projects", "categories", "teams", "senders"];
    const entryRows = () => client
      .from(TABLES.entries)
      .select("*, purchase:gmsync_purchases(*), items:gmsync_purchase_items(*), labor:gmsync_labor(*)")
      .order("created_at", { ascending: false });
    const [lists, entries, photos] = await Promise.all([
      Promise.all(simple.map((name) => client.from(TABLES[name]).select("*").order("name"))),
      entryRows().neq("kind", "photo").limit(500),
      entryRows().eq("kind", "photo").limit(1000),
    ]);
    const stuckBefore = new Date(Date.now() - STUCK_MS).toISOString();
    const messages = await client
      .from("gmsync_whatsapp_messages")
      .select("id, sender_id, type, body, transcript, media_path, process_status, process_error, created_at")
      .eq("direction", "in")
      .or(`process_status.in.(error,awaiting_transcription),and(process_status.eq.pending,created_at.lt.${stuckBefore})`)
      .order("created_at", { ascending: false })
      .limit(100);
    fail(messages.error);
    const stages = await client.from(TABLES.stages).select("*").order("position");
    fail(stages.error);
    const pending = await client.from("gmsync_corex_pending").select("id, prepared, created_at").order("created_at", { ascending: false }).limit(300);
    fail(pending.error);
    const next = empty();
    next.pending = pending.data;
    next.messages = messages.data;
    next.stages = stages.data;
    lists.forEach((result, index) => {
      fail(result.error);
      next[simple[index]] = result.data;
    });
    fail(entries.error);
    fail(photos.error);
    for (const row of [...entries.data, ...photos.data].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))) {
      const { purchase, items, labor, ...entry } = row;
      next.entries.push(entry);
      const purchases = Array.isArray(purchase) ? purchase : purchase ? [purchase] : [];
      next.purchases.push(...purchases);
      next.items.push(...(items || []));
      next.labor.push(...(labor || []));
    }
    return next;
  }

  // ---------------------------------------------------------------- interface
  async function load() {
    await ready;
    cache = remote ? await loadRemote() : loadDemo();
    return cache;
  }

  /** Cria ou atualiza uma linha e devolve a linha gravada. */
  async function save(name, row) {
    const key = keyOf(name);
    let saved;
    if (remote) {
      const result = await client.from(TABLES[name]).upsert(row).select().single();
      fail(result.error);
      saved = result.data;
    } else {
      saved = { ...row };
      if (!saved[key]) saved[key] = uid();
      if (!saved.created_at) saved.created_at = new Date().toISOString();
    }
    const list = cache[name];
    const index = list.findIndex((item) => item[key] === saved[key]);
    if (index >= 0) list[index] = { ...list[index], ...saved };
    else list.unshift(saved);
    if (!remote) persistDemo();
    return saved;
  }

  /** Troca todas as linhas filhas de um lançamento (itens da nota ou mão de obra). */
  async function replaceChildren(name, entryId, rows) {
    const clean = rows.map((row) => ({ ...row, entry_id: entryId }));
    if (remote) {
      fail((await client.from(TABLES[name]).delete().eq("entry_id", entryId)).error);
      if (clean.length) {
        const result = await client.from(TABLES[name]).insert(clean.map(({ id: _id, ...row }) => row)).select();
        fail(result.error);
        cache[name] = cache[name].filter((row) => row.entry_id !== entryId).concat(result.data);
        return;
      }
      cache[name] = cache[name].filter((row) => row.entry_id !== entryId);
      return;
    }
    cache[name] = cache[name]
      .filter((row) => row.entry_id !== entryId)
      .concat(clean.map((row) => ({ ...row, id: row.id || uid() })));
    persistDemo();
  }

  async function remove(name, id) {
    const key = keyOf(name);
    if (remote) {
      fail((await client.from(TABLES[name]).delete().eq(key, id)).error);
    }
    cache[name] = cache[name].filter((row) => row[key] !== id);
    // O banco faz o mesmo por conta própria (on delete cascade / set null).
    if (name === "entries") {
      for (const child of ["purchases", "items", "labor"]) {
        cache[child] = cache[child].filter((row) => row.entry_id !== id);
      }
    }
    if (name === "projects") cache.stages = cache.stages.filter((row) => row.project_id !== id);
    const reference = { projects: ["entries", "project_id"], categories: ["items", "category_id"], teams: ["labor", "team_id"], senders: ["entries", "sender_id"] }[name];
    if (reference) {
      cache[reference[0]].forEach((row) => {
        if (row[reference[1]] === id) row[reference[1]] = null;
      });
    }
    if (!remote) persistDemo();
  }

  /** Endereço para exibir uma foto ou tocar um áudio guardado. */
  async function mediaUrl(path) {
    if (!path || path === "audio-demo") return null;
    if (!remote) return path;
    const result = await client.storage.from(BUCKET).createSignedUrl(path, 3600);
    return result.error ? null : result.data.signedUrl;
  }

  // ---------------------------------------------------------------- obras (telas de obra)
  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
  const numOrNull = (value) => (value === "" || value == null || Number.isNaN(Number(value)) ? null : Number(value));

  /** Obra no formato das telas (o mesmo do protótipo), a partir da linha do banco. */
  function projectView(row) {
    const activities = cache.stages
      .filter((stage) => stage.project_id === row.id)
      .sort((a, b) => (a.position || 0) - (b.position || 0))
      .map((stage) => {
        const activity = [stage.wbs || "", stage.name, stage.discipline || "", stage.responsible || "", stage.start_date || "", stage.end_date || "",
          Number(stage.weight) || 0, Number(stage.planned_pct) || 0, Number(stage.actual_pct) || 0];
        if (typeof stage.done === "boolean") activity[9] = stage.done;
        return activity;
      });
    const cadastro = row.cadastro && Object.keys(row.cadastro).length ? row.cadastro : null;
    return {
      id: row.id, name: row.name, client: row.client || "", manager: row.manager || "", location: row.location || "",
      start: row.start_date || null, end: row.end_date || null, budget: Number(row.budget) || 0, cost: Number(row.actual_cost) || 0,
      planned: Number(row.planned_pct) || 0, actual: Number(row.actual_pct) || 0, activities, ...(cadastro ? { cadastro } : {}),
    };
  }
  function projectViews() {
    return cache ? cache.projects.map(projectView) : [];
  }

  /** Grava a obra e as etapas. Devolve o id gravado (o banco cria o id de obra nova). */
  async function saveProject(view) {
    const row = {
      name: view.name, client: view.client || null, manager: view.manager || null, location: view.location || null,
      phase: view.cadastro?.fase || null, start_date: view.start || null, end_date: view.end || null,
      budget: numOrNull(view.budget), actual_cost: numOrNull(view.cost), planned_pct: numOrNull(view.planned), actual_pct: numOrNull(view.actual),
      cadastro: view.cadastro || {}, updated_at: new Date().toISOString(),
    };
    if (isUuid(view.id)) row.id = view.id;
    const stages = (view.activities || []).map((a, index) => ({
      position: index + 1, wbs: a[0] || null, name: a[1] || "Etapa", discipline: a[2] || null, responsible: a[3] || null,
      start_date: a[4] || null, end_date: a[5] || null, weight: numOrNull(a[6]), planned_pct: numOrNull(a[7]), actual_pct: numOrNull(a[8]),
      done: typeof a[9] === "boolean" ? a[9] : null,
    }));
    // Atualiza a tela na hora; o banco confirma em seguida.
    if (row.id) {
      const index = cache.projects.findIndex((item) => item.id === row.id);
      if (index >= 0) cache.projects[index] = { ...cache.projects[index], ...row };
      cache.stages = cache.stages.filter((stage) => stage.project_id !== row.id).concat(stages.map((stage) => ({ ...stage, project_id: row.id })));
    }
    const saved = await client.from(TABLES.projects).upsert(row).select().single();
    fail(saved.error);
    const id = saved.data.id;
    fail((await client.from(TABLES.stages).delete().eq("project_id", id)).error);
    let savedStages = [];
    if (stages.length) {
      const inserted = await client.from(TABLES.stages).insert(stages.map((stage) => ({ ...stage, project_id: id }))).select();
      fail(inserted.error);
      savedStages = inserted.data;
    }
    const index = cache.projects.findIndex((item) => item.id === id);
    if (index >= 0) cache.projects[index] = saved.data; else cache.projects.push(saved.data);
    cache.stages = cache.stages.filter((stage) => stage.project_id !== id).concat(savedStages);
    return id;
  }

  /** Pede ao servidor para ler de novo uma mensagem do WhatsApp e recarrega os dados. */
  async function reprocess(messageId) {
    if (!remote) throw new Error("Ler de novo só funciona com o banco de dados ligado.");
    const result = await client.functions.invoke("gmsync-process", { body: { message_id: messageId } });
    if (result.error) {
      let detail = result.error.message;
      try { detail = (await result.error.context.json()).error || detail; } catch (_error) { /* sem corpo */ }
      throw new Error(detail);
    }
    await load();
    return result.data;
  }

  async function approvePending(ids) {
    fail((await client.rpc("gmsync_corex_approve", { p_ids: ids })).error);
    await load();
  }
  async function rejectPending(ids) {
    fail((await client.from("gmsync_corex_pending").delete().in("id", ids)).error);
    await load();
  }

  async function loadPlan(projectId) {
    if (!remote) return null;
    const result = await client.from("gmsync_action_plans").select("plan, created_at").eq("project_id", projectId).maybeSingle();
    fail(result.error);
    return result.data;
  }
  async function generatePlan(projectId) {
    if (!remote) throw new Error("O plano de ação só funciona com o banco de dados ligado.");
    const result = await client.functions.invoke("gmsync-plano", { body: { project_id: projectId } });
    if (result.error) {
      let detail = result.error.message;
      try { detail = (await result.error.context.json()).erro || detail; } catch (_error) { detail = result.error.message; }
      throw new Error(detail);
    }
    return result.data;
  }

  /** Conversas do WhatsApp com quem usa o GMSync (só o founder, com a senha digitada há pouco). */
  async function conversations() {
    const result = await client.functions.invoke("gmsync-conversas", { body: {} });
    if (result.error) {
      let detail = result.error.message;
      try { detail = (await result.error.context.json()).erro || detail; } catch (_error) { detail = result.error.message; }
      throw new Error(detail);
    }
    return result.data.conversas;
  }

  async function signIn(username, password) {
    await ready;
    const email = `${String(username).trim().toLowerCase()}@${LOGIN_DOMAIN}`;
    const result = await client.auth.signInWithPassword({ email, password });
    if (!result.error) profileCache = null;
    return !result.error;
  }
  /** Perfil de quem entrou: usuário e papel (founder, admin, viewer). */
  let profileCache = null;
  async function profile() {
    if (!remote) return { username: "gerson", role: "admin" };
    if (profileCache) return profileCache;
    await ready;
    const { data: auth } = await client.auth.getUser();
    if (!auth?.user) return null;
    const result = await client.from("gmsync_profiles").select("username, display_name, role").eq("user_id", auth.user.id).maybeSingle();
    fail(result.error);
    profileCache = result.data;
    return profileCache;
  }
  /** Pede a senha de novo (área de investidores). */
  async function reauth(password) {
    const me = await profile();
    if (!me) return false;
    return signIn(me.username, password);
  }
  /** Consulta direta ao banco, para as telas que leem tabelas próprias. */
  async function query(table, build) {
    await ready;
    let request = client.from(table).select("*");
    if (build) request = build(request);
    const result = await request;
    fail(result.error);
    return result.data;
  }

  /** Altera linhas de uma tabela (usado pela importação de planilha). */
  async function patch(table, column, value, values) {
    await ready;
    const result = await client.from(table).update(values).eq(column, value);
    fail(result.error);
  }

  async function signOut() {
    profileCache = null;
    await ready;
    if (client) await client.auth.signOut();
  }
  async function hasSession() {
    await ready;
    if (!client) return false;
    const result = await client.auth.getSession();
    return Boolean(result.data.session);
  }
  function resetDemo() {
    localStorage.removeItem(DEMO_KEY);
    cache = null;
  }

  return {
    remote,
    get cache() { return cache; },
    load, save, replaceChildren, remove, approvePending, rejectPending, loadPlan, generatePlan, mediaUrl, reprocess, projectViews, saveProject, signIn, signOut, hasSession, resetDemo,
    profile, reauth, query, patch, conversations,
  };
})();
