// Cena comum: um aparelho em cada ponta e o servidor no meio, ligados por trajetos.
import { shape } from "../ui/dom.ts";
import { canvas, flow, grid, label, move, type Point } from "./iso.ts";
import { parcel, phone, server, travel } from "./parts.ts";
export type Place = "ana" | "server" | "bia";
const off = (p: Point): Point => [p[0] - 31, p[1] - 22, p[2] ?? 0];
const spots: Record<Place, Point> = {
  ana: off([-170, 210, 12]),
  server: off([0, 0, 72]),
  bia: off([210, -170, 12]),
};
const first: Point[] = [
  [-124, 210],
  [0, 210],
  [0, 56],
];
const second: Point[] = [
  [0, -56],
  [0, -170],
  [164, -170],
];
const between = (from: Place, to: Place): Point[] => {
  const there = [
    spots.ana,
    off([0, 210, 4]),
    off([0, 62, 4]),
    spots.server,
    off([0, -62, 4]),
    off([0, -170, 4]),
    spots.bia,
  ];
  const at = { ana: 0, server: 3, bia: 6 };
  return at[from] <= at[to]
    ? there.slice(at[from], at[to] + 1)
    : there.slice(at[to], at[from] + 1).reverse();
};
export function transit(name = "") {
  const ana = phone([-216, 135]);
  const relay = server([-52, -52]);
  const bia = phone([164, -245]);
  const ways = [flow(first), flow(second)];
  const load = parcel();
  const notes = shape("g", { class: "notes" });
  const svg = canvas(
    960,
    350,
    name,
    move(480, 196, grid(-330, 330, 66), ...ways, bia, relay, ana, load, notes),
  );
  const nodes = { ana, server: relay, bia };
  let place: Place = "ana";
  travel(load, [spots.ana]);
  return {
    svg,
    nodes,
    ways,
    load,
    // Acende quem está em foco. Os trechos ligados pulsam por um tempo curto.
    light(places: Place[], moving: number[] = []) {
      for (const [key, node] of Object.entries(nodes))
        node.classList.toggle("on", places.includes(key as Place));
      for (const [i, way] of ways.entries()) {
        way.classList.remove("live");
        if (!moving.includes(i)) continue;
        way.getBoundingClientRect();
        way.classList.add("live");
      }
    },
    async send(to: Place) {
      const route = between(place, to);
      place = to;
      await travel(load, route, 520 + route.length * 130);
    },
    say(words: string[]) {
      notes.replaceChildren(
        ...(words.length
          ? [
              shape("path", { d: "M-26 -112V-150H-64", class: "lead" }),
              ...words.map((text, i) => label(-74, -146 + i * 19, text, "", "end")),
            ]
          : []),
      );
    },
  };
}
