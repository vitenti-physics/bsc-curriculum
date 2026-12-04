"""Gera _tree.qmd, o diagrama lateral da árvore de habilidades usado em index.qmd.

Uso: python3 new-bsc-highlights/make_tree.py   (requer PyYAML)

Lê skill-tree/skills.yml. Cada coluna é um semestre e cada linha um eixo. Uma seta liga
duas disciplinas quando uma habilidade de uma requer uma habilidade da outra; só as
dependências diretas são desenhadas (redução transitiva). As Práticas contam junto com a
disciplina que acompanham.
"""

import json
import pathlib

import yaml

HERE = pathlib.Path(__file__).parent
DATA = yaml.safe_load((HERE.parent / "skill-tree" / "skills.yml").read_text())["disciplinas"]

ROWS = [  # (chave da linha, rótulo, linha do rótulo)
    ("matematica:0", "Matemática", 0.5),
    ("matematica:1", None, None),
    ("mecanica:0", "Mecânica", 2),
    ("ondas-termo:0", "Ondas e termodinâmica", 3),
    ("eletromagnetismo:0", "Eletromagnetismo e relatividade", 4),
    ("quantica:0", "Moderna e quântica", 5.5),
    ("quantica:1", None, None),
    ("experimental:0", "Experimental", 7),
    ("computacao:0", "Computação", 8),
]
SHORT = {"fg2a": "FG IIa", "fg2b": "FG IIb", "mvc": "Var. Complexas", "ml": "Mét. Lineares",
         "fm1": "Fís. Mat. I", "comp": "Fís. Comput."}
SELECT_UP, SELECT_DOWN = "mq1", "ml"   # disciplinas destacadas nos dois passos do slide

W, L, CW, NW, NH, TOP, RH = 1280, 150, 140, 124, 34, 86, 46
H = TOP + RH * len(ROWS) - 8

courses = {c["id"]: c for c in DATA if not c.get("pratica_de")}
owner = {h["id"]: (c.get("pratica_de") or c["id"]) for c in DATA for h in c.get("habilidades", [])}
deps = {cid: set() for cid in courses}   # deps[b] = disciplinas de que b depende diretamente
for c in DATA:
    b = c.get("pratica_de") or c["id"]
    for h in c.get("habilidades", []):
        deps[b] |= {owner[r] for r in h["requer"]} - {b}


def closure(graph, start):
    seen, todo = set(), [start]
    while todo:
        for n in graph[todo.pop()]:
            if n not in seen:
                seen.add(n)
                todo.append(n)
    return seen


up = {c: closure(deps, c) for c in courses}
down = {c: {d for d in courses if c in up[d]} for c in courses}
# Redução transitiva: a -> b fica só se nenhum outro pré-requisito de b já depende de a.
edges = [(a, b) for b in courses for a in deps[b] if not any(a in up[m] for m in deps[b] - {a})]


def subrow(c):
    if c["eixo"] == "matematica":
        return 0 if c["id"] in ("c1", "c2", "c3", "c4") else 1
    if c["eixo"] == "quantica":
        return 1 if c["id"] == "es" else 0
    return 0


row_of = {key: i for i, (key, _, _) in enumerate(ROWS)}
cells = {}
for c in courses.values():
    cells.setdefault((row_of[f'{c["eixo"]}:{subrow(c)}'], c["semestre"]), []).append(c["id"])
box = {}   # id -> (x, y do centro, largura)
for (r, s), ids in cells.items():
    x0 = L + (s - 1) * CW + 8
    w = (NW - 4 * (len(ids) - 1)) / len(ids)
    for k, cid in enumerate(ids):
        box[cid] = (x0 + k * (w + 4), TOP + r * RH + NH / 2, w)


def marks(ids):
    """Classes que dizem a quais destaques um nó ou uma seta pertence."""
    cls = []
    if all(i == SELECT_UP or i in up[SELECT_UP] for i in ids):
        cls.append("u-sel")
    if all(i == SELECT_DOWN or i in down[SELECT_DOWN] for i in ids):
        cls.append("d-sel")
    return " ".join(cls)


o = [f'<svg class="ltree" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
     'aria-label="Dependências entre as disciplinas, por semestre e por eixo">',
     '  <defs><marker id="lt-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">'
     '<path d="M0 1L10 5L0 9z" fill="context-stroke"/></marker></defs>',
     f'  <rect x="{L + 2}" y="0" width="{4 * CW - 4}" height="{H}" rx="10" fill="#f2f5f3"/>',
     f'  <rect x="{L + 4 * CW + 2}" y="0" width="{4 * CW - 4}" height="{H}" rx="10" fill="#e3e9e6"/>',
     f'  <text class="bandt" x="{L + 2 * CW}" y="26" text-anchor="middle">Núcleo comum</text>',
     f'  <text class="bandt" x="{L + 6 * CW}" y="26" text-anchor="middle">Ciclo avançado</text>']
o += [f'  <text class="semt" x="{L + (s - 0.5) * CW}" y="54" text-anchor="middle">{s}º</text>' for s in range(1, 9)]
for _, label, at in ROWS:
    if label is None:
        continue
    y = TOP + at * RH + NH / 2
    words = label.split(" e ")
    if len(words) == 2 and len(label) > 16:
        o.append(f'  <text class="rowt" x="{L - 10}" y="{y - 4:.0f}" text-anchor="end">{words[0]} e</text>')
        o.append(f'  <text class="rowt" x="{L - 10}" y="{y + 14:.0f}" text-anchor="end">{words[1]}</text>')
    else:
        o.append(f'  <text class="rowt" x="{L - 10}" y="{y + 5:.0f}" text-anchor="end">{label}</text>')
for a, b in sorted(edges):
    (xa, ya, wa), (xb, yb, wb) = box[a], box[b]
    if courses[a]["semestre"] == courses[b]["semestre"]:   # co-requisito: contorna pela direita
        x1, x2 = xa + wa, xb + wb
        d = f"M{x1:.1f},{ya:.1f} C{x1 + 26:.1f},{ya:.1f} {x2 + 26:.1f},{yb:.1f} {x2 + 1:.1f},{yb:.1f}"
    else:
        x1, x2 = xa + wa, xb
        k = (x2 - x1) * 0.5
        d = f"M{x1:.1f},{ya:.1f} C{x1 + k:.1f},{ya:.1f} {x2 - k:.1f},{yb:.1f} {x2 - 1:.1f},{yb:.1f}"
    o.append(f'  <path class="edge {marks([a, b])}" data-a="{a}" data-b="{b}" d="{d}" marker-end="url(#lt-arr)"/>')
for cid, (x, y, w) in box.items():
    c = courses[cid]
    kind = "opt" if c.get("optativa") else ("nc" if c["semestre"] <= 4 else "ca")
    name = SHORT.get(cid, c.get("curto") or c["nome"])
    pick = " pick-up" if cid == SELECT_UP else " pick-down" if cid == SELECT_DOWN else ""
    o.append(f'  <g class="node {kind} {marks([cid])}{pick}" data-id="{cid}"><title>{c["nome"]}</title>'
             f'<rect x="{x:.1f}" y="{y - NH / 2:.1f}" width="{w:.1f}" height="{NH}" rx="6"/>'
             f'<text x="{x + w / 2:.1f}" y="{y + 5:.1f}" text-anchor="middle">{name}</text></g>')
o.append("</svg>")
rel = {c: {"up": sorted(up[c]), "down": sorted(down[c])} for c in courses}
script = """<script>
// Passar o mouse sobre uma disciplina destaca o que ela exige e o que ela prepara.
(() => {
  const rel = %s;
  const svg = document.querySelector("svg.ltree");
  const parts = svg.querySelectorAll(".node, .edge");
  const show = (id) => {
    const keep = new Set([id, ...rel[id].up, ...rel[id].down]);
    const lit = (e) => e.dataset.id ? keep.has(e.dataset.id)
      : (e.dataset.b === id || rel[id].up.includes(e.dataset.b)) && rel[id].up.includes(e.dataset.a)
        || (e.dataset.a === id || rel[id].down.includes(e.dataset.a)) && rel[id].down.includes(e.dataset.b);
    svg.classList.add("hovering");
    parts.forEach((e) => e.classList.toggle("lit", lit(e)));
  };
  svg.querySelectorAll(".node").forEach((n) => {
    n.addEventListener("mouseenter", () => show(n.dataset.id));
    n.addEventListener("mouseleave", () => svg.classList.remove("hovering"));
  });
})();
</script>""" % json.dumps(rel, ensure_ascii=False)
caption = f"""<div class="ltree-cap">
  <span class="base">Uma seta: a disciplina usa habilidades da anterior (proposta preliminar, a partir das ementas)</span>
  <span class="fragment fade-in-then-out sel-up" data-fragment-index="1">O que <strong>{courses[SELECT_UP]["nome"]}</strong> exige</span>
  <span class="fragment fade-in-then-out sel-down" data-fragment-index="2">O que <strong>{courses[SELECT_DOWN]["nome"]}</strong> prepara</span>
</div>"""
(HERE / "_tree.qmd").write_text("```{=html}\n" + caption + "\n" + "\n".join(o) + "\n" + script + "\n```\n")
print(f"{len(courses)} disciplinas, {len(edges)} setas (de {sum(len(v) for v in deps.values())} dependências diretas)")
print(f"{SELECT_UP} exige {len(up[SELECT_UP])}; {SELECT_DOWN} prepara {len(down[SELECT_DOWN])}")
print({cid: SHORT.get(cid, courses[cid].get('curto')) for cid in courses if len(SHORT.get(cid, courses[cid].get('curto') or '')) > 15})
