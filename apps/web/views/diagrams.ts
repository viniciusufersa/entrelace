// Um diagrama por protocolo. Cada função devolve o desenho e quem acende cada etapa.
import { area, box, canvas, grid, label, line, move, round, slab } from "../drawing/iso.ts";
import { phone } from "../drawing/parts.ts";
import { shape } from "../ui/dom.ts";
export type Diagram = { svg: SVGElement; stage(index: number): void };
const mark = (nodes: Record<string, SVGElement>, stages: string[], svg: SVGElement): Diagram => ({
  svg,
  stage(index) {
    const lit = (stages[index] ?? "").split(" ");
    for (const [name, node] of Object.entries(nodes))
      node.classList.toggle("on", lit.includes(name));
    svg.dataset.stage = String(index);
  },
});
const g = (kind: string, ...children: Node[]) => shape("g", { class: `part ${kind}` }, ...children);
const block = (x: number, name: string, note: string, height: number, kind = "") =>
  move(
    x,
    168,
    g(
      kind,
      box([-30, -30], [60, 60, height]),
      label(0, 66, name, "name"),
      label(0, 82, note, "note"),
    ),
  );
const inner = (node: Element) => node.firstElementChild as SVGElement;
export function hpke(): Diagram {
  const items = {
    ana: move(92, 170, g("", phone([-46, -75]), label(0, 104, "Ana", "name"))),
    kem: block(262, "X-Wing", "segredo", 40),
    kdf: block(382, "HKDF", "chaves", 22),
    aead: block(502, "AES-GCM", "texto cifrado", 40),
    sign: block(622, "Ed25519", "origem", 22),
    bia: move(868, 170, g("", phone([-46, -75]), label(0, 104, "Bia", "name"))),
    channel: shape(
      "g",
      {},
      g(
        "",
        shape("path", { d: "M676 168H770", class: "way arrow" }),
        label(722, 154, "envelope", "note"),
      ),
    ),
  };
  const nodes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, inner(v)]));
  const svg = canvas(
    960,
    300,
    "Envelope HPKE v1: Ana encapsula, deriva, cifra e assina. Bia faz o caminho inverso",
    move(480, 170, grid(-396, 396, 66)),
    shape("path", { d: "M176 168H232M292 168H352M412 168H472M532 168H592", class: "way arrow" }),
    ...Object.values(items),
  );
  return mark(nodes, ["ana bia", "kem", "kdf", "aead sign", "channel", "bia", "kem aead"], svg);
}
export function mls(): Diagram {
  const message = (x: number, y: number, name: string) =>
    move(x, y, g("", box([-20, -20], [40, 40, 24]), label(0, 42, name, "name")));
  const items = {
    leaves: shape(
      "g",
      {},
      g(
        "",
        shape("path", { d: "M92 74V54H92M92 96V170M92 54H92", class: "way" }),
        move(92, 74, slab([-26, -26], [52, 52, 8], 12), label(0, 4, "Ana", "name")),
        move(92, 214, slab([-26, -26], [52, 52, 8], 12), label(0, 4, "Bia", "name")),
      ),
    ),
    one: message(300, 84, "A1"),
    two: message(390, 84, "A2"),
    three: message(345, 212, "B1"),
    commit: move(530, 150, g("", box([-12, -92], [24, 184, 44]), label(0, 116, "Commit", "name"))),
    four: message(690, 212, "B2"),
    vault: move(
      858,
      140,
      g(
        "",
        slab([-46, -46], [92, 92, 26], 14),
        area(round(-20, -20, 40, 40, 20, 26), "line"),
        label(0, 84, "Estado", "name"),
      ),
    ),
    epoch: shape(
      "g",
      {},
      g(
        "",
        shape("path", { d: "M212 276H508", class: "rail teal" }),
        label(360, 294, "época 1", "note"),
      ),
    ),
    next: shape(
      "g",
      {},
      g(
        "",
        shape("path", { d: "M552 276H770", class: "rail violet" }),
        label(661, 294, "época 2", "note"),
      ),
    ),
  };
  const nodes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, inner(v)]));
  const svg = canvas(
    960,
    300,
    "Sessão MLS: duas pessoas, três mensagens na época 1, um Commit de Bia e a época 2",
    shape("path", { d: "M136 74H790M136 214H790", class: "way" }),
    ...Object.values(items),
  );
  return mark(
    nodes,
    [
      "leaves",
      "leaves epoch",
      "one two three epoch",
      "one two three epoch",
      "one epoch",
      "commit next four",
      "vault",
      "leaves vault",
    ],
    svg,
  );
}
export function relation(): Diagram {
  const names = ["Texto e tipo", "Duas assinaturas", "Preenchimento", "HPKE", "Caixa"];
  const notes = [
    "conteúdo em JSON",
    "Ed25519 e ML-DSA-65",
    "zeros até a classe",
    "X-Wing e AES-256-GCM",
    "endereço aleatório",
  ];
  const motif = [
    () => [0, 1, 2].map((i) => area(round(22, 18 + i * 24, [96, 70, 110][i], 13, 6, 8), "line")),
    () =>
      [16, 52].map((y, k) =>
        line(
          [0, 1, 2, 3, 4, 5].map((i) => [22 + i * 22, y + (i % 2) * 22 + k, 8] as const),
          k ? "violet" : "teal",
        ),
      ),
    () => [
      area(round(16, 16, 44, 64, 6, 8), "line fill"),
      area(round(66, 16, 74, 64, 6, 8), "hatched"),
    ],
    () => [
      area(round(14, 14, 128, 68, 10, 8), "hatched"),
      area(round(52, 28, 52, 40, 8, 8), "line fill"),
    ],
    () => [
      area(round(28, 22, 100, 52, 8, 8), "line dashed"),
      line([
        [48, 48, 8],
        [108, 48, 8],
      ]),
    ],
  ];
  const plates = names.map((_, i) =>
    move(
      480,
      282 - i * 52,
      g("", slab([-78, -48], [156, 96, 8], 12, "", move(-26, -63, ...motif[i]()))),
    ),
  );
  const labels = names.map((name, i) => {
    const y = 284 - i * 52;
    const right = i % 2 === 1;
    return shape(
      "g",
      {},
      g(
        "",
        shape("path", { d: right ? `M592 ${y}H700` : `M368 ${y}H260`, class: "lead" }),
        label(right ? 710 : 250, y - 2, name, "name", right ? "start" : "end"),
        label(right ? 710 : 250, y + 15, notes[i], "note", right ? "start" : "end"),
      ),
    );
  });
  const nodes = Object.fromEntries([
    ...plates.map((p, i) => [`p${i}`, inner(p)]),
    ...labels.map((p, i) => [`l${i}`, inner(p)]),
  ]);
  const svg = canvas(
    960,
    370,
    "Relação v3 em camadas: conteúdo, duas assinaturas, preenchimento, HPKE e a caixa sem conta",
    ...plates,
    ...labels,
  );
  return mark(nodes, ["p0 l0", "p1 l1", "p2 l2", "p3 l3", "p4 l4", "p0 l0 p1 l1", "p3 l3"], svg);
}
export function registry(): Diagram {
  const leaf = (x: number, name: string) =>
    move(x, 236, g("", box([-22, -22], [44, 44, 14]), label(0, 44, name, "name")));
  const node = (x: number, y: number, name: string) =>
    move(x, y, g("", slab([-20, -20], [40, 40, 10], 9), label(0, -34, name, "name")));
  const way = (d: string) => shape("g", {}, g("", shape("path", { d, class: "way" })));
  const items = {
    a: leaf(200, "v1"),
    b: leaf(320, "v2"),
    c: leaf(440, "v3"),
    d: leaf(560, "v4"),
    e: leaf(760, "v4 outra"),
    ab: node(260, 156, ""),
    cd: node(500, 156, ""),
    root: node(380, 76, "Raiz A"),
    other: node(700, 76, "Raiz B"),
    left: way("M200 230L260 162M320 230L260 162M260 150L380 82"),
    right: way("M440 230L500 162M560 230L500 162M500 150L380 82"),
    fork: way("M760 230L700 82M260 150L700 82"),
  };
  const nodes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, inner(v)]));
  const { left, right, fork, ...solid } = items;
  const svg = canvas(
    960,
    300,
    "Registro em árvore: quatro versões ligadas à raiz A e uma versão alternativa ligada à raiz B",
    left,
    right,
    fork,
    ...Object.values(solid),
  );
  return mark(
    nodes,
    [
      "a b c left ab",
      "d cd ab root right left",
      "a b c ab left root",
      "e other fork",
      "root other fork",
    ],
    svg,
  );
}
