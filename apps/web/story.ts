import { decode, generate, open, seal, type Keys } from "../../packages/crypto.ts";
import type { Envelope } from "../../packages/schema.ts";
import { el, find, press, shape, wave } from "./figures.ts";

// Arquitetura em camadas
type Point = [number, number];
type Layer = { name: string; lead: string; limit: string; code: string; draw(): SVGElement[] };
const wide = 300;
const deep = 190;
// Projeção isométrica de um ponto do plano.
const project = ([x, y]: Point): Point => [(x - y) * 0.866, (x + y) * 0.5];
const path = (points: Point[], closed = true) =>
  `M${points
    .map((p) =>
      project(p)
        .map((n) => n.toFixed(1))
        .join(" "),
    )
    .join("L")}${closed ? "Z" : ""}`;
function round(x: number, y: number, w: number, h: number, r: number): Point[] {
  const corners = [
    [x + w - r, y + r, -90],
    [x + w - r, y + h - r, 0],
    [x + r, y + h - r, 90],
    [x + r, y + r, 180],
  ];
  return corners.flatMap(([cx, cy, from]) =>
    Array.from({ length: 9 }, (_, i): Point => {
      const angle = ((from + i * 11.25) * Math.PI) / 180;
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
    }),
  );
}
const line = (points: Point[], kind = "") =>
  shape("path", { d: path(points, false), class: `line ${kind}` });
const area = (points: Point[], kind = "") => shape("path", { d: path(points), class: kind });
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
function architecture() {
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
      d: path(outline),
      class: "side",
      transform: `translate(0 ${thick})`,
    });
    const body = shape(
      "g",
      { class: "body" },
      lower,
      shape("path", { d: path(outline), class: "top" }),
      side(left),
      side(right),
      shape("g", { class: "motif" }, ...layer.draw()),
    );
    const plate = shape(
      "g",
      { class: "plate", transform: `translate(273 ${rise + i * step})` },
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

// Percurso de uma mensagem
const samples = ["Encontro às 15h", "Levo o livro amanhã", "Combinado, até já"];
const stages = ["Escrever", "Cifrar", "Transmitir", "Abrir"];
type Run = { envelope: Envelope; opened: string };
function journey() {
  const root = find("#journeyDemo");
  const ends = find("#journeyDemo .ends");
  const caption = find("#journeyDemo .caption");
  const controls = find("#journeyDemo .controls");
  let keys: Promise<[Keys, Keys]> | undefined;
  let text = samples[0];
  let result: Run | undefined;
  let current = 0;
  const go = (label: string, kind: string, click: () => void) => {
    const b = el("button", label, kind);
    b.type = "button";
    b.onclick = click;
    return b;
  };
  const back = go("Anterior", "outline", () => move(current - 1));
  const next = go("Cifrar", "primary", () => move(current + 1));
  const restart = go("Recomeçar", "quiet", () => move(0));
  controls.append(back, next, restart);
  const marks = stages.map((name, i) => {
    const item = el("li");
    const b = go(name, "", () => move(i));
    item.append(b);
    return item;
  });
  find("#journeyDemo .stages").append(...marks);
  async function run(): Promise<Run> {
    keys ??= Promise.all([generate("ana"), generate("bia")]);
    const [ana, bia] = await keys;
    const envelope = await seal(ana, bia.device, text);
    return { envelope, opened: await open(bia, ana.device, envelope) };
  }
  function box(title: string, kind: string, ...content: Node[]) {
    const node = el("div", "", kind);
    node.append(el("h3", title), ...content);
    return node;
  }
  async function move(to: number) {
    if (to < 0 || to >= stages.length) return;
    const held = controls.contains(document.activeElement);
    if (to && !result) {
      next.disabled = true;
      try {
        result = await run();
      } catch {
        caption.replaceChildren(el("p", "Este navegador não executou a cifra. Nada foi simulado."));
        return;
      } finally {
        next.disabled = false;
      }
    }
    if (!to) result = undefined;
    current = to;
    root.dataset.stage = String(to);
    for (const [i, item] of marks.entries()) {
      item.classList.toggle("done", i < to);
      const b = item.firstElementChild;
      if (i === to) b?.setAttribute("aria-current", "step");
      else b?.removeAttribute("aria-current");
    }
    back.hidden = restart.hidden = !to;
    next.hidden = to === stages.length - 1;
    // O botão em uso pode ter sumido. O foco passa ao que sobrou, para quem navega por teclado.
    if (held && !controls.contains(document.activeElement)) (next.hidden ? restart : next).focus();
    next.textContent = stages[to + 1] ?? "";
    show();
  }
  function show() {
    const e = result?.envelope;
    const body = e ? decode(e.body) : new Uint8Array();
    const plain = new TextEncoder().encode(text);
    const cipher = () =>
      wave(body, "sealed", `Primeiros bytes do conteúdo cifrado, ${body.length} no total`);
    const written = el("p", text, "words");
    const own: Node[] = [];
    if (!current) {
      const choice = el("fieldset", "", "choices");
      choice.setAttribute("aria-label", "Texto fictício");
      choice.append(
        ...samples.map((sample) => {
          const b = go(sample, "", () => {
            text = sample;
            press(choice.children, (x) => x === b);
          });
          b.setAttribute("aria-pressed", String(sample === text));
          return b;
        }),
      );
      own.push(choice);
    } else {
      own.push(written, wave(plain, "plain", `Bytes do texto, ${plain.length} no total`));
      if (current === 1) own.push(cipher());
    }
    const waiting = (words: string) => el("p", words, "idle");
    const transit: Node[] =
      current < 2 || !e
        ? [waiting("Ainda não recebeu nada")]
        : [
            cipher(),
            el(
              "p",
              `Lê: remetente ${e.from}, destino ${e.to}, tamanho exato, horário e endereço de rede.`,
            ),
          ];
    const arrival: Node[] =
      current < 2 || !result
        ? [waiting("Ainda não recebeu nada")]
        : current === 2
          ? [cipher()]
          : [cipher(), el("p", result.opened, "words")];
    ends.replaceChildren(
      box("Aparelho de Ana", current < 2 ? "now" : "", ...own),
      box("Servidor", current === 2 ? "now" : "", ...transit),
      box("Aparelho de Bia", current === 3 ? "now" : "", ...arrival),
    );
    const total = e ? new TextEncoder().encode(JSON.stringify(e)).length : 0;
    const words = [
      "O texto existe só no aparelho de Ana. Nada é enviado enquanto ela escreve.",
      `Os ${plain.length} bytes do texto viraram ${body.length}, já com 16 de autenticação. Junto vão ${e ? decode(e.enc).length.toLocaleString("pt-BR") : 0} bytes do X-Wing, que só a chave de Bia usa, e a assinatura de Ana.`,
      `O envelope completo tem ${total.toLocaleString("pt-BR")} bytes. O servidor guarda e entrega sem conseguir ler o texto, mas vê os dados em volta dele.`,
      "O aparelho de Bia confere a assinatura e a autenticação antes de mostrar o texto. Se um byte mudar no caminho, nada é aberto.",
    ];
    caption.replaceChildren(
      el("p", words[current]),
      el(
        "small",
        current
          ? "Cifra real, executada agora com o envelope HPKE v1. O transporte é ilustrado. Cada barra é um byte. No MLS as chaves avançam a cada mensagem, e na relação independente o remetente também vai cifrado."
          : "Escolha um dos textos fictícios e continue.",
      ),
    );
  }
  move(0);
}

// O que cada lado enxerga. Fontes: protocolos/envelope-v3.md e evidencias/observador.json.
type Sight = [field: string, state: "open" | "part" | "shut", text: string];
const sights: Record<string, Record<string, Sight[]>> = {
  server: {
    v1: [
      ["Texto", "shut", "Cifrado"],
      ["Quem fala com quem", "open", "Guarda o par de contas"],
      ["Tamanho", "open", "Exato, em bytes"],
      ["Horário", "open", "Vê o momento de cada pedido. Guarda a hora cheia"],
      ["Endereço de rede", "open", "Vê em cada pedido. Não grava"],
      ["Pseudônimo", "open", "Guarda o nome escolhido no perfil"],
      ["Entrega", "open", "Sabe quando o destinatário buscou"],
    ],
    mls: [
      ["Texto", "shut", "Cifrado"],
      ["Quem fala com quem", "open", "Guarda o par de contas"],
      ["Tamanho", "part", "Só a classe, entre três possíveis"],
      ["Horário", "open", "Vê o momento de cada pedido. Guarda só a ordem"],
      ["Endereço de rede", "open", "Vê em cada pedido. Não grava"],
      ["Pseudônimo", "open", "Guarda o nome escolhido no perfil"],
      ["Entrega", "open", "Sabe quando o destinatário buscou"],
    ],
    v3: [
      ["Texto", "shut", "Cifrado"],
      [
        "Quem fala com quem",
        "part",
        "Não guarda o vínculo. Pode tentar deduzir por endereço e horário",
      ],
      ["Tamanho", "part", "Só a classe, entre duas possíveis"],
      ["Horário", "open", "Vê o momento de cada pedido. Guarda o dia"],
      ["Endereço de rede", "open", "Vê em cada pedido. Não grava"],
      ["Pseudônimo", "shut", "Vai cifrado, só para o contato"],
      ["Entrega", "part", "Vê a caixa ser lida, sem saber de quem ela é"],
    ],
  },
  device: Object.fromEntries(
    ["v1", "mls", "v3"].map((profile): [string, Sight[]] => [
      profile,
      [
        ["Texto", "open", "Legível para as duas pessoas"],
        ["Quem fala com quem", "part", "Só os próprios contatos"],
        ["Tamanho", "open", "Exato"],
        ["Horário", "open", "Quando enviou ou recebeu neste aparelho"],
        ["Endereço de rede", "shut", "O contato não vê o seu. O servidor fica no meio"],
        [
          "Pseudônimo",
          "open",
          profile === "v3"
            ? "O que o contato usa só nesta relação"
            : "O que o contato pôs no perfil",
        ],
        [
          "Entrega",
          profile === "v3" ? "shut" : "part",
          profile === "v3"
            ? "Não há confirmação, de propósito"
            : "Sabe que chegou ao navegador do contato, não que foi lida",
        ],
      ],
    ]),
  ),
};
const states = { open: "Visível", part: "Parcial", shut: "Oculto" };
function views() {
  const select = find<HTMLSelectElement>("#viewProfile");
  const buttons = document.querySelectorAll<HTMLElement>("#views [data-view]");
  let side = "server";
  const show = () => {
    press(buttons, (b) => b.dataset.view === side);
    find("#views .sight").replaceChildren(
      ...sights[side][select.value].map(([field, state, text]) => {
        const row = el("div");
        const value = el("dd");
        value.append(el("strong", states[state], state), el("span", text));
        row.append(el("dt", field), value);
        return row;
      }),
    );
  };
  for (const b of buttons)
    b.onclick = () => {
      side = b.dataset.view ?? side;
      show();
    };
  select.onchange = show;
  show();
}
export function setupStory() {
  architecture();
  journey();
  views();
}
