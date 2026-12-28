// Objetos que se repetem nos diagramas: aparelhos, servidor, envelope e bytes.
import { calm, shape } from "../ui/dom.ts";
import { area, box, line, on, type Point, project, round, slab } from "./iso.ts";
// Cada barra é um byte real. A altura é o valor, de 0 a 255.
export function wave(data: Uint8Array, kind: string, name: string) {
  const shown = data.slice(0, 56);
  const svg = shape("svg", {
    viewBox: `0 0 ${shown.length * 6} 64`,
    class: `wave ${kind}`,
    role: "img",
    "aria-label": name,
  });
  for (const [i, value] of shown.entries()) {
    const height = 3 + (value / 255) * 57;
    svg.append(shape("rect", { x: i * 6 + 1, y: 32 - height / 2, width: 3.4, height, rx: 1.7 }));
  }
  return svg;
}
export function phone([x, y, z = 0]: Point, kind = "") {
  const t = z + 10;
  return slab(
    [x, y, z],
    [92, 150, 10],
    14,
    `phone ${kind}`,
    area(round(x + 7, y + 7, 78, 136, 9, t), "line screen"),
    area(round(x + 14, y + 18, 44, 13, 6, t), "line"),
    area(round(x + 30, y + 38, 48, 13, 6, t), "line fill"),
    area(round(x + 14, y + 58, 34, 13, 6, t), "line"),
    area(round(x + 14, y + 118, 64, 15, 7, t), "line"),
  );
}
export function server([x, y, z = 0]: Point, kind = "") {
  const units = [0, 1, 2].map((i) => {
    const low = z + i * 25;
    return shape(
      "g",
      {},
      box([x, y, low], [104, 104, 20], i === 1 ? "tint" : ""),
      on(
        "left",
        [x, y + 104, low + 20],
        shape("rect", { x: 9, y: 7, width: 50, height: 6, rx: 3, class: "line" }),
        shape("circle", { cx: 82, cy: 10, r: 2.4, class: "led" }),
        shape("circle", { cx: 92, cy: 10, r: 2.4, class: "led" }),
      ),
    );
  });
  return shape("g", { class: `server ${kind}` }, ...units);
}
// O mesmo objeto representa o texto aberto e o envelope. Só a classe muda.
export function parcel() {
  return shape(
    "g",
    { class: "parcel" },
    shape(
      "g",
      { class: "letter" },
      slab(
        [0, 0],
        [62, 44, 3],
        6,
        "",
        ...[11, 20, 29].map((n, i) =>
          line([
            [9, n + 2, 3],
            [[52, 44, 30][i], n + 2, 3],
          ]),
        ),
      ),
    ),
    shape(
      "g",
      { class: "sealed" },
      box([0, 0], [62, 44, 22], "accent"),
      area(
        [
          [0, 0, 22],
          [62, 0, 22],
          [62, 44, 22],
          [0, 44, 22],
        ],
        "hatched",
      ),
      line([
        [0, 0, 22],
        [31, 24, 22],
        [62, 0, 22],
      ]),
    ),
  );
}
// Leva um objeto pelos vértices do trajeto, com duração proporcional à distância.
let turn = 0;
const latest = new WeakMap<Element, number>();
export async function travel(node: SVGElement, points: readonly Point[], ms = 900) {
  const id = ++turn;
  latest.set(node, id);
  for (const a of node.getAnimations()) a.cancel();
  const at = points.map(project);
  const place = ([x, y]: [number, number]) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  const end = place(at[at.length - 1]);
  node.style.transform = end;
  if (calm() || at.length < 2) return;
  const lengths = at.slice(1).map((p, i) => Math.hypot(p[0] - at[i][0], p[1] - at[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  let sum = 0;
  const frames = at.map((p, i) => {
    sum += i ? lengths[i - 1] : 0;
    return { transform: place(p), offset: Math.min(1, sum / total) };
  });
  await node.animate(frames, { duration: ms, easing: "ease-in-out" }).finished.catch(() => {});
}
