"use strict";

window.GMPend = (function () {
  const XLSX_URL = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
  const SHEETS = { guide: "Como preencher", lines: "Lançamentos", cad: "Cadastro", stages: "Etapas (Curva S)", quotes: "Cotações", lists: "Listas" };
  let loader = null;

  function lib() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!loader) {
      loader = new Promise((resolve, reject) => {
        const tag = document.createElement("script");
        tag.src = XLSX_URL;
        tag.onload = () => resolve(window.XLSX);
        tag.onerror = () => { loader = null; reject(new Error("Não foi possível carregar o leitor de planilhas.")); };
        document.head.appendChild(tag);
      });
    }
    return loader;
  }

  const today = () => new Date().toISOString().slice(0, 10);
  const br = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
  const clean = (v) => (v == null ? "" : String(v).trim());
  const norm = (v) => clean(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  function parseDate(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date && !isNaN(v)) {
      const d = new Date(v.getTime() - v.getTimezoneOffset() * 60000);
      return d.toISOString().slice(0, 10);
    }
    if (typeof v === "number") {
      const d = new Date(Math.round((v - 25569) * 86400000));
      return d.toISOString().slice(0, 10);
    }
    const s = clean(v);
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (m) {
      const y = m[3].length === 2 ? "20" + m[3] : m[3];
      return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    throw new Error(`data "${s}" não reconhecida (use dd/mm/aaaa)`);
  }
  function parseNum(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return v;
    let s = clean(v).replace(/[R$\s%]/g, "");
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    const n = Number(s);
    if (!isFinite(n)) throw new Error(`número "${clean(v)}" não reconhecido`);
    return n;
  }
  const round2 = (n) => Math.round(n * 100) / 100;

  function sheetFrom(XLSX, rows, widths) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = widths.map((w) => ({ wch: w }));
    return ws;
  }
  function rowsOf(XLSX, wb, name) {
    const ws = wb.Sheets[name];
    if (!ws) return [];
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }).slice(1);
  }

  function stageWeights(p, catalog, data) {
    if (p.activities?.length) {
      return p.activities.map((a) => ({ nome: a[1], peso: a[6], inicio: a[4], fim: a[5], realizado: a[8], responsavel: a[3] }));
    }
    const byStage = {};
    for (const line of data.budget) {
      const rate = catalog.rate[line.service_code];
      if (!rate) continue;
      const price = line.unit_price != null ? Number(line.unit_price) : Number(rate.price);
      byStage[rate.stage_code] = (byStage[rate.stage_code] || 0) + (Number(line.quantity) || 0) * price;
    }
    const total = Object.values(byStage).reduce((s, v) => s + v, 0);
    const list = catalog.stages.filter((s) => byStage[s.code]).map((s) => ({ nome: s.name, peso: total ? round2((byStage[s.code] / total) * 100) : 0 }));
    const diff = round2(100 - list.reduce((s, x) => s + x.peso, 0));
    if (list.length && diff) list.reduce((a, b) => (b.peso > a.peso ? b : a)).peso = round2(list.reduce((a, b) => (b.peso > a.peso ? b : a)).peso + diff);
    return list;
  }

  async function exportFile(p) {
    const XLSX = await lib();
    const data = await GMCustos.ensureLoaded(p.id);
    if (data.error) throw new Error(data.error);
    const catalog = GMCustos.catalog();
    const owner = p.manager || "";
    const lines = GMCustos.costLines(p.id).filter((l) => l.review);
    const AUTO_FIELDS = ["data_ref", "custo_realizado"];
    const fields = GMWizard.missingFields(p).filter((f) => !AUTO_FIELDS.includes(f.name));
    const stages = stageWeights(p, catalog, data);
    const openQuotes = data.quoteItems.filter((i) => i.unit_price == null);
    const quoteOf = (id) => data.quotes.find((q) => q.id === id);
    const unitText = (code) => (code ? catalog.units[code]?.symbol || code : "");

    const guide = [
      [`Pendências da ${p.name}`],
      [`Emitida em ${br(today())}`],
      [""],
      ["Como preencher"],
      ["1. Cada aba lista o que falta. Preencha as colunas em branco ou corrija o que estiver errado."],
      ["2. Não altere a coluna \"Código\": ela liga a linha ao registro no GMSync."],
      ["3. Datas no formato dd/mm/aaaa. Valores em reais, com vírgula nos centavos."],
      ["4. Unidade, grupo de custo e etapa: use um dos nomes da aba \"Listas\"."],
      ["5. Valores de compra devem vir da nota fiscal, sem arredondar. Informe o número da nota."],
      ["6. \"Responsável\" é quem precisa responder aquela linha. \"Resposta\" é a explicação dada por ele."],
      ["7. Depois de preenchida, importe a planilha na página da obra, botão \"Importar planilha\"."],
      [""],
      ["Resumo"],
      ["Lançamentos com pendência", lines.length],
      ["Campos do cadastro em branco", fields.length],
      ["Etapas para a Curva S", stages.length],
      ["Itens de cotação sem preço", openQuotes.length],
    ];

    const lineRows = [["Código (não alterar)", "Data", "Descrição", "Quantidade", "Unidade", "Valor unitário (R$)", "Total (R$)", "Fornecedor ou equipe", "Nº da nota fiscal", "Grupo de custo", "Etapa da obra", "Casa", "O que falta", "Responsável", "Resposta"]];
    for (const l of lines) {
      lineRows.push([
        `${l.kind}:${l.lineId}`, br(l.date), l.description, l.quantity ?? "", unitText(l.unit), l.unit_price ?? "", l.total,
        l.who, l.document, catalog.group[l.group]?.name || "", catalog.stage[l.stage]?.name || "", l.house || "",
        l.reasons.join("; "), l.owner || owner, l.note,
      ]);
    }

    const cad = GMWizard.cadastroOf(p);
    const owners = cad.responsaveis || {};
    const cadRows = [["Código (não alterar)", "Informação", "Valor atual", "Preencher", "Opções", "Responsável"]];
    for (const f of fields) {
      const options = f.options ? f.options.map((o) => o[1]).filter(Boolean).join(" | ") : f.type === "date" ? "dd/mm/aaaa" : f.type === "number" ? "número" : "";
      cadRows.push([f.name, f.label, clean(cad[f.name]), "", options, owners[f.name] || owner]);
    }

    const stageRows = [["Etapa", "Peso (%)", "Início", "Término", "% feito até hoje", "Responsável"]];
    for (const s of stages) stageRows.push([s.nome, s.peso, br(s.inicio), br(s.fim), s.realizado ?? "", s.responsavel || owner]);

    const quoteRows = [["Código (não alterar)", "Fornecedor", "Material", "Quantidade", "Unidade", "Preço unitário (R$)", "Responsável"]];
    for (const i of openQuotes) quoteRows.push([i.id, quoteOf(i.quote_id)?.supplier || "", i.description, i.quantity ?? "", unitText(i.unit), "", owner]);

    const lists = [["Unidades", "", "Grupos de custo", "Etapas da obra"]];
    const units = Object.values(catalog.units).sort((a, b) => a.position - b.position);
    const max = Math.max(units.length, catalog.groups.length, catalog.stages.length);
    for (let i = 0; i < max; i++) {
      lists.push([units[i]?.symbol || "", units[i]?.name || "", catalog.groups[i]?.name || "", catalog.stages[i]?.name || ""]);
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX, guide, [70, 12]), SHEETS.guide);
    XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX, lineRows, [22, 11, 38, 11, 9, 16, 13, 24, 16, 20, 20, 7, 50, 20, 40]), SHEETS.lines);
    XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX, cadRows, [22, 34, 22, 28, 50, 20]), SHEETS.cad);
    XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX, stageRows, [30, 10, 12, 12, 16, 20]), SHEETS.stages);
    XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX, quoteRows, [38, 16, 34, 11, 9, 18, 20]), SHEETS.quotes);
    XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX, lists, [10, 18, 26, 26]), SHEETS.lists);
    XLSX.writeFile(wb, `Pendencias - ${p.name.replace(/[\\/:*?"<>|]/g, "-")} - ${br(today()).replace(/\//g, "-")}.xlsx`);
    return { lines: lines.length, fields: fields.length, stages: stages.length, quotes: openQuotes.length };
  }

  function lookup(catalog) {
    const unit = (v) => {
      const k = norm(v);
      if (!k) return null;
      const found = Object.values(catalog.units).find((u) => [u.code, u.symbol, u.name].some((x) => norm(x) === k));
      if (!found) throw new Error(`unidade "${clean(v)}" não está na lista`);
      return found.code;
    };
    const group = (v) => {
      const k = norm(v);
      if (!k) return null;
      const found = catalog.groups.find((g) => norm(g.name) === k || norm(g.code) === k);
      if (!found) throw new Error(`grupo de custo "${clean(v)}" não está na lista`);
      return found.code;
    };
    const stage = (v) => {
      const k = norm(v);
      if (!k) return null;
      const found = catalog.stages.find((s) => norm(s.name) === k || norm(s.code) === k);
      if (!found) throw new Error(`etapa "${clean(v)}" não está na lista`);
      return found.code;
    };
    return { unit, group, stage };
  }

  async function importFile(p, file) {
    const XLSX = await lib();
    await GMCustos.ensureLoaded(p.id);
    const catalog = GMCustos.catalog();
    const find = lookup(catalog);
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    if (!wb.Sheets[SHEETS.lines] && !wb.Sheets[SHEETS.cad]) throw new Error("Esta não é uma planilha de pendências do GMSync.");
    const cache = GMData.cache;
    const all = GMCustos.costLines(p.id);
    const result = { lines: 0, fields: 0, stages: 0, quotes: 0, warnings: [] };

    for (const [index, r] of rowsOf(XLSX, wb, SHEETS.lines).entries()) {
      const code = clean(r[0]);
      if (!code) continue;
      const rowNo = index + 2;
      try {
        const [kind, lineId] = code.split(":");
        const line = all.find((l) => l.kind === kind && l.lineId === lineId);
        if (!line) throw new Error("código não encontrado nesta obra");
        const date = parseDate(r[1]);
        const description = clean(r[2]) || line.description;
        const quantity = parseNum(r[3]);
        const unit = find.unit(r[4]);
        const unitPrice = parseNum(r[5]);
        const who = clean(r[7]);
        const documentNumber = clean(r[8]);
        const groupCode = find.group(r[9]);
        const stageCode = find.stage(r[10]);
        const house = clean(r[11]) || null;
        const owner = clean(r[13]) || null;
        const note = clean(r[14]) || null;
        const total = quantity != null && unitPrice != null ? round2(quantity * unitPrice) : line.total;

        if (kind === "purchase") {
          await GMData.patch("gmsync_purchase_items", "id", lineId, {
            description, quantity, unit, unit_price: unitPrice, total, group_code: groupCode, stage_code: stageCode, house,
          });
          const others = cache.items.filter((i) => i.entry_id === line.entryId && i.id !== lineId).reduce((s, i) => s + (Number(i.total) || 0), 0);
          await GMData.patch("gmsync_purchases", "entry_id", line.entryId, {
            supplier: who || null, document_number: documentNumber || null, purchase_date: date, total: round2(others + total),
          });
        } else {
          const team = cache.teams.find((t) => norm(t.name) === norm(who));
          await GMData.patch("gmsync_labor", "id", lineId, {
            description, quantity, unit, unit_price: unitPrice, amount: total, group_code: groupCode || "mao_de_obra", stage_code: stageCode, house,
            team_id: team ? team.id : null, team_heard: team ? null : who || null,
          });
        }
        const manual = note ? [] : line.manual;
        const auto = GMCustos.autoReasons({
          kind, quantity, unit, unit_price: unitPrice, who, document: documentNumber, group: groupCode || (kind === "labor" ? "mao_de_obra" : null), stage: stageCode,
        });
        await GMData.patch("gmsync_entries", "id", line.entryId, {
          occurred_on: date, owner, review_note: note, review_reasons: manual, needs_review: manual.length + auto.length > 0, updated_at: new Date().toISOString(),
        });
        result.lines++;
      } catch (error) {
        result.warnings.push(`${SHEETS.lines}, linha ${rowNo}: ${error.message}`);
      }
    }

    const cad = GMWizard.cadastroOf(p);
    let cadChanged = false;
    const fieldDefs = Object.fromEntries(GMWizard.missingFields(p).map((f) => [f.name, f]));
    for (const [index, r] of rowsOf(XLSX, wb, SHEETS.cad).entries()) {
      const name = clean(r[0]);
      if (!name) continue;
      try {
        const def = fieldDefs[name] || { type: "text" };
        const owner = clean(r[5]);
        if (owner) { cad.responsaveis = { ...(cad.responsaveis || {}), [name]: owner }; cadChanged = true; }
        const raw = r[3];
        if (raw === "" || raw == null) continue;
        let value;
        if (def.type === "number") value = parseNum(raw);
        else if (def.type === "date") value = parseDate(raw);
        else if (def.type === "select" && def.options) {
          const hit = def.options.find(([v, l]) => norm(v) === norm(raw) || norm(l) === norm(raw));
          if (!hit) throw new Error(`"${clean(raw)}" não é uma das opções`);
          value = hit[0];
        } else value = clean(raw);
        cad[name] = value;
        cadChanged = true;
        result.fields++;
      } catch (error) {
        result.warnings.push(`${SHEETS.cad}, linha ${index + 2}: ${error.message}`);
      }
    }

    const stageRows = rowsOf(XLSX, wb, SHEETS.stages).filter((r) => clean(r[0]));
    if (stageRows.some((r) => clean(r[2]) || clean(r[3]) || clean(r[4]))) {
      try {
        cad.etapas = stageRows.map((r, i) => {
          try {
            return { nome: clean(r[0]), peso: parseNum(r[1]) ?? 0, inicio: parseDate(r[2]) || "", fim: parseDate(r[3]) || "", realizado: parseNum(r[4]) ?? 0, responsavel: clean(r[5]) };
          } catch (error) {
            throw new Error(`linha ${i + 2}: ${error.message}`);
          }
        });
        cad.data_ref = today();
        cadChanged = true;
        result.stages = cad.etapas.length;
        const sum = round2(cad.etapas.reduce((s, e) => s + e.peso, 0));
        if (sum !== 100) result.warnings.push(`${SHEETS.stages}: os pesos somam ${sum}%, deveriam somar 100%.`);
      } catch (error) {
        result.warnings.push(`${SHEETS.stages}, ${error.message}`);
      }
    }

    if (cadChanged) {
      await GMData.load();
      cad.custo_realizado = round2(GMCustos.costLines(p.id).reduce((s, l) => s + l.total, 0));
      const view = GMWizard.toProject(cad, p);
      view.location = view.location || p.location;
      view.client = view.client || p.client;
      view.manager = view.manager || p.manager;
      await GMData.saveProject(view);
    }

    for (const [index, r] of rowsOf(XLSX, wb, SHEETS.quotes).entries()) {
      const id = clean(r[0]);
      if (!id || r[5] === "" || r[5] == null) continue;
      try {
        await GMData.patch("gmsync_quote_items", "id", id, { unit_price: parseNum(r[5]) });
        result.quotes++;
      } catch (error) {
        result.warnings.push(`${SHEETS.quotes}, linha ${index + 2}: ${error.message}`);
      }
    }

    GMCustos.reset();
    await GMData.load();
    return result;
  }

  return { exportFile, importFile };
})();
