// Cinco responsabilidades. Rótulo, camada, linha-guia e texto mudam juntos.
import { el, find, press, shape } from "../ui/dom.ts";
import { area, line, type Point, project, round, trace } from "../drawing/iso.ts";
type Layer = { name: string; lead: string; limit: string; code: string; draw(): SVGElement[] };
const wide = 300;
const deep = 190;
const layers: Layer[] = [
  {
    name: "Messenger",
    lead: "A parte que você usa. Mostra conversas, pedidos, avisos e o estado de cada envio.",
    limit:
      "Um botão desabilitado não protege ninguém. As mesmas regras são conferidas de novo no cliente e no servidor.",
    code: "apps/web",
    draw: () => [
      area(round(28, 24, 128, 30, 12), "line"),
      area(round(146, 66, 126, 30, 12), "line fill"),
      area(round(28, 108, 92, 30, 12), "line"),
      area(round(28, 152, 210, 20, 9), "line"),
      area(round(248, 152, 24, 20, 9), "line fill"),
    ],
  },
  {
    name: "Identity",
    lead: "Pseudônimos, chaves públicas e a comparação que liga uma chave a uma pessoa.",
    limit:
      "Um pseudônimo não prova quem alguém é. Sem comparar as impressões por outro canal, uma troca de chave passa despercebida.",
    code: "packages/directory.ts, consent.ts, transparency.ts",
    draw: () => [
      area(round(58, 38, 122, 72, 36), "line"),
      area(round(120, 78, 122, 72, 36), "line"),
      area(round(76, 54, 86, 40, 20), "line"),
      area(round(138, 94, 86, 40, 20), "line"),
      area(round(24, 140, 16, 16, 8), "line fill"),
      area(round(262, 30, 16, 16, 8), "line fill"),
      line([
        [40, 148],
        [92, 148],
        [116, 124],
      ]),
      line([
        [262, 38],
        [208, 38],
        [184, 62],
      ]),
    ],
  },
  {
    name: "Core",
    lead: "Cifra, assina, abre e guarda o estado das sessões. São três perfis, sem troca automática entre eles.",
    limit:
      "Usa bibliotecas conhecidas, mas a composição é deste projeto e não passou por auditoria independente.",
    code: "packages/crypto.ts, relay.ts e apps/lab/mls",
    draw: () =>
      [0, 1].flatMap((strand) =>
        Array.from({ length: 9 }, (_, j) =>
          line(
            Array.from({ length: 61 }, (_, i): Point => {
              const t = i / 60;
              // A amplitude cai nas pontas, onde os dois feixes se encontram.
              const height = Math.sin(t * Math.PI) ** 0.7 * (34 + j * 4);
              const turn = t * Math.PI * 3 + strand * Math.PI;
              return [22 + t * 256, 95 + Math.sin(turn) * height];
            }),
            strand ? "violet" : "teal",
          ),
        ),
      ),
  },
  {
    name: "Privacy",
    lead: "Consentimento antes da conversa e o mínimo de dados guardado no servidor.",
    limit: "O servidor ainda vê endereço de rede, horários e volume. Isso não é anonimato.",
    code: "apps/server/privacy.ts, relay.ts",
    draw: () =>
      [
        [96, 60, 66],
        [48, 120, 54],
        [132, 42, 48],
        [72, 84, 66],
      ].flatMap((row, y) => {
        let x = 28;
        return row.map((w, i) => {
          const item = area(
            round(x, 28 + y * 36, w, 22, 9),
            (i + y) % 3 ? "line dashed" : "line fill",
          );
          x += w + 10;
          return item;
        });
      }),
  },
  {
    name: "Crypto Lab",
    lead: "Mede e testa com chaves descartáveis, sem acesso às suas conversas.",
    limit: "Uma medição vale para aquele computador. Um teste que passa não é prova de segurança.",
    code: "apps/lab, research",
    draw: () => [
      line([
        [36, 24],
        [36, 164],
        [278, 164],
      ]),
      ...[48, 104, 76, 122].map((h, i) =>
        area(round(62 + i * 54, 164 - h, 28, h - 3, 5), i % 2 ? "line fill" : "line"),
      ),
      ...[60, 95, 130].map((y) =>
        line([
          [30, y],
          [42, y],
        ]),
      ),
    ],
  },
];
const step = 92;
const thick = 9;
const rise = 26;
export function architecture() {
  const list = find("#architecture .layerList");
  const text = find("#architecture .layerText");
  const svg = shape("svg", { viewBox: "0 -34 640 692", "aria-hidden": "true" });
  const outline = round(0, 0, wide, deep, 20);
  const edges = outline.map(project);
  const left = edges.reduce((a, b) => (b[0] < a[0] ? b : a));
  const right = edges.reduce((a, b) => (b[0] > a[0] ? b : a));
  const side = ([x, y]: Point) => shape("path", { d: `M${x} ${y}v${thick}`, class: "edge" });
  const plates = layers.map((layer, i) => {
    const lower = shape("path", {
      d: trace(outline),
      class: "side",
      transform: `translate(0 ${thick})`,
    });
    const body = shape(
      "g",
      { class: "body" },
      lower,
      shape("path", { d: trace(outline), class: "top" }),
      side(left),
      side(right),
      shape("g", { class: "motif" }, ...layer.draw()),
    );
    const plate = shape(
      "g",
      { class: "layer", transform: `translate(273 ${rise + i * step})` },
      body,
    );
    plate.addEventListener("click", () => choose(i));
    return plate;
  });
  const levels = layers.map((_, i) => rise + i * step + 104);
  const lead = shape("path", { class: "lead" });
  const dot = shape("rect", { class: "dot", width: 7, height: 7, x: 144 });
  // De baixo para cima, para que a camada superior cubra as outras.
  svg.append(...plates.toReversed(), lead, dot);
  const buttons = layers.map(({ name }, i) => {
    const b = el("button", name);
    b.type = "button";
    b.onclick = () => choose(i);
    b.style.top = `${((levels[i] + 34) / 692) * 100}%`;
    return b;
  });
  function choose(index: number) {
    press(buttons, (b) => b === buttons[index]);
    for (const [i, plate] of plates.entries()) {
      plate.classList.toggle("on", i === index);
      plate.classList.toggle("above", i < index);
    }
    lead.setAttribute("d", `M0 ${levels[index]}H144`);
    dot.setAttribute("y", String(levels[index] - 3.5));
    const { name, lead: what, limit, code } = layers[index];
    text.replaceChildren(
      el("h3", name),
      el("p", what),
      el("h4", "Limite"),
      el("p", limit),
      el("small", `No código: ${code}`),
    );
  }
  list.append(...buttons);
  find("#architecture .layerArt").append(svg);
  find("#layerAll").append(
    ...layers.map(({ name, lead: what, limit }) => {
      const row = el("div");
      row.append(el("dt", name), el("dd", `${what} ${limit}`));
      return row;
    }),
  );
  choose(2);
}
