// Projeção axonométrica e sólidos. x desce para a direita, y desce para a esquerda e z sobe.
import { shape } from "../ui/dom.ts";
export type Point = readonly [x: number, y: number, z?: number];
const c = 0.866;
export const project = ([x, y, z = 0]: Point): [number, number] => [(x - y) * c, (x + y) * 0.5 - z];
const fix = (n: number) => Number(n.toFixed(1));
const join = (points: (readonly [number, number])[]) =>
  points.map(([x, y]) => `${fix(x)} ${fix(y)}`).join("L");
export const trace = (points: readonly Point[], closed = true) =>
  `M${join(points.map(project))}${closed ? "Z" : ""}`;
export const line = (points: readonly Point[], kind = "") =>
  shape("path", { d: trace(points, false), class: `line ${kind}` });
export const area = (points: readonly Point[], kind = "") =>
  shape("path", { d: trace(points), class: kind });
export function round(x: number, y: number, w: number, h: number, r: number, z = 0): Point[] {
  const corners = [
    [x + w - r, y + r, -90],
    [x + w - r, y + h - r, 0],
    [x + r, y + h - r, 90],
    [x + r, y + r, 180],
  ];
  return corners.flatMap(([cx, cy, from]) =>
    Array.from({ length: 9 }, (_, i): Point => {
      const angle = ((from + i * 11.25) * Math.PI) / 180;
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle), z];
    }),
  );
}
// Prisma com três faces visíveis.
export function box([x, y, z = 0]: Point, [w, d, h]: Point, kind = "") {
  const top = z + (h ?? 0);
  return shape(
    "g",
    { class: `solid ${kind}` },
    area(
      [
        [x, y + d, z],
        [x + w, y + d, z],
        [x + w, y + d, top],
        [x, y + d, top],
      ],
      "left",
    ),
    area(
      [
        [x + w, y + d, z],
        [x + w, y, z],
        [x + w, y, top],
        [x + w, y + d, top],
      ],
      "right",
    ),
    area(
      [
        [x, y, top],
        [x + w, y, top],
        [x + w, y + d, top],
        [x, y + d, top],
      ],
      "top",
    ),
  );
}
// Placa de cantos arredondados. A lateral acompanha o contorno da frente.
export function slab(
  [x, y, z = 0]: Point,
  [w, d, h = 8]: Point,
  r: number,
  kind = "",
  ...motif: Node[]
) {
  const edge = round(x, y, w, d, r, z + h).map(project);
  const at = (better: (a: number, b: number) => boolean) =>
    edge.reduce((best, p, i) => (better(p[0], edge[best][0]) ? i : best), 0);
  const [right, left] = [at((a, b) => a > b), at((a, b) => a < b)];
  const front = edge.slice(right, left + 1);
  const under = front.map(([px, py]): [number, number] => [px, py + h]).reverse();
  return shape(
    "g",
    { class: `solid ${kind}` },
    shape("path", { d: `M${join([...front, ...under])}Z`, class: "side" }),
    shape("path", { d: `M${join(edge)}Z`, class: "top" }),
    ...motif,
  );
}
// Desenha no plano escolhido, com coordenadas próprias. Serve para textos e padrões.
export function on(plane: "top" | "left" | "right", at: Point, ...children: Node[]) {
  const [x, y] = project(at);
  const matrix = { top: `${c} .5 ${-c} .5`, left: `${c} .5 0 1`, right: `${c} -.5 0 1` }[plane];
  return shape("g", { transform: `matrix(${matrix} ${fix(x)} ${fix(y)})` }, ...children);
}
export function label(x: number, y: number, text: string, kind = "", anchor = "middle") {
  const node = shape("text", { x, y, class: kind, "text-anchor": anchor });
  node.textContent = text;
  return node;
}
// Malha de construção, como em desenho técnico.
export const grid = (from: number, to: number, step: number, z = 0) =>
  shape(
    "g",
    { class: "guide" },
    ...Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step).map(
      (n) =>
        shape("path", {
          d:
            trace(
              [
                [from, n, z],
                [to, n, z],
              ],
              false,
            ) +
            trace(
              [
                [n, from, z],
                [n, to, z],
              ],
              false,
            ),
        }),
    ),
  );
// Trajeto com pulsos. A repetição é curta e termina sozinha.
export const flow = (points: readonly Point[], kind = "") =>
  shape(
    "g",
    { class: `flow ${kind}` },
    shape("path", { d: trace(points, false), class: "way" }),
    shape("path", { d: trace(points, false), class: "pulse" }),
  );
export function canvas(width: number, height: number, name: string, ...children: Node[]) {
  return shape(
    "svg",
    {
      viewBox: `0 0 ${width} ${height}`,
      class: "drawing",
      ...(name ? { role: "img", "aria-label": name } : { "aria-hidden": "true" }),
    },
    ...children,
  );
}
export const move = (x: number, y: number, ...children: Node[]) =>
  shape("g", { transform: `translate(${fix(x)} ${fix(y)})` }, ...children);
// Matriz de pontos 5 por 5. Cada linha é um número de cinco bits.
export function dots(rows: readonly number[]) {
  const svg = shape("svg", { viewBox: "0 0 25 25", class: "dots", "aria-hidden": "true" });
  for (const [y, row] of rows.entries())
    for (let x = 0; x < 5; x++)
      svg.append(
        shape("circle", {
          cx: 2.5 + x * 5,
          cy: 2.5 + y * 5,
          r: 1.7,
          class: (row >> (4 - x)) & 1 ? "lit" : "",
        }),
      );
  return svg;
}
