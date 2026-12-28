// Encapsulamento em escala: cada lâmina vale 32 bytes. O X-Wing junta as duas partes.
import { canvas, grid, label, move, slab } from "../drawing/iso.ts";
import { choices } from "../ui/choices.ts";
import { el, find, group, number, shape } from "../ui/dom.ts";
export const encapsulation = { classic: 32, quantum: 1088, both: 1120 };
type Part = keyof typeof encapsulation;
const names: Record<Part, string> = {
  classic: "X25519",
  quantum: "ML-KEM-768",
  both: "X-Wing",
};
const parts: Record<Part, { kind: string; title: string; text: string }> = {
  classic: {
    kind: "Clássico",
    title: "X25519, o método clássico",
    text: "Estudado há muitos anos e usado em boa parte da internet. Um computador quântico grande o bastante poderia quebrá-lo, inclusive em tráfego gravado hoje.",
  },
  quantum: {
    kind: "Pós-quântico",
    title: "ML-KEM-768, o método pós-quântico",
    text: "Padronizado pelo NIST em 2024 para resistir também a computadores quânticos. É mais recente e teve menos tempo de análise.",
  },
  both: {
    kind: "Híbrido",
    title: "X-Wing, os dois juntos",
    text: "Os dois segredos entram em uma única derivação, junto com dados do X25519 e um rótulo fixo. O objetivo é que a chave continue protegida enquanto um dos dois métodos resistir. Não é uma simples concatenação feita aqui. O projeto usa a implementação de uma biblioteca.",
  },
};
const unit = 32;
const thin = 6.2;
function tower(part: Part, size: number) {
  const count = encapsulation[part] / unit;
  return shape(
    "g",
    {},
    ...Array.from({ length: count }, (_, i) =>
      slab(
        [0, 0, i * thin],
        [size, size, thin],
        7,
        // A primeira lâmina do X-Wing é a parte clássica.
        part === "classic" || (part === "both" && !i) ? "teal" : "violet",
      ),
    ),
  );
}
export function towers(choose?: (part: Part) => void) {
  const order: Part[] = ["classic", "quantum", "both"];
  const nodes = order.map((part, i) => {
    const node = move(130 + i * 200, 276, tower(part, 88));
    node.setAttribute("class", "tower");
    node.append(
      label(0, 122, names[part], "name"),
      label(0, 142, `${number(encapsulation[part])} B`, "note"),
    );
    if (choose) node.addEventListener("click", () => choose(part));
    return node;
  });
  const svg = canvas(
    660,
    436,
    "Lâminas de 32 bytes empilhadas: X25519 tem 1, ML-KEM-768 tem 34 e X-Wing tem 35",
    move(330, 320, grid(-396, 396, 66)),
    ...nodes,
  );
  svg.classList.add("towers");
  return {
    svg,
    select(part?: Part) {
      for (const [i, node] of nodes.entries())
        node.classList.toggle("dim", !!part && order[i] !== part);
    },
  };
}
function chip() {
  // Contornos em degraus que convergem no centro.
  const circuit = (side: 1 | -1, kind: string) =>
    shape(
      "g",
      { class: `circuit ${kind}` },
      ...[0, 1, 2, 3].map((i) => {
        const x = (n: number) => 360 + side * n;
        const y = 62 + i * 45;
        const inner = 107 + i * 15;
        return shape("path", {
          d: `M${x(340)} ${y}H${x(230 - i * 8)}L${x(190 - i * 8)} ${inner}H${x(92)}`,
        });
      }),
    );
  const octagon = (r: number) =>
    Array.from({ length: 8 }, (_, i) => {
      const angle = ((i + 0.5) * Math.PI) / 4;
      return `${(360 + r * Math.cos(angle)).toFixed(1)} ${(130 + r * Math.sin(angle)).toFixed(1)}`;
    }).join(" ");
  return canvas(
    720,
    260,
    "",
    circuit(1, "violet"),
    circuit(-1, "teal"),
    shape("polygon", { points: octagon(98), class: "shell" }),
    shape("polygon", { points: octagon(82), class: "plateau" }),
    shape("circle", { cx: 360, cy: 130, r: 56, class: "seal" }),
    label(360, 128, "X-Wing", "name"),
    label(360, 148, "uma só chave", "note"),
  );
}
export function hybrid() {
  const root = find("#hybrid .body");
  const pick = choices(
    "Mecanismo",
    (["classic", "quantum", "both"] as const).map((value) => ({ value, label: names[value] })),
    (value) => show(value as Part),
  );
  pick.root.id = "part";
  const stack = towers((part) => {
    pick.value = part;
    show(part);
  });
  const joint = chip();
  joint.classList.add("chip");
  const facts = el("dl", "", "figures");
  const text = group("div", "explain");
  text.setAttribute("aria-live", "polite");
  root.append(
    group("div", "row viewControls", pick.root),
    group(
      "div",
      "split wide",
      group("div", "plate frame", stack.svg),
      group("div", "", facts, text, group("div", "plate", joint)),
    ),
  );
  function show(part: Part) {
    stack.select(part);
    joint.classList.remove("classic", "quantum", "both");
    joint.classList.add(part);
    const { kind, title, text: words } = parts[part];
    facts.replaceChildren(
      group(
        "div",
        "",
        el("dt", "Material transmitido"),
        el("dd", `${number(encapsulation[part])} B`),
      ),
      group("div", "", el("dt", "Construção"), el("dd", kind)),
    );
    text.replaceChildren(
      el("h4", title),
      el("p", words),
      el(
        "small",
        "Cada lâmina vale 32 bytes. É só o encapsulamento, valor fixo da especificação. A mensagem completa leva também o texto cifrado, a assinatura e os campos do envelope.",
      ),
    );
  }
  pick.value = "both";
  show("both");
}
