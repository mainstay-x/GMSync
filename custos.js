"use strict";

window.GMCustos = (function () {
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const qty = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
  const dec = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const day = (d) => (d ? d.split("-").reverse().join("/") : "—");

  let catalog = null;
  const byProject = {};
  const loading = {};

  async function loadCatalog() {
    const [units, groups, stages, rates] = await Promise.all([
      GMData.query("gmsync_units", (q) => q.order("position")),
      GMData.query("gmsync_cost_groups", (q) => q.order("position")),
      GMData.query("gmsync_work_stages", (q) => q.order("position")),
      GMData.query("gmsync_labor_rates", (q) => q.order("position")),
    ]);
    catalog = {
      units: Object.fromEntries(units.map((u) => [u.code, u])),
      groups, stages, rates,
      group: Object.fromEntries(groups.map((g) => [g.code, g])),
      stage: Object.fromEntries(stages.map((s) => [s.code, s])),
      rate: Object.fromEntries(rates.map((r) => [r.code, r])),
    };
  }

  async function loadProject(id) {
    if (!catalog) await loadCatalog();
    const [budget, quotes] = await Promise.all([
      GMData.query("gmsync_budget_lines", (q) => q.eq("project_id", id).order("position")),
      GMData.query("gmsync_quotes", (q) => q.eq("project_id", id).order("position")),
    ]);
    const quoteItems = quotes.length
      ? await GMData.query("gmsync_quote_items", (q) => q.in("quote_id", quotes.map((x) => x.id)).order("position"))
      : [];
    byProject[id] = { budget, quotes, quoteItems };
  }

  async function ensureLoaded(id) {
    if (!byProject[id] || byProject[id].error || !catalog) await loadProject(id);
    return byProject[id];
  }

  function ensure(id) {
    if (!GMData.remote) return "demo";
    if (byProject[id] && catalog) return "ok";
    if (!loading[id]) {
      loading[id] = loadProject(id)
        .catch((error) => { byProject[id] = { error: error.message }; })
        .finally(() => { delete loading[id]; if (typeof render === "function") render(); });
    }
    return "loading";
  }

  function unitLabel(code) {
    if (!code) return `<span class="cx-flag">sem unidade</span>`;
    const u = catalog?.units[code];
    return u ? esc(u.symbol) : `<span class="cx-flag">${esc(code)}?</span>`;
  }
  const amount = (n, unit) => `${qty.format(Number(n) || 0)} ${unitLabel(unit)}`;

  const NF_GROUPS = ["material", "equipamentos", "despesa_operacional"];
  /** O que falta em uma linha de custo, calculado a partir dos próprios dados. */
  function autoReasons(line) {
    const out = [];
    if (line.quantity == null || line.quantity === "") out.push("quantidade não informada");
    if (!line.unit) out.push("unidade não informada");
    else if (line.unit === "lote") out.push("comprado como lote: detalhar as peças e quantidades");
    else if (catalog && !catalog.units[line.unit]) out.push(`unidade "${line.unit}" fora da lista`);
    if (line.unit_price == null || line.unit_price === "") out.push("valor unitário não informado");
    if (!line.who) out.push(line.kind === "labor" ? "equipe ou profissional não informado" : "fornecedor não informado");
    if (line.kind === "purchase" && NF_GROUPS.includes(line.group) && !line.document) out.push("nota fiscal não informada");
    if (!line.group) out.push("grupo de custo não informado");
    if (!line.stage) out.push("etapa da obra não informada");
    return out;
  }

  /** Linhas de custo realizadas da obra, a partir dos lançamentos. */
  function costLines(projectId) {
    const cache = GMData.cache;
    if (!cache) return [];
    const entries = cache.entries.filter((e) => e.project_id === projectId);
    const lines = [];
    for (const entry of entries) {
      const purchase = cache.purchases.find((p) => p.entry_id === entry.id);
      const base = { entry, entryId: entry.id, owner: entry.owner || "", note: entry.review_note || "", manual: entry.review_reasons || [] };
      for (const item of cache.items.filter((i) => i.entry_id === entry.id)) {
        lines.push({
          ...base, kind: "purchase", lineId: item.id,
          date: purchase?.purchase_date || entry.occurred_on, description: item.description, quantity: item.quantity, unit: item.unit,
          unit_price: item.unit_price, total: Number(item.total) || 0, group: item.group_code, stage: item.stage_code,
          house: item.house, who: purchase?.supplier || "", document: purchase?.document_number || "",
        });
      }
      for (const labor of cache.labor.filter((l) => l.entry_id === entry.id)) {
        const team = cache.teams.find((t) => t.id === labor.team_id);
        lines.push({
          ...base, kind: "labor", lineId: labor.id,
          date: entry.occurred_on, description: labor.description, quantity: labor.quantity, unit: labor.unit,
          unit_price: labor.unit_price, total: Number(labor.amount) || 0, group: labor.group_code || "mao_de_obra", stage: labor.stage_code,
          house: labor.house, who: team?.name || labor.team_heard || "", document: "",
        });
      }
    }
    for (const line of lines) {
      line.auto = autoReasons(line);
      line.reasons = [...line.manual, ...line.auto];
      line.review = line.reasons.length > 0;
    }
    return lines.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }

  function sumBy(lines, key) {
    const out = {};
    for (const line of lines) out[line[key] || "—"] = (out[line[key] || "—"] || 0) + line.total;
    return out;
  }

  function budgetRows(id) {
    return byProject[id].budget.map((line) => {
      const rate = catalog.rate[line.service_code];
      const price = line.unit_price != null ? Number(line.unit_price) : Number(rate?.price) || 0;
      const quantity = Number(line.quantity) || 0;
      return { ...line, rate, price, quantity, total: quantity * price, stage: rate?.stage_code };
    });
  }

  function areaOf(p) {
    return Number(p.cadastro?.area_construida) || 0;
  }

  function waiting(state, id) {
    if (state === "demo") return `<div class="panel"><div class="empty">Custos, orçamento e cotações aparecem com o banco de dados ligado.</div></div>`;
    if (state === "loading") return `<div class="panel"><div class="empty">Carregando…</div></div>`;
    if (byProject[id]?.error) return `<div class="panel"><div class="empty">Não foi possível carregar: ${esc(byProject[id].error)}</div></div>`;
    return null;
  }

  function kpi(label, value, note) {
    return `<div class="kpi-card"><div class="kpi-top"><span>${label}</span></div><strong class="kpi-value">${value}</strong>${note ? `<div class="kpi-note">${note}</div>` : ""}</div>`;
  }

  function costsView(p) {
    const state = ensure(p.id);
    const wait = waiting(state, p.id);
    if (wait) return wait;
    const lines = costLines(p.id);
    const total = lines.reduce((s, l) => s + l.total, 0);
    const area = areaOf(p);
    const groups = sumBy(lines, "group");
    const stages = sumBy(lines, "stage");
    const reviews = lines.filter((l) => l.review).length;
    const groupRows = catalog.groups
      .map((g) => [g.name, groups[g.code] || 0])
      .filter(([, v]) => v)
      .map(([name, v]) => `<tr><td>${esc(name)}</td><td class="num">${brl.format(v)}</td><td class="num">${pct.format(total ? v / total : 0)}</td><td><div class="progress"><span style="width:${total ? (v / total) * 100 : 0}%"></span></div></td></tr>`)
      .join("");
    const stageRows = catalog.stages
      .map((s) => [s.name, stages[s.code] || 0])
      .concat(stages["—"] ? [["Sem etapa", stages["—"]]] : [])
      .filter(([, v]) => v)
      .map(([name, v]) => `<tr><td>${esc(name)}</td><td class="num">${brl.format(v)}</td><td class="num">${area ? brl.format(v / area) + "/m²" : "—"}</td></tr>`)
      .join("");
    const detail = lines.map((l) => `<tr class="${l.review ? "cx-review" : ""}">
      <td>${day(l.date)}</td>
      <td><div class="table-main"><strong>${esc(l.description)}</strong><span>${esc(l.who || (l.kind === "labor" ? "Equipe não informada" : "Fornecedor não informado"))}${l.document ? ` · NF ${esc(l.document)}` : ""}${l.house ? ` · Casa ${esc(l.house)}` : ""}</span>${l.reasons.length ? `<span class="cx-reasons">Falta: ${l.reasons.map(esc).join(" · ")}${l.owner ? ` — responsável: ${esc(l.owner)}` : ""}</span>` : ""}${l.note ? `<span class="cx-sub">Resposta: ${esc(l.note)}</span>` : ""}</div></td>
      <td class="num">${l.quantity != null ? amount(l.quantity, l.unit) : `<span class="cx-flag">sem quantidade</span>`}</td>
      <td class="num">${l.unit_price != null ? brl.format(l.unit_price) : "—"}</td>
      <td class="num"><strong>${brl.format(l.total)}</strong></td>
      <td>${esc(catalog.group[l.group]?.name || "Sem grupo")}</td>
      <td>${esc(catalog.stage[l.stage]?.name || "Sem etapa")}</td></tr>`).join("");
    return `<div class="kpi-grid cx-kpis">
        ${kpi("Custo realizado", brl.format(total), `${lines.length} lançamento(s)`)}
        ${kpi("Custo por m² construído", area ? brl.format(total / area) : "—", area ? `${qty.format(area)} m² construídos` : "Área construída não cadastrada")}
        ${kpi("Material", brl.format(groups.material || 0))}
        ${kpi("Mão de obra", brl.format(groups.mao_de_obra || 0))}
        ${kpi("A conferir", String(reviews), "lançamentos com pendência")}
      </div>
      <div class="grid-equal cx-grid">
        <div class="panel"><div class="panel-head"><div><h3>Por grupo de custo</h3><p>Onde o dinheiro foi gasto</p></div></div>
          <div class="table-wrap"><table class="cx-table"><thead><tr><th>Grupo</th><th class="num">Total</th><th class="num">%</th><th></th></tr></thead><tbody>${groupRows || `<tr><td colspan="4">Sem lançamentos.</td></tr>`}</tbody></table></div></div>
        <div class="panel"><div class="panel-head"><div><h3>Por etapa da obra</h3><p>Valor gasto e custo por m² construído</p></div></div>
          <div class="table-wrap"><table class="cx-table"><thead><tr><th>Etapa</th><th class="num">Total</th><th class="num">Por m²</th></tr></thead><tbody>${stageRows || `<tr><td colspan="3">Sem lançamentos.</td></tr>`}</tbody></table></div></div>
      </div>
      <div class="panel"><div class="panel-head"><div><h3>Lançamentos de custo</h3><p>Quantidade sempre com unidade; linhas em destaque têm pendência para conferir</p></div></div>
        <div class="table-wrap"><table class="cx-table"><thead><tr><th>Data</th><th>Descrição</th><th class="num">Quantidade</th><th class="num">Valor unitário</th><th class="num">Total</th><th>Grupo</th><th>Etapa</th></tr></thead><tbody>${detail || `<tr><td colspan="7">Sem lançamentos.</td></tr>`}</tbody></table></div></div>`;
  }

  function budgetView(p) {
    const state = ensure(p.id);
    const wait = waiting(state, p.id);
    if (wait) return wait;
    const rows = budgetRows(p.id);
    if (!rows.length) return `<div class="panel"><div class="empty">Esta obra ainda não tem orçamento de mão de obra.</div></div>`;
    const total = rows.reduce((s, r) => s + r.total, 0);
    const area = areaOf(p);
    const paid = costLines(p.id).filter((l) => l.group === "mao_de_obra");
    const paidTotal = paid.reduce((s, l) => s + l.total, 0);
    const paidByStage = sumBy(paid, "stage");
    const services = catalog.rates
      .map((rate) => {
        const list = rows.filter((r) => r.service_code === rate.code);
        if (!list.length) return "";
        const q = list.reduce((s, r) => s + r.quantity, 0);
        const t = list.reduce((s, r) => s + r.total, 0);
        const detail = list.map((r) => `<tr><td>${esc(r.house ? "Casa " + r.house : "Todas")}</td><td>${esc(r.floor || "—")}</td><td>${esc(r.location || "")}${r.material ? `<span class="cx-sub">${esc(r.material)}</span>` : ""}</td>
          <td class="num">${r.length_m != null ? `${dec.format(r.length_m)} m${r.sides != null ? ` × ${qty.format(r.sides)} lado(s)` : ""} × ${dec.format(r.height_m)} m` : "medida direta"}</td>
          <td class="num">${amount(r.quantity, rate.unit)}</td><td class="num">${brl.format(r.total)}</td></tr>`).join("");
        return `<details class="cx-service"><summary><span>${esc(rate.service)}</span><span class="num">${amount(q, rate.unit)}</span><span class="num">${brl.format(rate.price)}/${unitLabel(rate.unit)}</span><span class="num"><strong>${brl.format(t)}</strong></span></summary>
          <div class="table-wrap"><table class="cx-table"><thead><tr><th>Casa</th><th>Andar</th><th>Local</th><th class="num">Medida</th><th class="num">Quantidade</th><th class="num">Total</th></tr></thead><tbody>${detail}</tbody></table></div></details>`;
      })
      .join("");
    const byStage = {};
    rows.forEach((r) => { byStage[r.stage || "—"] = (byStage[r.stage || "—"] || 0) + r.total; });
    const compare = catalog.stages
      .filter((s) => byStage[s.code] || paidByStage[s.code])
      .map((s) => {
        const b = byStage[s.code] || 0, pd = paidByStage[s.code] || 0;
        return `<tr><td>${esc(s.name)}</td><td class="num">${brl.format(b)}</td><td class="num">${brl.format(pd)}</td><td class="num">${b ? pct.format(pd / b) : "—"}</td><td class="num ${b - pd < 0 ? "delta-down" : ""}">${brl.format(b - pd)}</td></tr>`;
      })
      .join("");
    return `<div class="kpi-grid cx-kpis">
        ${kpi("Orçamento de mão de obra", brl.format(total), "tabela padrão de preços")}
        ${kpi("Por m² construído", area ? brl.format(total / area) : "—", area ? `${qty.format(area)} m²` : "")}
        ${kpi("Mão de obra paga", brl.format(paidTotal), pct.format(total ? paidTotal / total : 0) + " do orçado")}
        ${kpi("Saldo a pagar", brl.format(total - paidTotal))}
      </div>
      <div class="panel"><div class="panel-head"><div><h3>Orçado por serviço</h3><p>Clique em um serviço para ver cada medição: casa, andar, local, medida e quantidade</p></div></div>
        <div class="cx-services"><div class="cx-service-head"><span>Serviço</span><span class="num">Quantidade</span><span class="num">Preço padrão</span><span class="num">Total</span></div>${services}
        <div class="cx-service-total"><span>Total</span><span></span><span></span><span class="num"><strong>${brl.format(total)}</strong></span></div></div></div>
      <div class="panel"><div class="panel-head"><div><h3>Orçado × pago por etapa</h3><p>Pagamentos de mão de obra sem etapa informada ficam em "Geral da obra"</p></div></div>
        <div class="table-wrap"><table class="cx-table"><thead><tr><th>Etapa</th><th class="num">Orçado</th><th class="num">Pago</th><th class="num">% pago</th><th class="num">Saldo</th></tr></thead><tbody>${compare}</tbody></table></div></div>`;
  }

  function quotesView(p) {
    const state = ensure(p.id);
    const wait = waiting(state, p.id);
    if (wait) return wait;
    const { quotes, quoteItems } = byProject[p.id];
    if (!quotes.length) return `<div class="panel"><div class="empty">Nenhuma cotação registrada para esta obra.</div></div>`;
    const keys = [...new Set(quoteItems.map((i) => i.item_key))];
    const groups = [];
    for (const key of keys) {
      const items = quoteItems.filter((i) => i.item_key === key);
      const suppliers = items.map((i) => quotes.find((q) => q.id === i.quote_id));
      const groupKey = suppliers.map((s) => s.id).sort().join("|");
      let group = groups.find((g) => g.key === groupKey);
      if (!group) groups.push((group = { key: groupKey, suppliers: quotes.filter((q) => suppliers.includes(q)), keys: [] }));
      group.keys.push(key);
    }
    return groups.map((group) => {
      const sup = group.suppliers;
      const refQty = {};
      const head = sup.map((s) => `<th class="num" colspan="2">${esc(s.supplier)}</th>`).join("");
      const sub = sup.map(() => `<th class="num">Qtd. cotada</th><th class="num">Preço unit.</th>`).join("");
      const totals = Object.fromEntries(sup.map((s) => [s.id, { own: 0, ref: 0, missing: 0 }]));
      const body = group.keys.map((key) => {
        const items = quoteItems.filter((i) => i.item_key === key);
        const first = items[0];
        refQty[key] = Math.max(...items.map((i) => Number(i.quantity) || 0));
        const prices = items.filter((i) => i.unit_price != null).map((i) => Number(i.unit_price));
        const best = prices.length > 1 ? Math.min(...prices) : null;
        const cells = sup.map((s) => {
          const it = items.find((i) => i.quote_id === s.id);
          if (!it) return `<td class="num">—</td><td class="num">—</td>`;
          const price = it.unit_price != null ? Number(it.unit_price) : null;
          if (price == null) totals[s.id].missing++;
          else { totals[s.id].own += price * (Number(it.quantity) || 0); totals[s.id].ref += price * refQty[key]; }
          return `<td class="num">${amount(it.quantity, it.unit)}</td><td class="num ${best != null && price === best ? "cx-best" : ""}">${price == null ? `<span class="cx-flag">sem preço</span>` : brl.format(price)}</td>`;
        }).join("");
        return `<tr><td>${esc(first.description)}</td><td class="num">${amount(refQty[key], first.unit)}</td>${cells}</tr>`;
      }).join("");
      const priced = sup.filter((s) => !totals[s.id].missing);
      const bestRef = priced.length > 1 ? Math.min(...priced.map((s) => totals[s.id].ref)) : null;
      const foot = sup.map((s) => {
        const t = totals[s.id];
        if (t.missing) return `<td class="num" colspan="2"><span class="cx-flag">${t.missing} item(ns) sem preço</span></td>`;
        return `<td class="num" colspan="2"><div class="cx-tot ${bestRef != null && t.ref === bestRef ? "cx-best" : ""}"><strong>${brl.format(t.ref)}</strong><span>na mesma quantidade</span><span>${brl.format(t.own)} na quantidade cotada</span></div></td>`;
      }).join("");
      const savings = bestRef != null ? Math.max(...priced.map((s) => totals[s.id].ref)) - bestRef : 0;
      const winner = bestRef != null ? priced.find((s) => totals[s.id].ref === bestRef) : null;
      return `<div class="panel"><div class="panel-head"><div><h3>${sup.map((s) => esc(s.supplier)).join(" × ")}</h3><p>${esc(sup.map((s) => s.notes).filter(Boolean)[0] || "")}</p></div>
          ${winner ? `<span class="status saudável">${esc(winner.supplier)} mais barato · economia de ${brl.format(savings)}</span>` : ""}</div>
        <div class="table-wrap"><table class="cx-table"><thead><tr><th>Material</th><th class="num">Qtd. de referência</th>${head}</tr><tr><th></th><th></th>${sub}</tr></thead>
        <tbody>${body}</tbody><tfoot><tr><td><strong>Total</strong></td><td></td>${foot}</tr></tfoot></table></div></div>`;
    }).join("");
  }

  function reset() {
    Object.keys(byProject).forEach((k) => delete byProject[k]);
  }

  return { costsView, budgetView, quotesView, reset, costLines, autoReasons, ensureLoaded, data: (id) => byProject[id], catalog: () => catalog };
})();
