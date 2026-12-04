/* Árvore de habilidades interativa, no formato de árvore de tecnologias.
 *
 * Lê skill-tree/skills.yml (fonte única) e desenha as disciplinas da esquerda para a
 * direita: uma coluna por semestre e uma faixa por eixo. Cada disciplina é um cartão
 * com as suas habilidades (os quadrados pequenos). As linhas ligam cada disciplina às
 * que dependem diretamente dela. O estudante marca as disciplinas concluídas; as que
 * ficam disponíveis (todos os pré-requisitos de semestres anteriores cumpridos) passam
 * a pulsar. O progresso fica salvo apenas no navegador (localStorage).
 */
(function () {
  "use strict";

  const UEL = "#00754d";   // verde de portal.uel.br, usado na interface
  const EIXOS = {
    matematica: { nome: "Matemática", cor: "#2468c8" },
    eletromagnetismo: { nome: "Eletromagnetismo", cor: "#008f6b" },
    quantica: { nome: "Moderna e quântica", cor: "#6a4ce2" },
    mecanica: { nome: "Mecânica", cor: "#d9541a" },
    "ondas-termo": { nome: "Ondas e termo", cor: "#b98900" },
    experimental: { nome: "Experimental", cor: "#9a5b2e" },
    computacao: { nome: "Computação", cor: "#5f6b7a" },
  };
  const ORDEM = ["matematica", "mecanica", "ondas-termo", "eletromagnetismo", "quantica", "experimental", "computacao"]; // faixas, de cima para baixo

  const EMENTA = {
    nde: "Ementa do NDE",
    proposta: "Roteiros em proposta",
    incompleta: "Ementa incompleta",
    "legado-2023": "Ementa transcrita (2023)",
    "a-definir": "Ementa a definir",
  };

  // Geometria: colunas de COLW (cartão de CW), linhas de ROWH (cartão de CH).
  const COLW = 330, CW = 236, ROWH = 104, CH = 72, LANE_GAP = 22, PIP = 13, PIP_GAP = 5;
  const X_START = -330, LANE_X = -244, TOP = -118;   // nó de ingresso, início das faixas, topo dos rótulos
  const STORE = "bsc-skilltree-v1";
  const SVGNS = "http://www.w3.org/2000/svg";

  const root = document.getElementById("skill-tree");
  if (!root) return;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };

  fetch(root.dataset.src)
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then((txt) => start(jsyaml.load(txt)))
    .catch((err) => { root.innerHTML = `<p style="padding:1rem">Não foi possível carregar a árvore (${esc(err)}).</p>`; });

  // ───────────────────────────── Dados ─────────────────────────────
  function buildModel(raw) {
    const all = raw.disciplinas;
    const byId = Object.fromEntries(all.map((c) => [c.id, c]));
    const courses = all.filter((c) => !c.pratica_de).map((c) => ({ ...c, skills: [], praticas: [] }));
    const C = Object.fromEntries(courses.map((c) => [c.id, c]));
    const S = {};
    for (const c of all) {
      const main = C[c.pratica_de || c.id];
      if (c.pratica_de) main.praticas.push(c.nome);
      for (const s of c.habilidades) {
        const sk = { ...s, course: main.id, pratica: !!c.pratica_de, dependentes: [] };
        main.skills.push(sk);
        S[s.id] = sk;
      }
    }
    for (const s of Object.values(S)) for (const r of s.requer) S[r].dependentes.push(s.id);
    for (const c of courses) {
      c.pre = new Set(); c.co = new Set(); c.abre = new Set();
      for (const s of c.skills) for (const r of s.requer) {
        const o = S[r].course;
        if (o === c.id) continue;
        (C[o].semestre < c.semestre ? c.pre : c.co).add(o);
      }
    }
    for (const c of courses) for (const p of c.pre) C[p].abre.add(c.id);
    // Redução transitiva das dependências entre disciplinas: só as arestas diretas
    // essenciais são desenhadas; a disponibilidade usa o conjunto completo.
    const reach = (a, b, skipDirect) => {
      const stack = [...C[a].abre].filter((x) => !(skipDirect && x === b));
      const seen = new Set();
      while (stack.length) {
        const u = stack.pop();
        if (u === b) return true;
        if (!seen.has(u)) { seen.add(u); stack.push(...C[u].abre); }
      }
      return false;
    };
    const edges = [];
    for (const c of courses) for (const t of c.abre) if (!reach(c.id, t, true)) edges.push([c.id, t]);
    return { courses, C, S, edges };
  }

  function layout(model) {
    const { courses, C } = model;
    // Linha de cada disciplina dentro da faixa do seu eixo: a mesma linha do
    // pré-requisito mais recente do mesmo eixo, quando ela está livre no semestre.
    const nrows = Object.fromEntries(ORDEM.map((e) => [e, 1]));
    for (let sem = 1; sem <= 8; sem++) for (const e of ORDEM) {
      const taken = new Set();
      for (const c of courses.filter((c) => c.eixo === e && c.semestre === sem)) {
        const prev = [...c.pre].map((p) => C[p]).filter((p) => p.eixo === e).sort((p, q) => q.semestre - p.semestre)[0];
        let r = prev && !taken.has(prev.sub) ? prev.sub : 0;
        while (taken.has(r)) r++;
        taken.add(r);
        c.sub = r;
        nrows[e] = Math.max(nrows[e], r + 1);
      }
    }
    const lane = {};
    let y = 0, row = 0;
    for (const e of ORDEM) {
      lane[e] = { y, h: nrows[e] * ROWH, row };
      y += nrows[e] * ROWH + LANE_GAP;
      row += nrows[e];
    }
    for (const c of courses) {
      c.row = lane[c.eixo].row + c.sub;          // linha global, para o traçado das arestas
      c.left = (c.semestre - 1) * COLW;
      c.top = lane[c.eixo].y + c.sub * ROWH + (ROWH - CH) / 2;
      c.x = c.left + CW / 2;
      c.y = c.top + CH / 2;
      c.skills.forEach((s, i) => {
        s.x = c.left + 16 + i * (PIP + PIP_GAP) + PIP / 2;
        s.y = c.top + CH - 20;
      });
    }
    model.lane = lane;
    model.width = 7 * COLW + CW;
    model.height = y - LANE_GAP;
  }

  // ───────────────────────────── Estado ─────────────────────────────
  function loadDone(model) {
    try {
      const ids = JSON.parse(localStorage.getItem(STORE) || "[]");
      return new Set(ids.filter((id) => model.C[id]));
    } catch (e) { return new Set(); }
  }
  function saveDone(done) {
    try { localStorage.setItem(STORE, JSON.stringify([...done])); } catch (e) { /* sem armazenamento */ }
  }

  // ───────────────────────────── Interface ─────────────────────────────
  const standalone = root.dataset.mode === "standalone";
  const ementaBase = root.dataset.ementaBase || "";

  function start(raw) {
    const model = buildModel(raw);
    layout(model);
    const { courses, C, S } = model;
    let done = loadDone(model);
    let selected = null;
    // Quadro de progresso: fechado por padrão quando o mapa é estreito (ele cobriria as
    // primeiras colunas); a escolha do estudante, quando existe, prevalece.
    let hudCollapsed = (() => {
      const narrow = root.getBoundingClientRect().width < 1250;
      try { const v = localStorage.getItem(STORE + "-hud"); return v === null ? narrow : v === "1"; } catch (e) { return narrow; }
    })();

    const courseState = (c) => (done.has(c.id) ? "done" : [...c.pre].every((p) => done.has(p)) ? "available" : "locked");
    const skillState = (s) => (done.has(s.course) ? "done" : courseState(C[s.course]) === "available" ? "available" : "locked");

    root.innerHTML = `
      <div class="st-map">
        <div class="st-hud" aria-live="polite"></div>
        <div class="st-toasts" aria-live="polite"></div>
        <div class="st-tip" role="tooltip"></div>
        <img class="st-logo" src="${root.dataset.src.replace(/[^/]*$/, "")}logo-uel.jpg" alt="Universidade Estadual de Londrina">
        <div class="st-controls">
          <button class="st-btn" data-act="in" aria-label="Ampliar">+</button>
          <button class="st-btn" data-act="out" aria-label="Reduzir">−</button>
          <button class="st-btn" data-act="fit">Ver tudo</button>
          <button class="st-btn" data-act="core">Núcleo comum</button>
          <select class="st-select" aria-label="Simular progresso até o semestre">
            <option value="">Simular até…</option>
            ${[1, 2, 3, 4, 5, 6, 7, 8].map((s) => `<option value="${s}">${s}º semestre</option>`).join("")}
          </select>
          <button class="st-btn" data-act="reset">Reiniciar</button>
          <button class="st-btn" data-act="panel" aria-pressed="false">Ocultar painel</button>
          <button class="st-btn" data-act="full">Tela cheia</button>
          ${standalone
            ? `<a class="st-btn" href="../chapters/skill-tree.html" style="text-decoration:none">← Voltar ao PPC</a>`
            : `<a class="st-btn" data-act="window" href="../skill-tree/index.html" target="_blank" rel="noopener" style="text-decoration:none">Abrir em nova aba ↗</a>`}
        </div>
      </div>
      <aside class="st-panel"></aside>`;
    const mapDiv = root.querySelector(".st-map");
    const hud = root.querySelector(".st-hud");
    const panel = root.querySelector(".st-panel");
    const tip = root.querySelector(".st-tip");
    const toasts = root.querySelector(".st-toasts");

    const svg = el("svg", { role: "img", "aria-label": "Árvore de habilidades do curso" });
    mapDiv.insertBefore(svg, mapDiv.firstChild);

    // Filtros e fundo
    const defs = el("defs", {}, svg);
    const glow = el("filter", { id: "st-glow", x: "-100%", y: "-100%", width: "300%", height: "300%" }, defs);
    el("feGaussianBlur", { stdDeviation: "7" }, glow);
    const W = model.width, H = model.height;
    const BOX_ALL = [LANE_X - 10, TOP - 10, W + 40, H + 24];
    const BOX_CORE = [LANE_X - 10, TOP - 10, 3 * COLW + CW + 50, H + 24];
    // Tela estreita: as três primeiras faixas e a primeira coluna, em tamanho legível.
    const BOX_PHONE = [LANE_X - 10, TOP - 10, COLW + CW * 0.45, model.lane["ondas-termo"].y + model.lane["ondas-termo"].h + 10];
    const initialBox = () => (svg.getBoundingClientRect().width < 700 ? BOX_PHONE : BOX_CORE);
    el("rect", { class: "st-bgrect", x: -W, y: -H * 2, width: W * 3, height: H * 5 }, svg);

    // Faixas dos eixos, colunas dos semestres e divisória núcleo comum / ciclo avançado
    const deco = el("g", {}, svg);
    for (const e of ORDEM) {
      const ln = model.lane[e];
      el("rect", { class: "st-lane", x: LANE_X, y: ln.y, width: W - LANE_X + 24, height: ln.h, rx: 14, style: `--c:${EIXOS[e].cor}` }, deco);
      const t = el("text", { class: "st-lane-label", x: -28, y: ln.y + 30, "text-anchor": "end", fill: EIXOS[e].cor }, deco);
      t.textContent = EIXOS[e].nome;
    }
    for (let sem = 1; sem <= 8; sem++) {
      const t = el("text", { class: "st-col-label", x: (sem - 1) * COLW + CW / 2, y: TOP + 74, "text-anchor": "middle" }, deco);
      t.textContent = `${sem}º semestre`;
    }
    const xDiv = 4 * COLW - (COLW - CW) / 2;
    el("line", { class: "st-divider", x1: xDiv, y1: TOP + 10, x2: xDiv, y2: H + 14 }, deco);
    for (const [txt, x] of [["Núcleo comum", 1.5 * COLW + CW / 2], ["Ciclo avançado", 5.5 * COLW + CW / 2]]) {
      const t = el("text", { class: "st-divider-label", x, y: TOP + 34, "text-anchor": "middle" }, deco);
      t.textContent = txt;
    }

    // Arestas entre disciplinas: saem pela direita, sobem ou descem em um canal entre as
    // colunas e, quando atravessam mais de uma coluna, correm no vão entre duas linhas.
    const edgeG = el("g", { class: "st-edges" }, svg);
    const rounded = (pts, r = 9) => {
      let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
      for (let i = 1; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
        const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1);
        const k = Math.min(r, l1 / 2, l2 / 2);
        if (k < 0.5) { d += ` L${x1.toFixed(1)},${y1.toFixed(1)}`; continue; }
        const ax = x1 - ((x1 - x0) / l1) * k, ay = y1 - ((y1 - y0) / l1) * k;
        const bx = x1 + ((x2 - x1) / l2) * k, by = y1 + ((y2 - y1) / l2) * k;
        d += ` L${ax.toFixed(1)},${ay.toFixed(1)} Q${x1.toFixed(1)},${y1.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}`;
      }
      const last = pts[pts.length - 1];
      return d + ` L${last[0].toFixed(1)},${last[1].toFixed(1)}`;
    };
    // Canal vertical de cada disciplina: um à direita (saída) e um à esquerda (chegada),
    // deslocados pela posição da disciplina na coluna, para que os troncos não coincidam.
    const rank = {};
    for (let sem = 1; sem <= 8; sem++) {
      courses.filter((c) => c.semestre === sem).sort((a, b) => a.row - b.row).forEach((c, i) => { rank[c.id] = i; });
    }
    const outX = (c) => c.left + CW + 14 + rank[c.id] * 5;
    const inX = (c) => c.left - 14 - rank[c.id] * 5;
    const rowTop = (c) => c.top - (ROWH - CH) / 2;
    const occupied = (row, s0, s1) => courses.some((c) => c.row === row && c.semestre > s0 && c.semestre < s1);
    const track = {};   // deslocamento, dentro de um vão entre linhas, por disciplina de origem
    const route = (a, b) => {
      const p0 = [a.left + CW, a.y], p3 = [b.left, b.y];
      if (b.semestre === a.semestre + 1) return rounded([p0, [outX(a), a.y], [outX(a), b.y], p3]);
      if (a.row === b.row && !occupied(a.row, a.semestre, b.semestre)) return rounded([p0, p3]);
      const below = a.row >= b.row;
      const key = `${b.row}${below ? "b" : "a"}`;
      track[key] = track[key] || new Map();
      if (!track[key].has(a.id)) track[key].set(a.id, track[key].size);
      const k = track[key].get(a.id) % 5, gap = (ROWH - CH) / 2;
      const yg = below ? rowTop(b) + ROWH - gap + 3 + k * 3 : rowTop(b) + gap - 3 - k * 3;
      return rounded([p0, [outX(a), a.y], [outX(a), yg], [inX(b), yg], [inX(b), b.y], p3]);
    };
    const edgeEls = model.edges
      .slice().sort((p, q) => C[p[0]].semestre - C[q[0]].semestre || C[p[0]].row - C[q[0]].row)
      .map(([a, b]) => ({ a, b, p: el("path", { class: "st-edge", d: route(C[a], C[b]), style: `--c:${EIXOS[C[a].eixo].cor}` }, edgeG) }));
    const startY = H / 2;
    for (const c of courses.filter((c) => c.pre.size === 0)) {
      el("path", { class: "st-edge lit", d: rounded([[X_START + 30, startY], [X_START + 62, startY], [X_START + 62, c.y], [c.left, c.y]]), style: `--c:${UEL}; opacity:.35` }, edgeG);
    }

    // Nó de ingresso
    const st = el("g", { class: "st-start", transform: `translate(${X_START},${startY})` }, svg);
    el("circle", { class: "halo", r: 42, filter: "url(#st-glow)" }, st);
    el("circle", { class: "core", r: 30 }, st);
    const stT = el("text", { y: 0 }, st);
    stT.textContent = "INGRESSO";

    // Cartões das disciplinas, com as habilidades
    const nodeG = el("g", {}, svg);
    for (const c of courses) {
      const cls = ["st-course", c.optativa ? "optativa" : "", c.ementa === "legado-2023" ? "legado" : "", c.ementa === "a-definir" || c.ementa === "incompleta" ? "adefinir" : ""].join(" ");
      const g = el("g", { class: cls, transform: `translate(${c.left.toFixed(1)},${c.top.toFixed(1)})`, style: `--c:${EIXOS[c.eixo].cor}`, tabindex: "0", role: "button", "data-id": c.id }, nodeG);
      el("rect", { class: "halo", x: -8, y: -8, width: CW + 16, height: CH + 16, rx: 16, filter: "url(#st-glow)" }, g);
      el("rect", { class: "core", width: CW, height: CH, rx: 10 }, g);
      el("rect", { class: "stripe", width: 7, height: CH - 16, x: 0, y: 8, rx: 3.5 }, g);
      const nm = el("text", { class: "nome", x: 16, y: 26 }, g);
      nm.textContent = c.curto || c.nome;
      if (c.optativa) { const t = el("text", { class: "tag", x: CW - 10, y: 20, "text-anchor": "end" }, g); t.textContent = "optativa"; }
      const mark = el("text", { class: "check", x: CW - 12, y: CH - 12, "text-anchor": "end" }, g);
      mark.textContent = "✔";
      c.g = g;
      for (const s of c.skills) {
        s.el = el("rect", { class: "st-skill", x: (s.x - c.left - PIP / 2).toFixed(1), y: (s.y - c.top - PIP / 2).toFixed(1), width: PIP, height: PIP, rx: 3, "data-skill": s.id }, g);
      }
    }
    const hlG = el("g", {}, svg);   // destaques desenhados sobre os cartões

    // ───────── Destaques de dependências de habilidades ─────────
    const line = (a, b, cls, color) => {
      const k = Math.max(40, Math.abs(b.x - a.x) * 0.45);
      const d = `M${a.x.toFixed(1)},${a.y.toFixed(1)} C${(a.x + k).toFixed(1)},${a.y.toFixed(1)} ${(b.x - k).toFixed(1)},${b.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
      return el("path", { class: `st-hl ${cls}`, d, style: color ? `--c:${color}` : "" }, hlG);
    };
    function highlightSkills(ids) {
      hlG.innerHTML = "";
      for (const id of ids) {
        const s = S[id];
        for (const r of s.requer) if (S[r].course !== s.course) line(S[r], s, "in");
        for (const d of s.dependentes) if (S[d].course !== s.course) line(s, S[d], "out", EIXOS[C[s.course].eixo].cor);
      }
      edgeG.classList.toggle("dim", ids.length > 0);
    }

    // ───────── Atualização ─────────
    function refresh() {
      for (const c of courses) {
        const stt = courseState(c);
        c.g.classList.toggle("done", stt === "done");
        c.g.classList.toggle("available", stt === "available");
        c.g.classList.toggle("selected", selected === c.id);
        c.g.setAttribute("aria-label", `${c.nome}, ${c.semestre}º semestre, ${stt === "done" ? "concluída" : stt === "available" ? "disponível" : "bloqueada"}`);
        for (const s of c.skills) {
          const ss = skillState(s);
          s.el.classList.toggle("done", ss === "done");
          s.el.classList.toggle("available", ss === "available");
        }
      }
      for (const { a, b, p } of edgeEls) {
        p.classList.toggle("lit", done.has(a) && done.has(b));
        p.classList.toggle("active", done.has(a) && !done.has(b));
        p.classList.toggle("sel", selected === a || selected === b);
      }
      renderHud();
      renderPanel();
    }

    function renderHud() {
      const nSk = Object.keys(S).length;
      const learned = Object.values(S).filter((s) => done.has(s.course)).length;
      const avail = courses.filter((c) => courseState(c) === "available").length;
      let html = `<h3><button class="st-collapse" aria-expanded="${!hudCollapsed}" title="Mostrar/ocultar detalhes">${hudCollapsed ? "▸" : "▾"}</button> Árvore de habilidades</h3>
        <div class="st-total"><b>${done.size}</b>/${courses.length} disciplinas · <b>${learned}</b>/${nSk} habilidades</div>
        <div class="st-meta" style="margin:0 0 6px">${avail} disciplina${avail === 1 ? "" : "s"} disponíve${avail === 1 ? "l" : "is"} agora</div>`;
      const barras = [];
      for (const e of ORDEM) {
        const cs = courses.filter((c) => c.eixo === e);
        const d = cs.filter((c) => done.has(c.id)).length;
        barras.push(`<div class="st-bar-row" style="--c:${EIXOS[e].cor}"><span class="lbl">${esc(EIXOS[e].nome)}</span>
          <span class="st-bar"><i style="width:${(100 * d) / cs.length}%"></i></span><span class="n">${d}/${cs.length}</span></div>`);
      }
      if (!hudCollapsed) html += barras.join("") + `<div class="st-hint">Arraste para mover · role para ampliar · clique numa disciplina</div>`;
      hud.innerHTML = html;
    }

    function ementaUrl(c) {
      const page = c.semestre <= 2 ? "common-core-year1.html" : c.semestre <= 4 ? "common-core-year2.html"
        : c.semestre <= 6 ? "advanced-cycle-year3.html" : "advanced-cycle-year4.html";
      const slug = c.ancora || c.nome.toLowerCase().replace(/[^\p{L}\p{N}\s_.-]/gu, "").trim().replace(/\s+/g, "-");
      return `${ementaBase}${page}#${slug}`;
    }

    const stateLabel = (c) => {
      const s = courseState(c);
      return s === "done" ? '<span class="st-state ok">concluída</span>'
        : s === "available" ? '<span class="st-state new">disponível</span>' : '<span class="st-state">bloqueada</span>';
    };
    const courseLi = (id, extra = "") => {
      const c = C[id], s = courseState(c);
      return `<li><span class="st-dot ${s}" style="--c:${EIXOS[c.eixo].cor}"></span><span class="st-link" data-go="${id}">${esc(c.nome)}</span>${extra || stateLabel(c)}</li>`;
    };

    function renderPanel() {
      if (!selected) {
        panel.innerHTML = `
          <h2>Como usar</h2>
          <p>Cada <b>coluna</b> é um semestre, do 1º, à esquerda, ao 8º, à direita, e cada
          faixa colorida é um <b>eixo</b> do curso. Os quadrados pequenos em cada disciplina
          são as <b>habilidades</b> que ela desenvolve. Uma linha liga uma disciplina às que
          dependem diretamente dela.</p>
          <p>Clique numa disciplina para ver o que ela exige e o que ela abre; clique de novo
          (ou use o botão no painel) para marcá-la como <b>concluída</b>. As disciplinas que
          passam a ter todos os pré-requisitos cumpridos começam a <b>pulsar</b>.</p>
          <p>Passe o mouse sobre uma habilidade para ver de quais habilidades ela depende
          (linhas pretas tracejadas) e quais ela prepara (linhas coloridas).</p>
          <div class="st-legend">
            <div><svg width="26" height="16"><rect x="1" y="1" width="24" height="14" rx="4" fill="#eef1ef" stroke="#c3ccc7" stroke-width="2"/></svg> bloqueada</div>
            <div><svg width="26" height="16"><rect x="1" y="1" width="24" height="14" rx="4" fill="#ffffff" stroke="#2468c8" stroke-width="2.5"/></svg> disponível</div>
            <div><svg width="26" height="16"><rect x="1" y="1" width="24" height="14" rx="4" fill="#d3e1f4" stroke="#2468c8" stroke-width="2"/></svg> concluída</div>
            <div><svg width="26" height="16"><rect x="1" y="1" width="24" height="14" rx="4" fill="#ffffff" stroke="#6a4ce2" stroke-width="2" stroke-dasharray="5 3"/></svg> optativa</div>
          </div>
          <p class="st-meta" style="margin-top:14px">O progresso fica salvo apenas neste navegador.
          As habilidades são uma <b>proposta preliminar</b> do NDE.</p>`;
        return;
      }
      const c = C[selected];
      const stt = courseState(c);
      const missing = [...c.pre].filter((p) => !done.has(p));
      const eixo = EIXOS[c.eixo];
      let html = `<h2>${esc(c.nome)}</h2>
        <div class="st-meta">${c.semestre}º semestre${c.optativa ? " · optativa" : ""}
          ${c.praticas.length ? " · com " + c.praticas.map(esc).join(", ") : ""}</div>
        <div><span class="st-badge eixo" style="--c:${eixo.cor}">${esc(eixo.nome)}</span>
          <span class="st-badge ${c.ementa === "legado-2023" ? "legado" : ""}">${esc(EMENTA[c.ementa] || c.ementa)}</span></div>
        <div style="margin:12px 0 4px; display:flex; gap:8px; flex-wrap:wrap">
          <button class="st-btn primary" data-toggle="${c.id}">${stt === "done" ? "Desmarcar" : "Marcar como concluída"}</button>
          <a class="st-btn" href="${ementaUrl(c)}"${standalone ? ' target="_blank" rel="noopener"' : ""} style="text-decoration:none">Ver ementa →</a>
        </div>`;
      if (stt === "locked") html += `<p class="st-meta st-missing">Falta${missing.length > 1 ? "m" : ""} ${missing.length} pré-requisito${missing.length > 1 ? "s" : ""}.</p>`;
      html += `<h4>Pré-requisitos</h4>`;
      html += c.pre.size ? `<ul>${[...c.pre].sort((a, b) => C[a].semestre - C[b].semestre).map((id) => courseLi(id, done.has(id) ? '<span class="st-state ok">✔</span>' : '<span class="st-state no">✖</span>')).join("")}</ul>` : `<p class="st-empty">Nenhum: disponível desde o ingresso.</p>`;
      if (c.co.size) html += `<h4>Cursar junto com</h4><ul>${[...c.co].map((id) => courseLi(id)).join("")}</ul>`;
      html += `<h4>Habilidades (${c.skills.length})</h4><ul>`;
      for (const s of c.skills) {
        const ss = skillState(s);
        const ext = s.requer.filter((r) => S[r].course !== c.id).map((r) => S[r].nome);
        html += `<li class="st-skill-li" data-skill="${s.id}"><span class="st-dot ${ss}" style="--c:${eixo.cor}"></span>
          <span>${esc(s.nome)}${s.pratica ? " <small>(prática)</small>" : ""}${ext.length ? `<br><small>usa: ${ext.map(esc).join("; ")}</small>` : ""}</span></li>`;
      }
      html += `</ul><h4>Abre caminho para</h4>`;
      html += c.abre.size ? `<ul>${[...c.abre].sort((a, b) => C[a].semestre - C[b].semestre).map((id) => courseLi(id)).join("")}</ul>` : `<p class="st-empty">Nenhuma disciplina depende diretamente desta.</p>`;
      panel.innerHTML = html;
    }

    function toast(msg, color) {
      const t = document.createElement("div");
      t.className = "st-toast";
      t.style.setProperty("--c", color);
      t.innerHTML = msg;
      toasts.appendChild(t);
      setTimeout(() => t.remove(), 3900);
    }

    function setDone(newDone) {
      const before = new Set(courses.filter((c) => courseState(c) === "available").map((c) => c.id));
      done = newDone;
      saveDone(done);
      const fresh = courses.filter((c) => courseState(c) === "available" && !before.has(c.id));
      fresh.slice(0, 4).forEach((c, i) => setTimeout(() => toast(`✦ Desbloqueada: <b>${esc(c.nome)}</b>`, EIXOS[c.eixo].cor), i * 250));
      if (fresh.length > 4) setTimeout(() => toast(`✦ e mais ${fresh.length - 4} disciplinas`, UEL), 1000);
      refresh();
    }
    function toggle(id) {
      const d = new Set(done);
      if (d.has(id)) d.delete(id); else d.add(id);
      setDone(d);
    }
    function select(id) {
      selected = id;
      highlightSkills(id ? C[id].skills.map((s) => s.id) : []);
      refresh();
    }

    // ───────── Câmera (pan/zoom) ─────────
    let vb = { x: 0, y: 0, w: 1, h: 1 };
    const apply = () => svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    // Enquadra a caixa na área livre do mapa: acima dos botões e, conforme a largura da
    // janela, à direita do quadro de progresso (janela larga) ou abaixo dele (estreita).
    function fit(box) {
      let [x0, y0, x1, y1] = box;
      const r = svg.getBoundingClientRect(), h = hud.getBoundingClientRect();
      const wide = r.width > 900 && !hudCollapsed;
      const left = wide ? h.width + 28 : 0;
      const top = wide ? 0 : h.height + 20;
      const bottom = root.querySelector(".st-controls").getBoundingClientRect().height + 20;
      if (!wide && box !== BOX_PHONE) x0 = Math.min(x0, X_START - 50);   // o nó de ingresso entra na caixa
      const bw = x1 - x0, bh = y1 - y0;
      const aw = Math.max(r.width - left, 1), ah = Math.max(r.height - top - bottom, 1);
      const k = Math.min(aw / bw, ah / bh);
      vb = { w: r.width / k, h: r.height / k, x: x0 - left / k - (aw / k - bw) / 2, y: y0 - top / k - (ah / k - bh) / 2 };
      apply();
    }
    function zoomAt(px, py, k) {
      const nw = Math.min(Math.max(vb.w / k, 420), W * 2.2);
      k = vb.w / nw;
      vb.x = px - (px - vb.x) / k;
      vb.y = py - (py - vb.y) / k;
      vb.w = nw;
      vb.h = vb.h / k;
      apply();
    }
    const toSvg = (cx, cy) => {
      const p = svg.createSVGPoint();
      p.x = cx; p.y = cy;
      return p.matrixTransform(svg.getScreenCTM().inverse());
    };
    const scale = () => { const r = svg.getBoundingClientRect(); return Math.min(r.width / vb.w, r.height / vb.h); };

    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });

    const pointers = new Map();
    let drag = null, pinch = null;
    svg.addEventListener("pointerdown", (e) => {
      pointers.set(e.pointerId, e);
      svg.setPointerCapture(e.pointerId);
      if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y, moved: false, target: e.target };
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), w: vb.w };
        drag = null;
      }
    });
    svg.addEventListener("pointermove", (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, e);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const mid = toSvg((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
        zoomAt(mid.x, mid.y, vb.w / (pinch.w * (pinch.d / d)));
        return;
      }
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; svg.classList.add("dragging"); hideTip(); }
        if (drag.moved) { const s = scale(); vb.x = drag.vx - dx / s; vb.y = drag.vy - dy / s; apply(); }
      } else hoverAt(e);
    });
    const endPointer = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (drag && !drag.moved && e.type === "pointerup") click(drag.target);
      if (pointers.size === 0) { drag = null; svg.classList.remove("dragging"); }
    };
    svg.addEventListener("pointerup", endPointer);
    svg.addEventListener("pointercancel", endPointer);

    function click(target) {
      const g = target.closest && target.closest(".st-course");
      if (!g) { select(null); return; }
      const id = g.dataset.id;
      if (selected === id) toggle(id); else select(id);
    }

    // Tooltip de habilidades e disciplinas
    let hoverSkill = null;
    function hoverAt(e) {
      const t = e.target;
      const sid = t.dataset && t.dataset.skill;
      if (sid) {
        if (hoverSkill !== sid) {
          if (hoverSkill) S[hoverSkill].el.classList.remove("hover");
          hoverSkill = sid;
          S[sid].el.classList.add("hover");
          highlightSkills([sid]);
        }
        showTip(e, S[sid].nome, skillTipBody(S[sid]));
        return;
      }
      if (hoverSkill) {
        S[hoverSkill].el.classList.remove("hover");
        hoverSkill = null;
        highlightSkills(selected ? C[selected].skills.map((s) => s.id) : []);
      }
      const g = t.closest && t.closest(".st-course");
      if (g) {
        const c = C[g.dataset.id];
        showTip(e, c.nome, `${c.semestre}º semestre · ${c.skills.length} habilidades`);
      } else hideTip();
    }
    const skillTipBody = (s) => {
      const req = s.requer.map((r) => `${S[r].nome} <i>(${esc(C[S[r].course].curto || C[S[r].course].nome)})</i>`);
      return `${esc(C[s.course].nome)}${req.length ? "<br>requer: " + req.join("; ") : ""}`;
    };
    function showTip(e, title, body) {
      const r = mapDiv.getBoundingClientRect();
      tip.innerHTML = `<div class="t">${esc(title)}</div><div class="s">${body}</div>`;
      tip.style.display = "block";
      const x = Math.min(e.clientX - r.left + 14, r.width - 290);
      tip.style.left = `${x}px`;
      tip.style.top = `${e.clientY - r.top + 14}px`;
    }
    function hideTip() { tip.style.display = "none"; }
    svg.addEventListener("pointerleave", hideTip);

    // Teclado nos nós
    svg.addEventListener("keydown", (e) => {
      const g = e.target.closest && e.target.closest(".st-course");
      if (!g) return;
      if (e.key === "Enter") { e.preventDefault(); select(g.dataset.id); }
      if (e.key === " ") { e.preventDefault(); toggle(g.dataset.id); }
    });

    hud.addEventListener("click", (e) => {
      if (!e.target.closest(".st-collapse")) return;
      hudCollapsed = !hudCollapsed;
      try { localStorage.setItem(STORE + "-hud", hudCollapsed ? "1" : "0"); } catch (err) { /* sem armazenamento */ }
      renderHud();
    });

    // Painel e controles
    panel.addEventListener("click", (e) => {
      const tg = e.target.closest("[data-toggle]");
      if (tg) { toggle(tg.dataset.toggle); return; }
      const go = e.target.closest("[data-go]");
      if (go) { select(go.dataset.go); centerOn(C[go.dataset.go]); }
    });
    panel.addEventListener("mouseover", (e) => {
      const li = e.target.closest("[data-skill]");
      if (li) highlightSkills([li.dataset.skill]);
    });
    panel.addEventListener("mouseleave", () => highlightSkills(selected ? C[selected].skills.map((s) => s.id) : []));

    function centerOn(c) {
      vb.x = c.x - vb.w / 2;
      vb.y = c.y - vb.h / 2;
      apply();
    }

    const fullBtn = root.querySelector('[data-act="full"]');
    if (!root.requestFullscreen) fullBtn.hidden = true;
    document.addEventListener("fullscreenchange", () => {
      fullBtn.textContent = document.fullscreenElement === root ? "Sair da tela cheia" : "Tela cheia";
    });
    root.querySelector(".st-controls").addEventListener("click", (e) => {
      const act = e.target.dataset && e.target.dataset.act;
      if (act === "window") e.target.href = "../skill-tree/index.html" + location.hash;
      if (act === "full") {
        if (document.fullscreenElement) document.exitFullscreen();
        else root.requestFullscreen().catch(() => {});
      }
      if (act === "panel") {
        const off = root.classList.toggle("st-nopanel");
        e.target.textContent = off ? "Mostrar painel" : "Ocultar painel";
        e.target.setAttribute("aria-pressed", String(off));
      }
      if (act === "in") zoomAt(vb.x + vb.w / 2, vb.y + vb.h / 2, 1.35);
      if (act === "out") zoomAt(vb.x + vb.w / 2, vb.y + vb.h / 2, 1 / 1.35);
      if (act === "fit") fit(BOX_ALL);
      if (act === "core") fit(BOX_CORE);
      if (act === "reset") { select(null); setDone(new Set()); }
    });
    root.querySelector(".st-select").addEventListener("change", (e) => {
      const n = Number(e.target.value);
      if (n) setDone(new Set(courses.filter((c) => c.semestre <= n).map((c) => c.id)));
      e.target.value = "";
    });

    renderHud();   // o enquadramento inicial usa a largura do quadro de progresso
    new ResizeObserver(() => { if (vb.w === 1) fit(initialBox()); }).observe(svg);
    fit(initialBox());
    // Atalho de demonstração: #sim=N marca os semestres 1..N e #sel=id seleciona uma
    // disciplina (útil para apresentar um cenário). Não altera o progresso salvo.
    const hash = new URLSearchParams(location.hash.slice(1));
    if (hash.get("sim")) done = new Set(courses.filter((c) => c.semestre <= Number(hash.get("sim"))).map((c) => c.id));
    if (hash.get("sel") && C[hash.get("sel")]) { select(hash.get("sel")); centerOn(C[hash.get("sel")]); }
    if (hash.get("zoom")) zoomAt(vb.x + vb.w / 2, vb.y + vb.h / 2, Number(hash.get("zoom")));
    refresh();
  }
})();
