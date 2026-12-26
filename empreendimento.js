"use strict";

// Cadastro de empreendimento, do terreno à entrega das chaves.
// Etapas baseadas no ciclo da incorporação (Lei 4.591/1964), nos quadros da
// ABNT NBR 12721, na diligência prévia do terreno e no planejamento físico-
// financeiro usado na Curva S. Usa utilitários de app.js (openModal, closeModal,
// toast, money, state, saveState, navigate, slug, clamp).
window.GMWizard = (function () {
  const DRAFT_KEY = "gmsync-empreendimento-rascunho";
  const MIN = "min";   // obrigatório para salvar
  const PLAN = "plan"; // obrigatório para a Curva S; pode ficar para depois

  const PHASES = [
    ["prospeccao", "Prospecção do terreno"], ["viabilidade", "Estudo de viabilidade"], ["aquisicao", "Aquisição do terreno"],
    ["projetos", "Projetos e aprovações"], ["incorporacao", "Incorporação e lançamento"], ["obra", "Obra em andamento"],
    ["entrega", "Entrega e habite-se"], ["concluido", "Concluído (pós-obra)"],
  ];
  const ON_SITE = ["obra", "entrega", "concluido"];
  const onSite = (c) => ON_SITE.includes(c.fase);

  const PROJECT_DISCIPLINES = [
    "Arquitetônico", "Fundações", "Estrutural", "Instalações elétricas", "Hidrossanitário", "Prevenção e combate a incêndio",
    "SPDA (para-raios)", "Gás", "Climatização", "Impermeabilização", "Paisagismo", "Interiores",
  ];
  const PROJECT_STATUS = ["", "Não se aplica", "A contratar", "Em desenvolvimento", "Concluído", "Compatibilizado", "Aprovado"];

  // Modelo de EAP para obra residencial. Pesos e janelas são uma referência editável.
  const STAGE_TEMPLATE = [
    ["Serviços preliminares e canteiro", "Preliminares", 4, 0, .06],
    ["Movimento de terra e fundações", "Estrutura", 9, .04, .18],
    ["Estrutura", "Estrutura", 20, .12, .45],
    ["Alvenaria e vedações", "Civil", 9, .30, .60],
    ["Cobertura e impermeabilização", "Civil", 6, .40, .62],
    ["Instalações elétricas e SPDA", "Instalações", 8, .35, .85],
    ["Instalações hidrossanitárias e gás", "Instalações", 8, .35, .85],
    ["Esquadrias e vidros", "Arquitetura", 6, .55, .85],
    ["Revestimentos de piso e parede", "Arquitetura", 12, .55, .92],
    ["Forros e gesso", "Arquitetura", 4, .60, .85],
    ["Pintura", "Arquitetura", 6, .75, .95],
    ["Louças, metais e acabamentos finais", "Arquitetura", 5, .85, .97],
    ["Limpeza, testes e entrega", "Entrega", 3, .94, 1],
  ];

  const DUE_DILIGENCE = [
    ["dd_matricula", "Matrícula atualizada (até 30 dias)"],
    ["dd_onus", "Certidão de ônus reais e de ações reipersecutórias"],
    ["dd_cadeia", "Cadeia dominial dos últimos 20 anos"],
    ["dd_vendedores", "Certidões dos vendedores (cíveis, fiscais, trabalhistas, protestos)"],
    ["dd_iptu", "IPTU e taxas sem débitos"],
    ["dd_zoneamento", "Consulta de viabilidade / zoneamento na prefeitura"],
    ["dd_topografia", "Levantamento planialtimétrico"],
    ["dd_sondagem", "Sondagem do solo (SPT)"],
    ["dd_ambiental", "Análise ambiental (passivo, contaminação, APP)"],
    ["dd_restricoes", "Tombamento, servidões e faixas não edificáveis verificados"],
    ["dd_concessionarias", "Viabilidade de água, esgoto e energia com as concessionárias"],
  ];

  const opt = (list) => list.map((v) => (Array.isArray(v) ? v : [v, v]));
  const STEPS = [
    {
      id: "identificacao", title: "Identificação", intro: "Quem é o empreendimento, em que fase ele está e quem responde por ele.",
      sections: [{
        title: "Empreendimento", fields: [
          { name: "nome", label: "Nome do empreendimento", req: MIN, full: true },
          { name: "tipo", label: "Tipo", req: MIN, type: "select", options: opt(["", "Residencial multifamiliar", "Residencial unifamiliar", "Casas em condomínio", "Comercial", "Uso misto", "Loteamento", "Reforma / retrofit"]) },
          { name: "fase", label: "Fase atual", req: MIN, type: "select", options: [["", ""], ...PHASES] },
          { name: "modelo", label: "Modelo de negócio", type: "select", options: opt(["", "Incorporação própria", "Construção por empreitada", "Construção por administração", "Permuta com o proprietário do terreno", "Parceria / SPE"]) },
          { name: "proprietario", label: "Cliente ou proprietário", req: MIN },
          { name: "gestor", label: "Gestor responsável", req: MIN },
          { name: "spe", label: "SPE / CNPJ do empreendimento" },
          { name: "descricao", label: "Descrição resumida", type: "textarea", full: true },
        ],
      }],
    },
    {
      id: "terreno", title: "Terreno", intro: "Prospecção, aquisição e diligência prévia. A matrícula e o zoneamento definem o que pode ser construído.",
      sections: [
        { title: "Localização", fields: [
          { name: "endereco", label: "Endereço", req: MIN, full: true },
          { name: "bairro", label: "Bairro" },
          { name: "cidade", label: "Cidade", req: MIN },
          { name: "uf", label: "UF", req: MIN, maxlength: 2 },
          { name: "cep", label: "CEP" },
        ] },
        { title: "Dados do terreno", fields: [
          { name: "area_terreno", label: "Área do terreno (m²)", req: MIN, type: "number" },
          { name: "testada", label: "Testada (m)", type: "number" },
          { name: "topografia", label: "Topografia", type: "select", options: opt(["", "Plano", "Aclive", "Declive", "Irregular"]) },
          { name: "matricula", label: "Matrícula nº" },
          { name: "cartorio", label: "Cartório de Registro de Imóveis" },
          { name: "inscricao", label: "Inscrição imobiliária (IPTU)" },
        ] },
        { title: "Parâmetros urbanísticos", fields: [
          { name: "zoneamento", label: "Zona / macrozona" },
          { name: "ca_basico", label: "Coeficiente de aproveitamento básico", type: "number" },
          { name: "ca_maximo", label: "Coeficiente máximo (com outorga)", type: "number" },
          { name: "taxa_ocupacao", label: "Taxa de ocupação (%)", type: "number" },
          { name: "taxa_permeabilidade", label: "Taxa de permeabilidade (%)", type: "number" },
          { name: "gabarito", label: "Gabarito / altura máxima" },
          { name: "recuos", label: "Recuos (frontal, laterais, fundos)", full: true },
          { calc: "potencial", label: "Potencial construtivo básico" },
        ] },
        { title: "Aquisição", fields: [
          { name: "origem", label: "Origem da oportunidade", type: "select", options: opt(["", "Corretor", "Proprietário direto", "Indicação", "Leilão", "Prospecção própria"]) },
          { name: "situacao_terreno", label: "Situação", type: "select", options: opt(["", "Em análise", "Em negociação", "Opção de compra assinada", "Promessa de compra e venda", "Escriturado e registrado"]) },
          { name: "forma_aquisicao", label: "Forma de aquisição", type: "select", options: opt(["", "Compra à vista", "Compra parcelada", "Permuta física (unidades)", "Permuta financeira (% do VGV)", "Permuta mista"]) },
          { name: "valor_terreno", label: "Valor do terreno (R$)", type: "number" },
          { name: "permuta_pct", label: "Permuta (% das unidades ou do VGV)", type: "number", show: (c) => /Permuta/.test(c.forma_aquisicao || "") },
          { name: "data_escritura", label: "Data da escritura", type: "date" },
          { name: "itbi", label: "ITBI pago (R$)", type: "number" },
        ] },
        { title: "Diligência prévia do terreno", checks: DUE_DILIGENCE },
      ],
    },
    {
      id: "viabilidade", title: "Viabilidade", intro: "Produto, receita (VGV), custos e indicadores que justificam seguir com o empreendimento.",
      sections: [
        { title: "Produto", fields: [
          { name: "unidades", label: "Número de unidades", type: "number" },
          { name: "area_privativa", label: "Área privativa vendável total (m²)", type: "number" },
          { name: "preco_m2", label: "Preço médio de venda (R$/m²)", type: "number" },
          { calc: "vgv", label: "VGV estimado" },
        ] },
        { title: "Custos estimados", fields: [
          { name: "cub_padrao", label: "Padrão CUB (NBR 12721)", type: "select", options: opt(["", "R1 - baixo", "R1 - normal", "R1 - alto", "PP-4 - baixo", "PP-4 - normal", "R8 - baixo", "R8 - normal", "R8 - alto", "R16 - normal", "R16 - alto", "CSL-8", "CSL-16", "Galpão industrial"]) },
          { name: "cub_valor", label: "CUB de referência (R$/m²)", type: "number" },
          { name: "cub_mes", label: "Mês do CUB", type: "month" },
          { name: "custo_construcao_est", label: "Custo de construção estimado (R$)", type: "number" },
          { name: "despesas_comerciais", label: "Corretagem e marketing (% do VGV)", type: "number" },
          { name: "impostos", label: "Impostos (% do VGV; RET = 4%)", type: "number" },
          { name: "despesas_incorporacao", label: "Projetos, taxas e legal (R$)", type: "number" },
          { calc: "margem", label: "Resultado e margem estimados" },
        ] },
        { title: "Indicadores e decisão", fields: [
          { name: "tma", label: "Taxa mínima de atratividade (% a.a.)", type: "number" },
          { name: "vpl", label: "VPL (R$)", type: "number" },
          { name: "tir", label: "TIR (% a.a.)", type: "number" },
          { name: "exposicao", label: "Exposição máxima de caixa (R$)", type: "number" },
          { name: "payback", label: "Payback (meses)", type: "number" },
          { name: "decisao", label: "Decisão", type: "select", options: opt(["", "Em estudo", "Aprovado (seguir)", "Reprovado", "Suspenso"]) },
          { name: "data_decisao", label: "Data da decisão", type: "date" },
        ] },
      ],
    },
    {
      id: "projetos", title: "Projetos e equipe", intro: "Responsáveis técnicos e situação de cada projeto. Arquiteto(a) e engenheiro(a) são o mínimo para controlar a obra.",
      sections: [
        { title: "Responsáveis técnicos", fields: [
          { name: "arquiteto", label: "Arquiteto(a) responsável", req: MIN },
          { name: "arquiteto_cau", label: "CAU nº" },
          { name: "rrt_projeto", label: "RRT do projeto nº" },
          { name: "engenheiro", label: "Engenheiro(a) responsável pela obra", req: MIN },
          { name: "engenheiro_crea", label: "CREA nº" },
          { name: "art_execucao", label: "ART de execução nº" },
          { name: "coordenador", label: "Coordenação de projetos" },
          { name: "construtora", label: "Construtora / empreiteira" },
        ] },
        { title: "Características (quadro de áreas)", fields: [
          { name: "area_construida", label: "Área construída total (m²)", type: "number" },
          { name: "pavimentos", label: "Pavimentos", type: "number" },
          { name: "torres", label: "Blocos / torres", type: "number" },
          { name: "vagas", label: "Vagas de garagem", type: "number" },
          { name: "padrao", label: "Padrão de acabamento", type: "select", options: opt(["", "Baixo", "Normal", "Alto"]) },
        ] },
        { title: "Projetos", projects: true },
      ],
    },
    {
      id: "aprovacoes", title: "Aprovações e registros", intro: "Licenças, registros e financiamento exigidos antes de vender e de começar a obra.",
      sections: [
        { title: "Prefeitura e órgãos", fields: [
          { name: "projeto_aprovado", label: "Projeto aprovado (processo nº)" },
          { name: "data_aprovacao", label: "Data da aprovação", type: "date" },
          { name: "alvara", label: "Alvará de construção nº" },
          { name: "alvara_validade", label: "Validade do alvará", type: "date" },
          { name: "bombeiros", label: "Projeto de incêndio aprovado (nº)" },
          { name: "licenca_ambiental", label: "Licença ambiental", type: "select", options: opt(["", "Dispensada", "LP emitida", "LI emitida", "LO emitida", "Em análise"]) },
          { name: "cno", label: "CNO (Cadastro Nacional de Obras) nº" },
        ] },
        { title: "Incorporação (Lei 4.591/1964)", fields: [
          { name: "registro_incorporacao", label: "Registro do memorial (R. nº na matrícula)" },
          { name: "data_registro", label: "Data do registro", type: "date" },
          { name: "carencia", label: "Prazo de carência (dias)", type: "number" },
          { name: "afetacao", label: "Patrimônio de afetação", type: "select", options: opt(["", "Sim", "Não"]) },
          { name: "ret", label: "Regime Especial de Tributação (RET)", type: "select", options: opt(["", "Sim", "Não"]) },
        ] },
        { title: "Financiamento", fields: [
          { name: "agente", label: "Agente financeiro" },
          { name: "modalidade", label: "Modalidade", type: "select", options: opt(["", "Recursos próprios", "Plano empresário", "Financiamento associativo", "Outro"]) },
          { name: "valor_financiado", label: "Valor financiado (R$)", type: "number" },
        ] },
      ],
    },
    {
      id: "planejamento", title: "Planejamento (Curva S)", intro: "Datas, orçamento e etapas com pesos. São obrigatórios para a Curva S, mas podem ser preenchidos depois.",
      sections: [
        { title: "Prazo e orçamento", fields: [
          { name: "inicio", label: "Início da obra", req: PLAN, type: "date" },
          { name: "termino", label: "Término previsto", req: PLAN, type: "date" },
          { name: "orcamento", label: "Orçamento da obra (custo previsto, R$)", req: PLAN, type: "number" },
          { name: "bdi", label: "BDI (%)", type: "number", show: (c) => /empreitada|administração/i.test(c.modelo || "") },
          { calc: "preco", label: "Preço da obra com BDI", show: (c) => /empreitada|administração/i.test(c.modelo || "") },
        ] },
        { title: "Posição da obra em andamento", show: onSite, fields: [
          { name: "data_ref", label: "Data de referência", req: PLAN, type: "date" },
          { name: "custo_realizado", label: "Custo realizado até a data (R$)", req: PLAN, type: "number" },
          { calc: "avanco", label: "Avanço pelo cronograma" },
        ] },
        { title: "Etapas da obra (EAP)", stages: true },
      ],
    },
    {
      id: "entrega", title: "Comercial e entrega", intro: "Vendas, documentos de conclusão e a entrega das chaves.",
      sections: [
        { title: "Comercial", fields: [
          { name: "data_lancamento", label: "Data de lançamento", type: "date" },
          { name: "unidades_vendidas", label: "Unidades vendidas", type: "number" },
          { name: "vgv_vendido", label: "VGV vendido (R$)", type: "number" },
        ] },
        { title: "Conclusão e entrega", fields: [
          { name: "previsao_habitese", label: "Previsão do habite-se", type: "date" },
          { name: "habitese", label: "Habite-se nº" },
          { name: "data_habitese", label: "Data do habite-se", type: "date" },
          { name: "avcb", label: "AVCB nº" },
          { name: "avcb_validade", label: "Validade do AVCB", type: "date" },
          { name: "cnd_obra", label: "CND da obra (Receita Federal)" },
          { name: "averbacao", label: "Averbação da construção na matrícula" },
          { name: "data_condominio", label: "Instalação do condomínio (assembleia)", type: "date" },
          { name: "entrega_prevista", label: "Entrega das chaves prevista", type: "date" },
          { name: "entrega_real", label: "Entrega das chaves realizada", type: "date" },
        ] },
        { title: "Itens de entrega", checks: [
          ["en_individualizacao", "Matrículas individualizadas"],
          ["en_vistoria", "Vistoria de entrega com o cliente"],
          ["en_manual", "Manual de uso, operação e manutenção entregue (NBR 14037)"],
          ["en_asbuilt", "Projetos as built entregues"],
          ["en_garantias", "Termo de garantia entregue (prazos da NBR 15575)"],
        ] },
      ],
    },
    { id: "revisao", title: "Revisão", intro: "Confira o que falta antes de salvar.", sections: [] },
  ];

  let cad = null;      // cadastro em edição
  let projectId = null;
  let stepIndex = 0;
  let tried = false;   // já tentou salvar: mostra os obrigatórios em vermelho

  // ------------------------------------------------------------------ utilitários
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  const n = (v) => (v === "" || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  const brl = (v) => (v == null ? "—" : money.format(v));
  const filled = (v) => v != null && String(v).trim() !== "";
  const phaseLabel = (id) => (PHASES.find(([k]) => k === id) || [, ""])[1];
  function addDays(start, end, fraction) {
    const a = new Date(start + "T12:00:00").getTime(), b = new Date(end + "T12:00:00").getTime();
    return new Date(a + (b - a) * fraction).toISOString().slice(0, 10);
  }
  function persistDraft() {
    if (projectId) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(cad)); } catch (_error) { /* sem armazenamento */ }
  }
  function dropDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (_error) { /* sem armazenamento */ }
  }

  function computed(c) {
    const vgv = n(c.area_privativa) != null && n(c.preco_m2) != null ? n(c.area_privativa) * n(c.preco_m2) : null;
    const costs = [n(c.custo_construcao_est), n(c.valor_terreno), n(c.despesas_incorporacao)].reduce((s, v) => s + (v || 0), 0);
    const pct = ((n(c.despesas_comerciais) || 0) + (n(c.impostos) || 0)) / 100;
    const result = vgv != null && costs ? vgv * (1 - pct) - costs : null;
    const weight = (c.etapas || []).reduce((s, e) => s + (n(e.peso) || 0), 0);
    const ref = c.data_ref;
    let planned = null, actual = null;
    if (ref && c.etapas?.length && weight) {
      planned = c.etapas.reduce((s, e) => {
        if (!e.inicio || !e.fim) return s;
        const span = new Date(e.fim) - new Date(e.inicio);
        const frac = span > 0 ? Math.min(1, Math.max(0, (new Date(ref) - new Date(e.inicio)) / span)) : (ref >= e.fim ? 1 : 0);
        return s + (n(e.peso) || 0) * frac;
      }, 0) / weight * 100;
      actual = c.etapas.reduce((s, e) => s + (n(e.peso) || 0) * (Math.min(100, n(e.realizado) || 0) / 100), 0) / weight * 100;
    }
    return {
      vgv, result, margin: vgv && result != null ? result / vgv * 100 : null, weight,
      potencial: n(c.area_terreno) != null && n(c.ca_basico) != null ? n(c.area_terreno) * n(c.ca_basico) : null,
      preco: n(c.orcamento) != null ? n(c.orcamento) * (1 + (n(c.bdi) || 0) / 100) : null,
      planned, actual,
    };
  }

  function calcText(key, c) {
    const k = computed(c);
    if (key === "vgv") return k.vgv == null ? "Preencha área privativa e preço por m²." : brl(k.vgv);
    if (key === "potencial") return k.potencial == null ? "Preencha área do terreno e coeficiente básico." : k.potencial.toLocaleString("pt-BR") + " m²";
    if (key === "margem") return k.result == null ? "Preencha VGV e custos." : `${brl(k.result)} · margem de ${k.margin.toFixed(1).replace(".", ",")}% sobre o VGV`;
    if (key === "preco") return k.preco == null ? "Preencha o orçamento." : brl(k.preco);
    if (key === "avanco") return k.planned == null ? "Preencha data de referência e etapas com datas e pesos." : `Planejado ${k.planned.toFixed(1).replace(".", ",")}% · realizado ${k.actual.toFixed(1).replace(".", ",")}%`;
    return "";
  }

  // ------------------------------------------------------------------ pendências
  function visibleFields(step, c) {
    return step.sections.filter((s) => !s.show || s.show(c)).flatMap((s) => (s.fields || []).filter((f) => f.name && (!f.show || f.show(c))));
  }
  function stagesProblems(c) {
    const out = [];
    const etapas = c.etapas || [];
    if (!etapas.length) return ["etapas da obra"];
    const weight = etapas.reduce((s, e) => s + (n(e.peso) || 0), 0);
    if (Math.round(weight * 100) !== 10000) out.push(`pesos das etapas somam ${weight.toLocaleString("pt-BR")}% (precisa 100%)`);
    if (etapas.some((e) => !filled(e.nome))) out.push("nome de todas as etapas");
    if (etapas.some((e) => !e.inicio || !e.fim)) out.push("datas de todas as etapas");
    return out;
  }
  function problems(c) {
    const min = [], plan = [];
    STEPS.forEach((step, index) => {
      visibleFields(step, c).forEach((f) => {
        if (f.req && !filled(c[f.name])) (f.req === MIN ? min : plan).push({ step: index, label: f.label, name: f.name, type: f.type || "text", options: f.options || null });
      });
    });
    const planIndex = STEPS.findIndex((s) => s.id === "planejamento");
    stagesProblems(c).forEach((label) => plan.push({ step: planIndex, label }));
    if (c.inicio && c.termino && c.termino < c.inicio) plan.push({ step: planIndex, label: "término antes do início" });
    return { min, plan };
  }

  /** Pendências de uma obra já salva (para as telas de obras). */
  function pending(p) {
    return problems(p.cadastro || fromLegacy(p));
  }

  // ------------------------------------------------------------------ montagem
  function fromLegacy(p) {
    const [cidade, uf] = String(p.location || "").split(",").map((s) => s.trim());
    return {
      nome: p.name, proprietario: p.client, gestor: p.manager, cidade: cidade || "", uf: uf || "",
      fase: "obra", inicio: p.start || "", termino: p.end || "", orcamento: p.budget ?? "", custo_realizado: p.cost ?? "",
      data_ref: p.start ? ANALYSIS_DATE.toISOString().slice(0, 10) : "",
      etapas: (p.activities || []).map((a) => ({ nome: a[1], disciplina: a[2], responsavel: a[3], inicio: a[4], fim: a[5], peso: a[6], realizado: a[8] })),
      projetos: {},
    };
  }
  function blank() {
    return { fase: "", etapas: [], projetos: {} };
  }

  function toProject(c, previous) {
    const k = computed(c);
    const ref = c.data_ref;
    const activities = (c.etapas || []).map((e, i) => {
      let planned = 0;
      if (ref && e.inicio && e.fim) {
        const span = new Date(e.fim) - new Date(e.inicio);
        planned = Math.round((span > 0 ? Math.min(1, Math.max(0, (new Date(ref) - new Date(e.inicio)) / span)) : ref >= e.fim ? 1 : 0) * 100);
      }
      return [`1.${i + 1}`, e.nome || "Etapa", e.disciplina || "", e.responsavel || "", e.inicio || "", e.fim || "", n(e.peso) || 0, planned, onSite(c) ? Math.min(100, n(e.realizado) || 0) : 0];
    });
    return {
      ...(previous || {}),
      id: previous?.id || slug(c.nome) + "-" + Date.now(),
      name: c.nome, client: c.proprietario, manager: c.gestor,
      location: [c.cidade, c.uf].filter(Boolean).join(", "),
      start: c.inicio || null, end: c.termino || null,
      budget: n(c.orcamento) || 0,
      cost: onSite(c) ? n(c.custo_realizado) || 0 : 0,
      planned: onSite(c) && k.planned != null ? Math.round(k.planned) : 0,
      actual: onSite(c) && k.actual != null ? Math.round(k.actual) : 0,
      activities,
      cadastro: JSON.parse(JSON.stringify(c)),
    };
  }

  // ------------------------------------------------------------------ desenho
  function fieldHtml(f) {
    const missing = tried && f.req === MIN && !filled(cad[f.name]);
    const badge = f.req === MIN ? `<span class="wz-req" title="Obrigatório para salvar">obrigatório</span>`
      : f.req === PLAN ? `<span class="wz-req plan" title="Necessário para a Curva S; pode ser preenchido depois">Curva S</span>` : "";
    if (f.calc) {
      return `<div class="field ${f.full ? "full" : ""}"><label>${esc(f.label)}</label><div class="wz-calc" data-wz-calc="${f.calc}">${esc(calcText(f.calc, cad))}</div></div>`;
    }
    const value = cad[f.name] ?? "";
    const attrs = `id="wz_${f.name}" data-wz="${f.name}" class="${missing ? "gm-missing" : ""}" ${f.maxlength ? `maxlength="${f.maxlength}"` : ""}`;
    let input;
    if (f.type === "select") {
      input = `<select ${attrs}>${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(value) === String(v) ? "selected" : ""}>${esc(l || "Selecione")}</option>`).join("")}</select>`;
    } else if (f.type === "textarea") {
      input = `<textarea ${attrs} rows="3">${esc(value)}</textarea>`;
    } else {
      const step = f.type === "number" ? `step="any" inputmode="decimal"` : "";
      input = `<input ${attrs} type="${f.type || "text"}" ${step} value="${esc(value)}">`;
    }
    return `<div class="field ${f.full || f.type === "textarea" ? "full" : ""}"><label for="wz_${f.name}">${esc(f.label)} ${badge}</label>${input}</div>`;
  }
  let cachedProblems = null;
  function problemsCache() { return cachedProblems || (cachedProblems = problems(cad)); }

  function checksHtml(list) {
    const done = list.filter(([k]) => cad[k]).length;
    return `<div class="wz-checks"><div class="wz-checks-head">${done} de ${list.length} concluídos</div>${list.map(([k, label]) =>
      `<label class="wz-check"><input type="checkbox" data-wz-check="${k}" ${cad[k] ? "checked" : ""}> ${esc(label)}</label>`).join("")}</div>`;
  }

  function projectsHtml() {
    const rows = PROJECT_DISCIPLINES.map((d) => {
      const item = cad.projetos?.[d] || {};
      return `<tr><td><strong>${esc(d)}</strong></td>
        <td><input data-wz-proj="${esc(d)}:responsavel" value="${esc(item.responsavel || "")}" placeholder="Nome ou empresa" aria-label="Responsável pelo projeto ${esc(d)}"></td>
        <td><select data-wz-proj="${esc(d)}:status" aria-label="Situação do projeto ${esc(d)}">${PROJECT_STATUS.map((s) => `<option value="${esc(s)}" ${item.status === s ? "selected" : ""}>${esc(s || "Selecione")}</option>`).join("")}</select></td></tr>`;
    }).join("");
    return `<div class="table-wrap"><table class="gm-table gm-edit-table wz-table"><thead><tr><th>Projeto</th><th>Responsável</th><th>Situação</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function stagesHtml() {
    const site = onSite(cad);
    const k = computed(cad);
    const ok = Math.round(k.weight * 100) === 10000;
    const rows = (cad.etapas || []).map((e, i) => `<tr>
      <td><input data-wz-stage="${i}:nome" value="${esc(e.nome || "")}" aria-label="Etapa"></td>
      <td><input data-wz-stage="${i}:disciplina" value="${esc(e.disciplina || "")}" aria-label="Disciplina"></td>
      <td><input data-wz-stage="${i}:responsavel" value="${esc(e.responsavel || "")}" aria-label="Responsável"></td>
      <td><input data-wz-stage="${i}:inicio" type="date" value="${esc(e.inicio || "")}" aria-label="Início"></td>
      <td><input data-wz-stage="${i}:fim" type="date" value="${esc(e.fim || "")}" aria-label="Término"></td>
      <td><input data-wz-stage="${i}:peso" type="number" step="any" value="${esc(e.peso ?? "")}" aria-label="Peso (%)"></td>
      ${site ? `<td><input data-wz-stage="${i}:realizado" type="number" step="any" min="0" max="100" value="${esc(e.realizado ?? "")}" aria-label="Realizado (%)"></td>` : ""}
      <td><button type="button" class="icon-btn" data-wz-act="stage-remove" data-id="${i}" aria-label="Remover etapa">×</button></td></tr>`).join("");
    return `<p class="gm-muted wz-note">O peso de cada etapa é a parte dela no custo total da obra; a soma precisa dar 100%. O modelo padrão usa uma distribuição típica de obra residencial: ajuste ao orçamento real.</p>
      <div class="table-wrap"><table class="gm-table gm-edit-table wz-table wz-stages"><thead><tr><th>Etapa</th><th>Disciplina</th><th>Responsável</th><th>Início</th><th>Término</th><th>Peso (%)</th>${site ? "<th>Realizado (%)</th>" : ""}<th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="${site ? 8 : 7}" class="gm-muted">Nenhuma etapa. Use o modelo padrão ou adicione uma a uma.</td></tr>`}</tbody></table></div>
      <div class="gm-section-foot"><span class="wz-row-actions"><button type="button" class="secondary-btn" data-wz-act="stage-template">Usar modelo padrão de etapas</button><button type="button" class="ghost-btn" data-wz-act="stage-add">+ Adicionar etapa</button></span>
      <span class="gm-sum ${ok ? "ok" : "warn"}" id="wzWeight">Soma dos pesos: ${k.weight.toLocaleString("pt-BR")}%</span></div>`;
  }

  function reviewHtml() {
    const { min, plan } = problemsCache();
    const list = (items) => items.map((p) => `<li><button type="button" class="text-btn" data-wz-go="${p.step}">${esc(STEPS[p.step].title)}</button> · ${esc(p.label)}</li>`).join("");
    const k = computed(cad);
    return `<div class="wz-review">
      <div class="wz-summary">
        <div><span>Empreendimento</span><strong>${esc(cad.nome || "—")}</strong></div>
        <div><span>Fase</span><strong>${esc(phaseLabel(cad.fase) || "—")}</strong></div>
        <div><span>Terreno</span><strong>${cad.area_terreno ? Number(cad.area_terreno).toLocaleString("pt-BR") + " m²" : "—"}</strong></div>
        <div><span>VGV estimado</span><strong>${brl(k.vgv)}</strong></div>
        <div><span>Orçamento da obra</span><strong>${brl(n(cad.orcamento))}</strong></div>
        <div><span>Prazo</span><strong>${cad.inicio && cad.termino ? fmtDate(cad.inicio) + " a " + fmtDate(cad.termino) : "—"}</strong></div>
      </div>
      ${min.length ? `<div class="wz-box bad"><strong>Obrigatórios para salvar (${min.length})</strong><ul>${list(min)}</ul></div>` : `<div class="wz-box ok"><strong>Dados mínimos completos.</strong> O empreendimento já pode ser salvo.</div>`}
      ${plan.length ? `<div class="wz-box warn"><strong>Pendências para a Curva S (${plan.length})</strong><span>Pode salvar agora e completar depois em Obras › Completar cadastro.</span><ul>${list(plan)}</ul></div>` : `<div class="wz-box ok"><strong>Planejamento completo.</strong> A obra já alimenta a Curva S e os indicadores de prazo e custo.</div>`}
    </div>`;
  }

  function stepState(index) {
    const { min, plan } = problemsCache();
    if (min.some((p) => p.step === index)) return "bad";
    if (plan.some((p) => p.step === index)) return "warn";
    return "ok";
  }

  function render() {
    cachedProblems = null;
    const step = STEPS[stepIndex];
    const nav = STEPS.map((s, i) => `<button type="button" class="wz-step ${i === stepIndex ? "active" : ""} ${i === STEPS.length - 1 ? "" : stepState(i)}" data-wz-go="${i}"><span class="wz-num">${i + 1}</span><span>${esc(s.title)}</span></button>`).join("");
    let body;
    if (step.id === "revisao") body = reviewHtml();
    else {
      body = step.sections.filter((s) => !s.show || s.show(cad)).map((s) => {
        let inner;
        if (s.checks) inner = checksHtml(s.checks);
        else if (s.projects) inner = projectsHtml();
        else if (s.stages) inner = stagesHtml();
        else inner = `<div class="form-grid gm-grid-3">${s.fields.filter((f) => !f.show || f.show(cad)).map(fieldHtml).join("")}</div>`;
        return `<div class="gm-section"><h4>${esc(s.title)}</h4>${inner}</div>`;
      }).join("");
    }
    const draftNote = !projectId && cad.__restored ? `<div class="gm-hint"><strong>Rascunho recuperado</strong><span>Continuando o cadastro que ficou aberto. <button type="button" class="text-btn" data-wz-act="discard">Começar do zero</button></span></div>` : "";
    document.querySelector("#modalBody").innerHTML = `<div class="wz">
      <nav class="wz-nav" aria-label="Etapas do cadastro">${nav}</nav>
      <div class="wz-main">
        ${draftNote}
        <div class="wz-head"><span class="eyebrow">ETAPA ${stepIndex + 1} DE ${STEPS.length}</span><h3>${esc(step.title)}</h3><p>${esc(step.intro)}</p></div>
        ${body}
        <div class="login-error" id="wzError" role="alert" hidden></div>
        <div class="gm-actions wz-actions">
          ${stepIndex > 0 ? `<button type="button" class="ghost-btn" data-wz-act="prev">‹ Voltar</button>` : ""}
          <span class="gm-spacer"></span>
          <button type="button" class="${stepIndex === STEPS.length - 1 ? "primary-btn" : "secondary-btn"}" data-wz-act="save">${projectId ? "Salvar alterações" : "Salvar empreendimento"}</button>
          ${stepIndex < STEPS.length - 1 ? `<button type="button" class="primary-btn" data-wz-act="next">Próximo ›</button>` : ""}
        </div>
      </div></div>`;
    document.querySelector(".wz-main")?.scrollTo?.(0, 0);
    document.querySelector("#modal").scrollTop = 0;
  }

  function refreshLive() {
    cachedProblems = null;
    document.querySelectorAll("[data-wz-calc]").forEach((el) => { el.textContent = calcText(el.dataset.wzCalc, cad); });
    const w = document.querySelector("#wzWeight");
    if (w) {
      const k = computed(cad);
      w.textContent = `Soma dos pesos: ${k.weight.toLocaleString("pt-BR")}%`;
      w.className = "gm-sum " + (Math.round(k.weight * 100) === 10000 ? "ok" : "warn");
    }
    document.querySelectorAll(".wz-step").forEach((el, i) => {
      if (i === STEPS.length - 1) return;
      el.classList.remove("ok", "warn", "bad");
      el.classList.add(stepState(i));
    });
    persistDraft();
  }

  // ------------------------------------------------------------------ ações
  function open(p, startStep) {
    projectId = p?.id || null;
    tried = false;
    if (p) cad = JSON.parse(JSON.stringify(p.cadastro || fromLegacy(p)));
    else {
      let draft = null;
      try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch (_error) { draft = null; }
      cad = draft && typeof draft === "object" ? { ...blank(), ...draft, __restored: true } : blank();
    }
    stepIndex = startStep ?? 0;
    openModal(p ? `Cadastro do empreendimento` : "Novo empreendimento", "");
    document.querySelector("#modal").classList.add("gm-modal-wide");
    render();
  }

  function openPending(p) {
    const { min, plan } = pending(p);
    open(p, (min[0] || plan[0] || { step: 0 }).step);
  }

  function useTemplate() {
    if ((cad.etapas || []).length && !confirm("Substituir as etapas atuais pelo modelo padrão?")) return;
    const dated = cad.inicio && cad.termino && cad.termino > cad.inicio;
    cad.etapas = STAGE_TEMPLATE.map(([nome, disciplina, peso, a, b]) => ({
      nome, disciplina, responsavel: "", peso,
      inicio: dated ? addDays(cad.inicio, cad.termino, a) : "",
      fim: dated ? addDays(cad.inicio, cad.termino, b) : "",
      realizado: "",
    }));
    if (!dated) toast("Etapas criadas sem datas: preencha início e término da obra e use o modelo de novo para distribuir as datas.");
    render();
  }

  async function save() {
    tried = true;
    cachedProblems = null;
    const { min, plan } = problems(cad);
    if (min.length) {
      stepIndex = min[0].step;
      render();
      const box = document.querySelector("#wzError");
      box.textContent = `Para salvar, preencha: ${min.map((p) => p.label).join("; ")}.`;
      box.hidden = false;
      return;
    }
    const clean = { ...cad };
    delete clean.__restored;
    const previous = projectId ? state.projects.find((x) => x.id === projectId) : null;
    const saved = toProject(clean, previous);
    if (!GMData.remote) {
      if (previous) Object.assign(previous, saved); else state.projects.push(saved);
    }
    const message = plan.length ? `Empreendimento salvo com ${plan.length} pendência(s) para a Curva S.` : "Empreendimento salvo com o cadastro completo.";
    const button = document.querySelector('[data-wz-act="save"]');
    if (button) { button.disabled = true; button.textContent = "Salvando…"; }
    const id = await persistProject(saved, message);
    if (!id) {
      if (button) { button.disabled = false; button.textContent = projectId ? "Salvar alterações" : "Salvar empreendimento"; }
      return;
    }
    if (!projectId) dropDraft();
    cad = null;
    closeModal();
    selectedProjectId = id;
    projectTab = "overview";
    navigate("project");
  }

  function setStage(path, value) {
    const [i, key] = path.split(":");
    cad.etapas[Number(i)][key] = value;
  }

  document.addEventListener("input", (event) => {
    if (!cad || !document.querySelector(".wz")) return;
    const el = event.target;
    if (el.dataset.wz) { cad[el.dataset.wz] = el.value; if (el.value) el.classList.remove("gm-missing"); }
    else if (el.dataset.wzStage) setStage(el.dataset.wzStage, el.value);
    else if (el.dataset.wzProj) {
      const [d, key] = el.dataset.wzProj.split(":");
      cad.projetos = cad.projetos || {};
      cad.projetos[d] = { ...(cad.projetos[d] || {}), [key]: el.value };
    } else return;
    refreshLive();
  });
  document.addEventListener("change", (event) => {
    if (!cad || !document.querySelector(".wz")) return;
    const el = event.target;
    if (el.dataset.wzCheck) { cad[el.dataset.wzCheck] = el.checked; render(); persistDraft(); return; }
    // Campos que mostram ou escondem outros: redesenha a etapa.
    if (["fase", "modelo", "forma_aquisicao"].includes(el.dataset.wz)) { render(); persistDraft(); }
  });
  document.addEventListener("click", (event) => {
    if (!cad || !document.querySelector(".wz")) return;
    const go = event.target.closest("[data-wz-go]");
    if (go) { stepIndex = Number(go.dataset.wzGo); return render(); }
    const btn = event.target.closest("[data-wz-act]");
    if (!btn) return;
    const act = btn.dataset.wzAct;
    if (act === "next") { stepIndex = Math.min(STEPS.length - 1, stepIndex + 1); return render(); }
    if (act === "prev") { stepIndex = Math.max(0, stepIndex - 1); return render(); }
    if (act === "save") return save();
    if (act === "stage-template") return useTemplate();
    if (act === "stage-add") { cad.etapas = cad.etapas || []; cad.etapas.push({ nome: "", disciplina: "", responsavel: "", inicio: "", fim: "", peso: "", realizado: "" }); persistDraft(); return render(); }
    if (act === "stage-remove") { cad.etapas.splice(Number(btn.dataset.id), 1); persistDraft(); return render(); }
    if (act === "discard") {
      if (!confirm("Descartar o rascunho e começar um cadastro novo?")) return;
      dropDraft();
      cad = blank();
      stepIndex = 0;
      return render();
    }
  });

  /** Campos simples que faltam no cadastro (sem a tabela de etapas). */
  function missingFields(p) {
    const x = pending(p);
    return [...x.min, ...x.plan].filter((i) => i.name);
  }
  function cadastroOf(p) {
    return JSON.parse(JSON.stringify(p.cadastro || fromLegacy(p)));
  }

  return { open, openPending, pending, phaseLabel, missingFields, cadastroOf, toProject };
})();
