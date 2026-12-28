// Módulos editoriais da página inicial, cada um com desenho próprio.
import { area, box, canvas, grid, label, line, move, on, round, slab } from "../drawing/iso.ts";
import { phone } from "../drawing/parts.ts";
import { el, find, group, shape } from "../ui/dom.ts";
import { encapsulation } from "./kem.ts";
const identity = () => [
  grid(-240, 240, 48),
  slab([-92, -62], [184, 124, 8], 14, "ghost"),
  move(
    0,
    -40,
    slab(
      [-92, -62],
      [184, 124, 8],
      14,
      "",
      area(round(-76, -46, 44, 44, 22, 8), "line"),
      area(round(-18, -44, 92, 12, 6, 8), "accentFill"),
      ...[0, 1, 2].map((i) =>
        area(round(i ? -76 : -18, [-20, 14, 36][i], [92, 150, 110][i], 12, 6, 8), "hatched"),
      ),
    ),
  ),
];
const seen = () => {
  const open = [2, 3, 4];
  return [
    grid(-240, 240, 48),
    ...[0, 1, 2, 3, 4, 5, 6].flatMap((y) =>
      [0, 1, 2, 3, 4, 5, 6].map((x) => {
        const inside = x === 3 && open.includes(y);
        const at = (n: number) => -112 + n * 34;
        return inside
          ? box([at(x), at(y)], [20, 20, 16], "accent")
          : area(round(at(x), at(y), 20, 20, 10), "line");
      }),
    ),
    line(
      [
        [-20, -54, 0],
        [20, -54, 0],
        [20, 54, 0],
        [-20, 54, 0],
        [-20, -54, 0],
      ],
      "dashed",
    ),
  ];
};
// Alturas proporcionais aos bytes de encapsulamento.
const cost = () =>
  (
    [
      ["X25519", "classic", "teal"],
      ["ML-KEM", "quantum", "violet"],
      ["X-Wing", "both", "accent"],
    ] as const
  ).flatMap(([name, key, kind], i) => {
    const height = (encapsulation[key] / encapsulation.both) * 108;
    const x = -112 + i * 78;
    return [
      ...(i ? [] : [grid(-240, 240, 48)]),
      box([x, -24], [56, 56, height], kind),
      on("left", [x, 32, 0], label(28, 18, name, "tiny")),
    ];
  });
const questions = [
  {
    title: "Quanta identidade dá para dispensar?",
    text: "O cadastro pede duas senhas e mais nada. Nome real, telefone e e-mail ficam em branco porque não há campo para eles.",
    limit:
      "Pseudônimo não é anonimato. O endereço de rede e o horário continuam visíveis para o servidor.",
    source: "docs/protocolos/contas.md",
    draw: identity,
  },
  {
    title: "Quanto o servidor precisa saber?",
    text: "Nas conversas por conta, ele conhece o par. Nas relações independentes, guarda caixas sem conta, remetente ou hora.",
    limit:
      "Quem controla o servidor em funcionamento ainda pode tentar ligar as caixas por endereço e horário.",
    source: "research/evidencias/observador.json",
    draw: seen,
  },
  {
    title: "Quanto custa proteger em dobro?",
    text: "Juntar o método clássico ao pós-quântico leva o encapsulamento de 32 para 1.120 bytes. As colunas estão em escala.",
    limit:
      "O tamanho vem da especificação. O tempo depende do computador e precisa ser medido em cada um.",
    source: "docs/medicoes.md",
    draw: cost,
  },
];
const encounter = [
  () => [
    slab(
      [-62, -40],
      [124, 80, 8],
      10,
      "accent",
      line(
        [
          [22, -40, 8],
          [22, 40, 8],
        ],
        "dashed",
      ),
      area(round(-48, -22, 52, 10, 5, 8), "line"),
      area(round(-48, 0, 38, 10, 5, 8), "line"),
    ),
  ],
  () => [
    slab([-96, 14], [70, 70, 8], 14),
    slab([26, -84], [70, 70, 8], 14, "ghost"),
    line(
      [
        [-26, 49, 8],
        [61, 49, 8],
        [61, -14, 8],
      ],
      "dashed",
    ),
  ],
  () =>
    [0, 1].map((n) =>
      move(
        n ? 52 : -52,
        n ? -6 : 14,
        slab(
          [-36, -46],
          [72, 92, 8],
          10,
          "",
          ...[0, 1, 2, 3].flatMap((y) =>
            [0, 1, 2].map((x) =>
              area(
                round(-26 + x * 19, -36 + y * 20, 13, 11, 3, 8),
                (x + y * 2) % 3 ? "line" : "accentFill",
              ),
            ),
          ),
        ),
      ),
    ),
  () => [
    line(
      [
        [-60, 60, 8],
        [60, -60, 8],
      ],
      "strong",
    ),
    move(76, -4, shape("g", { transform: "scale(.62)" }, phone([-46, -75]))),
    move(-76, 4, shape("g", { transform: "scale(.62)" }, phone([-46, -75]))),
    box([-14, -14], [28, 28, 14], "accent"),
  ],
];
export function home() {
  find("#questions").append(
    ...questions.map(({ title, text, limit, source, draw }) =>
      group(
        "article",
        "module cut",
        el("h3", title),
        el("p", text),
        group("div", "plate", canvas(400, 270, "", move(200, 158, ...draw()))),
        group(
          "details",
          "",
          el("summary", "Limite e fonte"),
          el("p", limit),
          el("small", source, "mono"),
        ),
      ),
    ),
  );
  for (const [i, item] of [...document.querySelectorAll("#encounter li")].entries())
    item.prepend(group("div", "plate", canvas(300, 170, "", move(150, 82, ...encounter[i]()))));
}
