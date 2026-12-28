// O que cada lado enxerga. Fontes: protocolos/envelope-v3.md, protocolos/contas.md e
// evidencias/observador.json. "Ao conectar" é o servidor em funcionamento. "Guardado" é o banco.
import { area, canvas, flow, label, line, move, type Point, slab } from "../drawing/iso.ts";
import { phone, server } from "../drawing/parts.ts";
import { choices } from "../ui/choices.ts";
import { el, group, shape } from "../ui/dom.ts";
type State = "open" | "part" | "shut" | "none" | "unknown";
type Sight = [field: string, state: State, text: string, live?: string, kept?: string];
const states: Record<State, string> = {
  open: "Visível",
  part: "Parcial",
  shut: "Oculto",
  none: "Não exigido",
  unknown: "Não demonstrado",
};
const common: Sight[] = [
  [
    "Nome, telefone e e-mail",
    "none",
    "O cadastro não pede. O que a pessoa escrever por conta própria é escolha dela",
  ],
];
const traffic: Sight = [
  "Padrões de tráfego",
  "unknown",
  "A resistência à análise de volume e horário não foi avaliada",
];
const address: Sight = [
  "Endereço de rede",
  "open",
  "Aparece em cada pedido",
  "Vê sempre",
  "Não grava",
];
const operator: Record<string, Sight[]> = {
  v1: [
    ["Texto", "shut", "Só o destinatário abre", "Cifrado", "Cifrado, até a entrega"],
    ["Quem fala com quem", "open", "Conhece as duas contas", "Vê o par", "O par de contas"],
    ["Tamanho", "open", "Exato, em bytes", "Vê o valor", "O valor"],
    ["Horário", "open", "Momento de cada pedido", "Vê o instante", "A hora cheia"],
    address,
    ["Pseudônimo", "open", "O nome escolhido no perfil", "Vê o nome", "O nome"],
    [
      "Entrega",
      "open",
      "Sabe quando o destinatário buscou",
      "Vê a busca",
      "Recibo ligado ao remetente",
    ],
  ],
  mls: [
    ["Texto", "shut", "Só o destinatário abre", "Cifrado", "Cifrado, até a entrega"],
    ["Quem fala com quem", "open", "Conhece as duas contas", "Vê o par", "O par de contas"],
    ["Tamanho", "part", "Só a classe, entre três possíveis", "Vê a classe", "A classe"],
    ["Horário", "open", "Momento de cada pedido", "Vê o instante", "Só a ordem"],
    address,
    ["Pseudônimo", "open", "O nome escolhido no perfil", "Vê o nome", "O nome"],
    ["Entrega", "open", "Sabe quando o destinatário buscou", "Vê a busca", "Recibo ligado ao par"],
  ],
  v3: [
    ["Texto", "shut", "Só o destinatário abre", "Cifrado", "Cifrado, até a leitura"],
    [
      "Quem fala com quem",
      "part",
      "Pode tentar deduzir por endereço e horário",
      "Vê caixas, não contas",
      "Nenhum vínculo",
    ],
    ["Tamanho", "part", "Só a classe, entre duas possíveis", "Vê a classe", "A classe"],
    ["Horário", "open", "Momento de cada pedido", "Vê o instante", "Só o dia"],
    address,
    ["Pseudônimo", "shut", "Vai cifrado, só para o contato", "Cifrado", "Nada"],
    [
      "Entrega",
      "part",
      "Vê a caixa ser lida, sem saber de quem ela é",
      "Vê a leitura",
      "Sem recibo",
    ],
  ],
};
const device = (profile: string): Sight[] => [
  ["Texto", "open", "Legível para as duas pessoas"],
  ["Quem fala com quem", "part", "Só os próprios contatos"],
  ["Tamanho", "open", "Exato"],
  ["Horário", "open", "Quando enviou ou recebeu neste aparelho"],
  ["Endereço de rede", "shut", "O contato não vê o seu. O servidor fica no meio"],
  [
    "Pseudônimo",
    "open",
    profile === "v3" ? "O que o contato usa só nesta relação" : "O que o contato pôs no perfil",
  ],
  profile === "v3"
    ? ["Entrega", "shut", "Não há confirmação, de propósito"]
    : ["Entrega", "part", "Sabe que chegou ao navegador do contato, não que foi lida"],
];
export const profiles = [
  { value: "v1", label: "HPKE v1", note: "Por conta" },
  { value: "mls", label: "MLS experimental", note: "Por conta, opcional" },
  { value: "v3", label: "Relação v3", note: "Independente, sem conta" },
] as const;
const step = 40;
export function visibility(root: HTMLElement) {
  let selected = 1;
  let rows: HTMLElement[] = [];
  let plates: SVGElement[] = [];
  const side = choices(
    "Ponto de vista",
    [
      { value: "server", label: "Servidor" },
      { value: "device", label: "Aparelho de quem conversa" },
    ],
    show,
  );
  const profile = choices("Tipo de conversa", profiles, show, "cards");
  side.root.classList.add("side");
  profile.root.classList.add("profile");
  const stack = shape("g");
  const people = [
    phone([-46 - 125, -75 + 125], "small"),
    server([-52, -52]),
    phone([-46 + 125, -75 - 125], "small"),
  ];
  const svg = canvas(
    440,
    600,
    "",
    shape("path", { d: "M220 330V446", class: "lead dashed" }),
    move(220, 62, stack),
    move(
      220,
      528,
      flow([
        [-80, 80],
        [80, -80],
      ]),
      shape("g", { transform: "scale(.64)" }, people[2], people[1], people[0]),
    ),
    label(38, 588, "remetente", "note"),
    label(220, 588, "servidor", "note"),
    label(402, 588, "destinatário", "note"),
  );
  const list = el("dl", "", "sight");
  list.setAttribute("aria-live", "polite");
  root.append(
    group("div", "row viewControls", profile.root, side.root),
    group("div", "split", group("div", "plate frame", svg), list),
    el(
      "p",
      "Linhas baseadas no esquema do banco e no ensaio do operador. Um servidor malicioso pode gravar o que este código não grava. Pseudônimo não é anonimato.",
      "aside",
    ),
  );
  function pick(index: number) {
    selected = index;
    for (const [i, row] of rows.entries()) {
      row.classList.toggle("on", i === index);
      row.querySelector("button")?.setAttribute("aria-pressed", String(i === index));
    }
    for (const [i, plate] of plates.entries()) {
      plate.classList.toggle("on", i === index);
      plate.classList.toggle("above", i < index);
    }
  }
  function show() {
    const own = side.value === "device";
    const facts = own ? device(profile.value) : operator[profile.value];
    people[1].classList.toggle("on", !own);
    for (const i of [0, 2]) people[i].classList.toggle("on", own);
    // Cada placa é uma linha: cheia quando visível, meia quando parcial, tracejada quando oculta.
    plates = facts.map(([field, state], i) => {
      const z = -i * step;
      const half: Point[] = [
        [8, 8, z + 7],
        [142, 8, z + 7],
        [142, 58, z + 7],
        [8, 58, z + 7],
      ];
      const plate = shape(
        "g",
        { class: `sheet ${state}` },
        slab([0, 0, z], [150, 110, 7], 12),
        ...(state === "part" ? [area(half, "hatched")] : []),
        ...(state === "shut"
          ? [
              line([
                [20, 20, z + 7],
                [130, 90, z + 7],
              ]),
            ]
          : []),
      );
      plate.addEventListener("click", () => pick(i));
      const title = shape("title");
      title.textContent = `${field}: ${states[state]}`;
      plate.append(title);
      return plate;
    });
    stack.replaceChildren(...plates.toReversed());
    stack.setAttribute("transform", "translate(-17 0)");
    rows = [...facts, ...common, ...(own ? [] : [traffic])].map(
      ([field, state, text, live, kept], i) => {
        const name = el("dt");
        if (i < facts.length) {
          const b = el("button", field);
          b.type = "button";
          b.onclick = () => pick(i);
          name.append(b);
        } else name.append(el("span", field));
        const value = group("dd", "", el("strong", states[state], state), el("span", text));
        if (live && kept)
          value.append(
            group("small", "", el("i", "Ao conectar"), ` ${live}`),
            group("small", "", el("i", "Guardado"), ` ${kept}`),
          );
        return group("div", i < facts.length ? "" : "extra", name, value);
      },
    );
    list.replaceChildren(...rows);
    pick(selected);
  }
  side.value = "server";
  profile.value = "v1";
  show();
}
