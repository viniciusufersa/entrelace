// Peças comuns aos desenhos e às demonstrações. Tudo é criado com nós, sem HTML dinâmico.
const ns = "http://www.w3.org/2000/svg";
type Values = Record<string, string | number>;
export function shape(tag: string, values: Values = {}, ...children: Node[]) {
  const node = document.createElementNS(ns, tag);
  for (const [name, value] of Object.entries(values)) node.setAttribute(name, String(value));
  node.append(...children);
  return node;
}
export function el<T extends keyof HTMLElementTagNameMap>(tag: T, text = "", kind = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (kind) node.className = kind;
  return node;
}
export const find = <T extends Element = HTMLElement>(query: string) =>
  document.querySelector(query) as T;
export function press(buttons: Iterable<Element>, chosen: (b: HTMLElement) => boolean) {
  for (const b of buttons) b.setAttribute("aria-pressed", String(chosen(b as HTMLElement)));
}
// Cada barra é um byte real. A altura é o valor, de 0 a 255.
export function wave(data: Uint8Array, kind: string, label: string) {
  const shown = data.slice(0, 56);
  const svg = shape("svg", {
    viewBox: `0 0 ${shown.length * 6} 64`,
    class: `wave ${kind}`,
    role: "img",
    "aria-label": label,
  });
  for (const [i, value] of shown.entries()) {
    const height = 3 + (value / 255) * 57;
    svg.append(shape("rect", { x: i * 6 + 1, y: 32 - height / 2, width: 3.4, height, rx: 1.7 }));
  }
  return svg;
}
