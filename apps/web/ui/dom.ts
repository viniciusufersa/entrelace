// Peças básicas da interface. Tudo é criado com nós, sem HTML dinâmico, e nada aqui conhece
// criptografia, cofre ou rede.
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
export function group<T extends keyof HTMLElementTagNameMap>(
  tag: T,
  kind: string,
  ...children: (Node | string)[]
) {
  const node = el(tag, "", kind);
  node.append(...children);
  return node;
}
export const find = <T extends Element = HTMLElement>(query: string, root: ParentNode = document) =>
  root.querySelector(query) as T;
export function icon(name: string) {
  return shape("svg", { "aria-hidden": "true" }, shape("use", { href: `#i-${name}` }));
}
export function action(label: string, click: () => void, kind = "", glyph = "") {
  const b = el("button", "", kind);
  b.type = "button";
  if (glyph) b.append(icon(glyph));
  b.append(label);
  b.onclick = click;
  return b;
}
export function press(buttons: Iterable<Element>, chosen: (b: HTMLElement) => boolean) {
  for (const b of buttons) b.setAttribute("aria-pressed", String(chosen(b as HTMLElement)));
}
export const number = (v: number, digits = 4) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: digits });
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Copia e confirma no próprio botão, sem depender só do aviso no topo.
export function copier(read: () => string, label = "Copiar") {
  const b = action(label, async () => {
    let result = "Copiado";
    try {
      await navigator.clipboard.writeText(read());
    } catch {
      result = "Selecione e copie";
    }
    words.textContent = result;
    b.querySelector("svg")?.replaceWith(icon(result === "Copiado" ? "sent" : "copy"));
    setTimeout(() => {
      words.textContent = label;
      b.querySelector("svg")?.replaceWith(icon("copy"));
    }, 2500);
  });
  const words = el("span", label);
  words.setAttribute("aria-live", "polite");
  b.className = "quiet";
  b.replaceChildren(icon("copy"), words);
  return b;
}
