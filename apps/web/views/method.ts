// Ilustrações das etapas da metodologia e índice que acompanha a leitura.
import { area, box, canvas, flow, grid, line, move, round, slab } from "../drawing/iso.ts";
import { find, shape } from "../ui/dom.ts";
const wave = (y: number, z: number) =>
  Array.from({ length: 25 }, (_, i) => [-70 + i * 6, y + Math.sin(i * 0.9) * 9, z] as const);
const scenes: Record<string, () => Node[]> = {
  // Duas curvas possíveis sobre a mesma folha.
  question: () => [
    slab([-110, -90], [220, 180, 6], 8),
    line([
      [-84, 62, 6],
      [84, 62, 6],
    ]),
    line([
      [-84, 62, 6],
      [-84, -68, 6],
    ]),
    line(
      [
        [-84, 50, 6],
        [84, 20, 6],
      ],
      "teal",
    ),
    line(
      [
        [-84, 50, 6],
        [84, -54, 6],
      ],
      "violet dashed",
    ),
    area(round(-4, -84, 26, 26, 13, 6), "line"),
  ],
  // O que muda e o que fica fixo.
  setup: () => [
    slab([-120, -70], [240, 140, 14], 14),
    ...[0, 1, 2].map((i) =>
      box([-96 + i * 72, -46, 14], [46, 46, 26], ["teal", "violet", "accent"][i]),
    ),
    area(round(-96, 24, 118, 22, 6, 14), "hatched"),
    area(round(34, 24, 62, 22, 6, 14), "hatched"),
  ],
  // Ordem rotativa: cada volta começa por outro mecanismo.
  method: () => [
    flow([
      [-130, -60],
      [130, -60],
      [130, 60],
      [-130, 60],
      [-130, -60],
    ]),
    ...[0, 1, 2].flatMap((row) =>
      [0, 1, 2].map((i) =>
        box(
          [-96 + i * 72, -58 + row * 48],
          [38, 26, 18],
          ["teal", "violet", "accent"][(i + row) % 3],
        ),
      ),
    ),
  ],
  // O cronômetro cobre só o trecho entre as marcas.
  measure: () => [
    slab([-130, -46], [260, 92, 8], 10),
    ...Array.from({ length: 13 }, (_, i) =>
      line([
        [-114 + i * 19, 40, 8],
        [-114 + i * 19, i % 3 ? 28 : 18, 8],
      ]),
    ),
    box([-38, -30, 8], [95, 34, 20], "accent"),
    line(
      [
        [-38, -70, 8],
        [-38, 60, 8],
      ],
      "dashed",
    ),
    line(
      [
        [57, -70, 8],
        [57, 60, 8],
      ],
      "dashed",
    ),
  ],
  // Medianas da série de referência, em escala: 1,484, 1,984 e 6,097 ms.
  findings: () => [
    slab([-124, -56], [248, 112, 6], 10),
    ...[1.484, 1.984, 6.097].flatMap((v, i) => {
      const x = -100 + i * 76;
      return [box([x, -24, 6], [48, 48, v * 17], ["teal", "violet", "accent"][i])];
    }),
  ],
  // Mesmo ponto de partida, mesma saída.
  repeat: () => [
    line(
      [
        [-40, 34],
        [40, -34],
      ],
      "dashed",
    ),
    ...[0, 1].map((n) =>
      move(
        n ? 92 : -92,
        n ? -14 : 14,
        slab([-52, -52], [104, 104, 8], 12),
        line(
          wave(-10, 8).map(([x, y, z]) => [x * 0.55, y, z] as const),
          "violet",
        ),
        line(
          wave(18, 8).map(([x, y, z]) => [x * 0.55, y, z] as const),
          "teal",
        ),
      ),
    ),
  ],
  // O que fica fora do alcance das medições.
  limits: () => [
    slab([-60, -60], [120, 120, 20], 16, "accent"),
    ...[88, 116, 144].map((r, i) =>
      line(
        [...round(-r, -r, r * 2, r * 2, 26, 0), round(-r, -r, r * 2, r * 2, 26, 0)[0]],
        i ? "dashed" : "",
      ),
    ),
  ],
};
export function method() {
  for (const [id, draw] of Object.entries(scenes))
    find(`#${id} .plate`).append(
      canvas(520, 330, "", move(260, 178, shape("g", {}, grid(-288, 288, 48)), ...draw())),
    );
  const links = [...document.querySelectorAll<HTMLAnchorElement>("#docs .index a")];
  const mark = (id: string) => {
    for (const a of links) {
      if (a.hash === `#${id}`) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
  };
  const seen = new IntersectionObserver(
    (entries) => {
      const entry = entries.find((x) => x.isIntersecting);
      if (entry) mark(entry.target.id);
    },
    { rootMargin: "-20% 0px -65% 0px" },
  );
  for (const id of Object.keys(scenes)) seen.observe(find(`#${id}`));
  mark("question");
}
