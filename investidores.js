"use strict";

window.GMInvest = (function () {
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const pct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const day = (d) => (d ? d.split("-").reverse().join("/") : "—");
  const UNLOCK_MS = 14 * 60 * 1000;

  let unlockedUntil = 0;
  let data = null;
  let timer = null;
  let message = "";
  let busy = false;

  function lock(note) {
    unlockedUntil = 0;
    data = null;
    message = note || "";
    clearTimeout(timer);
  }
  const isUnlocked = () => Date.now() < unlockedUntil && data;

  async function unlock(password) {
    busy = true;
    message = "";
    try {
      const ok = await GMData.reauth(password);
      if (!ok) { message = "Senha incorreta."; return; }
      const [investors, moves, projects] = await Promise.all([
        GMData.query("gmsync_investors", (q) => q.order("name")),
        GMData.query("gmsync_investor_moves", (q) => q.order("occurred_on")),
        GMData.query("gmsync_projects", (q) => q.order("name")),
      ]);
      data = { investors, moves, projects };
      unlockedUntil = Date.now() + UNLOCK_MS;
      clearTimeout(timer);
      timer = setTimeout(() => { lock("A área foi bloqueada depois de 14 minutos. Digite a senha de novo."); if (route === "investidores") render(); }, UNLOCK_MS);
    } catch (error) {
      message = "Não foi possível abrir: " + error.message;
    } finally {
      busy = false;
      render();
    }
  }

  function lockScreen(role) {
    if (role !== "founder" && role !== "admin") {
      return `<div class="panel"><div class="empty">Área restrita.</div></div>`;
    }
    return `<div class="panel iv-lock"><div class="panel-body">
      <h3>Área de investidores</h3>
      <p>Digite a sua senha de novo para abrir. A área se fecha sozinha depois de 14 minutos ou quando você sai dela.</p>
      <form id="ivForm" class="iv-form">
        <input type="password" id="ivPassword" autocomplete="current-password" placeholder="Senha" required ${busy ? "disabled" : ""}>
        <button class="primary-btn" type="submit" ${busy ? "disabled" : ""}>${busy ? "Abrindo…" : "Abrir"}</button>
      </form>
      ${message ? `<p class="iv-msg">${esc(message)}</p>` : ""}
    </div></div>`;
  }

  function table(title, sub, head, rows, foot) {
    return `<div class="panel"><div class="panel-head"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ""}</div></div>
      <div class="table-wrap"><table class="cx-table"><thead><tr>${head}</tr></thead><tbody>${rows || `<tr><td colspan="9">Nada registrado.</td></tr>`}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ""}</table></div></div>`;
  }

  function content() {
    const { investors, moves, projects } = data;
    const today = new Date().toISOString().slice(0, 10);
    const sum = (list) => list.reduce((s, m) => s + Number(m.amount), 0);
    const of = (kind) => moves.filter((m) => m.kind === kind);
    const aportes = of("aporte"), saidas = of("saida"), repor = of("a_repor"), repostos = of("reposicao"), previstas = of("parcela_prevista");
    const totalAporte = sum(aportes), totalSaida = sum(saidas), totalRepor = sum(repor) - sum(repostos), totalPrevisto = sum(previstas);
    const vencidas = previstas.filter((m) => m.occurred_on && m.occurred_on < today);
    const name = (id) => investors.find((i) => i.id === id)?.name || "—";
    const projectName = (id) => projects.find((p) => p.id === id)?.name || "—";

    const perInvestor = investors.map((inv) => {
      const a = sum(aportes.filter((m) => m.investor_id === inv.id));
      const pv = previstas.filter((m) => m.investor_id === inv.id);
      return `<tr><td><strong>${esc(inv.name)}</strong></td><td class="num">${brl.format(a)}</td><td class="num">${pct.format(totalAporte ? a / totalAporte : 0)}</td>
        <td class="num">${brl.format(sum(pv))}</td><td class="num">${pv.filter((m) => m.occurred_on < today).length || "—"}</td></tr>`;
    }).join("");

    const row = (m, cols) => `<tr>${cols.map((c) => `<td class="${c.num ? "num" : ""}">${c.v}</td>`).join("")}</tr>`;
    const aporteRows = aportes.map((m) => row(m, [{ v: day(m.occurred_on) }, { v: esc(name(m.investor_id)) }, { v: esc(projectName(m.project_id)) }, { v: esc(m.destination || "") }, { v: brl.format(m.amount), num: true }])).join("");
    const saidaRows = saidas.map((m) => row(m, [{ v: day(m.occurred_on) }, { v: esc(m.description || "") }, { v: esc(m.destination || "") }, { v: esc(projectName(m.project_id)) }, { v: brl.format(m.amount), num: true }])).join("");
    const reporRows = repor.map((m) => row(m, [{ v: day(m.occurred_on) }, { v: esc(m.description || "") }, { v: esc(m.destination || "") }, { v: brl.format(m.amount), num: true }])).join("");
    const prevRows = previstas.map((m) => row(m, [{ v: day(m.occurred_on) }, { v: esc(name(m.investor_id)) }, { v: m.occurred_on < today ? `<span class="status atrasada">vencida, sem registro de recebimento</span>` : `<span class="status atenção">a vencer</span>` }, { v: brl.format(m.amount), num: true }])).join("");

    return `<div class="iv-bar"><span>Área de investidores aberta · fecha sozinha às ${new Date(unlockedUntil).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span><button class="secondary-btn" id="ivLock">Fechar agora</button></div>
      <div class="kpi-grid cx-kpis">
        <div class="kpi-card"><div class="kpi-top"><span>Aportes recebidos</span></div><strong class="kpi-value">${brl.format(totalAporte)}</strong><div class="kpi-note">${aportes.length} aporte(s) de ${investors.length} investidor(es)</div></div>
        <div class="kpi-card"><div class="kpi-top"><span>Saídas da conta</span></div><strong class="kpi-value">${brl.format(totalSaida)}</strong><div class="kpi-note">pagamentos da obra feitos por esta conta</div></div>
        <div class="kpi-card"><div class="kpi-top"><span>Saldo da conta hoje</span></div><strong class="kpi-value">${brl.format(totalAporte - totalSaida - totalRepor)}</strong><div class="kpi-note">aportes − saídas − valores a repor</div></div>
        <div class="kpi-card warn"><div class="kpi-top"><span>Valores a repor</span></div><strong class="kpi-value">${brl.format(totalRepor)}</strong><div class="kpi-note">usados fora da obra</div></div>
        <div class="kpi-card"><div class="kpi-top"><span>Saldo se tudo for reposto</span></div><strong class="kpi-value">${brl.format(totalAporte - totalSaida)}</strong><div class="kpi-note">aportes − saídas</div></div>
        <div class="kpi-card ${vencidas.length ? "warn" : ""}"><div class="kpi-top"><span>Parcelas previstas</span></div><strong class="kpi-value">${brl.format(totalPrevisto)}</strong><div class="kpi-note">${vencidas.length} vencida(s) sem registro de recebimento</div></div>
      </div>
      ${table("Investidores", "Participação calculada sobre o valor aportado", `<th>Investidor</th><th class="num">Aportado</th><th class="num">Participação</th><th class="num">Parcelas previstas</th><th class="num">Vencidas</th>`, perInvestor)}
      ${table("Aportes", "", `<th>Data</th><th>Investidor</th><th>Obra</th><th>Conta de destino</th><th class="num">Valor</th>`, aporteRows, `<tr><td colspan="4"><strong>Total</strong></td><td class="num"><strong>${brl.format(totalAporte)}</strong></td></tr>`)}
      ${table("Saídas da conta", "", `<th>Data</th><th>Descrição</th><th>Para</th><th>Obra</th><th class="num">Valor</th>`, saidaRows, `<tr><td colspan="4"><strong>Total</strong></td><td class="num"><strong>${brl.format(totalSaida)}</strong></td></tr>`)}
      ${table("Valores a repor", "Dinheiro da conta da obra usado em outras despesas", `<th>Data</th><th>Descrição</th><th>Para</th><th class="num">Valor</th>`, reporRows, `<tr><td colspan="3"><strong>Total</strong></td><td class="num"><strong>${brl.format(totalRepor)}</strong></td></tr>`)}
      ${table("Parcelas previstas", "", `<th>Vencimento</th><th>Investidor</th><th>Situação</th><th class="num">Valor</th>`, prevRows, `<tr><td colspan="3"><strong>Total</strong></td><td class="num"><strong>${brl.format(totalPrevisto)}</strong></td></tr>`)}`;
  }

  let role = null;
  function view() {
    setPage("Investidores", "ÁREA RESTRITA");
    if (!GMData.remote) return `<div class="panel"><div class="empty">A área de investidores só funciona com o banco de dados ligado.</div></div>`;
    if (role === null) {
      GMData.profile().then((p) => { role = p?.role || ""; render(); }).catch(() => { role = ""; render(); });
      return `<div class="panel"><div class="empty">Carregando…</div></div>`;
    }
    if (!isUnlocked()) return lockScreen(role);
    return content();
  }

  function bind() {
    const form = document.querySelector("#ivForm");
    if (form) {
      document.querySelector("#ivPassword").focus();
      form.onsubmit = (e) => { e.preventDefault(); unlock(document.querySelector("#ivPassword").value); };
    }
    const close = document.querySelector("#ivLock");
    if (close) close.onclick = () => { lock(); render(); };
  }

  function forget() {
    lock();
    role = null;
  }

  return { view, bind, lock, forget };
})();
