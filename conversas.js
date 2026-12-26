"use strict";

window.GMChats = (function () {
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const UNLOCK_MS = 14 * 60 * 1000;
  const WINDOW_MS = 24 * 60 * 60 * 1000;
  const time = (v) => new Date(v).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const stamp = (v) => `${new Date(v).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${time(v)}`;
  const phone = (v) => String(v).replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/, "$1 $2-$3");

  let unlockedUntil = 0;
  let chats = null;
  let selected = null;
  let timer = null;
  let message = "";
  let busy = false;
  let turn = 0;

  function lock(note) {
    turn++;
    unlockedUntil = 0;
    chats = null;
    selected = null;
    busy = false;
    message = note || "";
    clearTimeout(timer);
  }
  const isUnlocked = () => Date.now() < unlockedUntil && chats;

  async function load(password) {
    const mine = ++turn;
    busy = true;
    message = "";
    render();
    try {
      if (password !== undefined && !(await GMData.reauth(password))) {
        if (mine === turn) message = "Senha incorreta.";
        return;
      }
      const result = await GMData.conversations();
      if (mine !== turn) return;
      chats = result;
      if (!chats.some((c) => c.id === selected)) selected = chats[0]?.id ?? null;
      if (password !== undefined) {
        unlockedUntil = Date.now() + UNLOCK_MS;
        clearTimeout(timer);
        timer = setTimeout(() => { lock("A tela foi bloqueada depois de 14 minutos. Digite a senha de novo."); if (route === "conversas") render(); }, UNLOCK_MS);
      }
    } catch (error) {
      if (mine === turn) message = "Não foi possível abrir: " + error.message;
    } finally {
      if (mine === turn) { busy = false; if (route === "conversas") render(); }
    }
  }

  function lockScreen() {
    return `<div class="panel iv-lock"><div class="panel-body">
      <h3>Conversas do WhatsApp</h3>
      <p>Digite a sua senha de novo para abrir. A tela se fecha sozinha depois de 14 minutos ou quando você sai dela.</p>
      <form id="cvForm" class="iv-form">
        <input type="password" id="cvPassword" autocomplete="current-password" aria-label="Senha" placeholder="Senha" required ${busy ? "disabled" : ""}>
        <button class="primary-btn" type="submit" ${busy ? "disabled" : ""}>${busy ? "Abrindo…" : "Abrir"}</button>
      </form>
      ${message ? `<p class="iv-msg" role="alert">${esc(message)}</p>` : ""}
    </div></div>`;
  }

  function windowBadge(chat) {
    const until = chat.ultima_recebida ? new Date(chat.ultima_recebida).getTime() + WINDOW_MS : 0;
    if (until > Date.now()) return `<span class="cv-window open">Janela aberta até ${stamp(until)}</span>`;
    return `<span class="cv-window">Janela fechada</span>`;
  }

  function bubble(kind, text, when) {
    return `<div class="cv-bubble ${kind}"><p>${esc(text)}</p>${when ? `<small>${stamp(when)}</small>` : ""}</div>`;
  }

  function content() {
    const chat = chats.find((c) => c.id === selected);
    const list = chats.map((c) => `<button class="cv-item ${c.id === selected ? "active" : ""}" data-cv="${esc(c.id)}">
      <strong>${esc(c.nome)}</strong><span>${esc(phone(c.telefone))}</span>${windowBadge(c)}</button>`).join("");
    const thread = (chat?.mensagens ?? []).map((m) =>
      (m.recebida ? bubble("in", m.recebida, m.recebida_em) : "") + (m.resposta ? bubble("out", m.resposta, m.respondida_em) : "")).join("");
    return `<div class="iv-bar"><span>Conversas abertas, fecha sozinha às ${time(unlockedUntil)}</span><span class="cv-actions">
        <button class="secondary-btn" id="cvReload" ${busy ? "disabled" : ""}>${busy ? "Atualizando…" : "Atualizar"}</button><button class="secondary-btn" id="cvLock">Fechar agora</button></span></div>
      ${message ? `<p class="iv-msg" role="alert">${esc(message)}</p>` : ""}
      ${chat ? `<div class="cv-grid"><div class="panel cv-list">${list}</div>
        <div class="panel cv-chat"><div class="panel-head"><div><h3>${esc(chat.nome)}</h3><p>${esc(phone(chat.telefone))}</p></div>${windowBadge(chat)}</div>
        <div class="cv-thread" id="cvThread">${thread || `<div class="empty">Nenhuma mensagem deste número ainda.</div>`}</div></div></div>`
        : `<div class="panel"><div class="empty">Nenhuma conversa ainda.</div></div>`}`;
  }

  function view() {
    setPage("Conversas", "ÁREA RESTRITA");
    return isUnlocked() ? content() : lockScreen();
  }

  function bind() {
    const form = document.querySelector("#cvForm");
    if (form) {
      document.querySelector("#cvPassword").focus();
      form.onsubmit = (e) => { e.preventDefault(); load(document.querySelector("#cvPassword").value); };
      return;
    }
    const thread = document.querySelector("#cvThread");
    if (thread) thread.scrollTop = thread.scrollHeight;
    document.querySelectorAll("[data-cv]").forEach((b) => { b.onclick = () => { selected = b.dataset.cv; render(); }; });
    document.querySelector("#cvReload").onclick = () => load();
    document.querySelector("#cvLock").onclick = () => { lock(); render(); };
  }

  return { view, bind, lock };
})();
