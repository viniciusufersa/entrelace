import { box, canvas, grid, move, slab } from "../web/drawing/iso.ts";
import { glyph } from "../web/drawing/glyphs.ts";
import { phone, server } from "../web/drawing/parts.ts";
import { transit } from "../web/drawing/transit.ts";
import { choices, tabs } from "../web/ui/choices.ts";
import { action, copier, el, find, group } from "../web/ui/dom.ts";
const root = find("#catalog");
function show(name: string, use: string, ...items: Node[]) {
  const section = group("section", "panel", el("h2", name), el("p", use), ...items);
  section.id = name.toLowerCase().replaceAll(" ", "-");
  root.append(section);
}
const row = (...items: Node[]) => group("div", "row", ...items);
const status = el("p", "Nada selecionado.", "small");
status.setAttribute("role", "status");
const say = (text: string) => () => {
  status.textContent = text;
};
root.append(
  group(
    "header",
    "bar",
    el("h1", "Catálogo"),
    action(
      "Alternar tema",
      () => {
        const page = document.documentElement;
        page.dataset.theme = page.dataset.theme === "dark" ? "light" : "dark";
      },
      "outline",
      "theme",
    ),
  ),
  status,
);
const off = action("Indisponível", () => {});
off.disabled = true;
const busy = action("Aguarde…", () => {});
busy.setAttribute("aria-busy", "true");
show(
  "Botões",
  "Uma ação dominante por contexto. As demais usam contorno ou texto.",
  row(
    action("Principal", say("Principal"), "primary"),
    action("Secundário", say("Secundário"), "outline"),
    action("Texto", say("Texto"), "quiet"),
    action("Excluir", say("Excluir"), "outline danger"),
    off,
    busy,
    copier(() => "texto de exemplo"),
  ),
);
const mode = (value: string, label: string, note?: string) => ({ value, label, note });
const inline = choices("Em linha", [mode("a", "Servidor"), mode("b", "Aparelho")], (v) => say(v)());
inline.value = "a";
show(
  "Escolhas",
  "Rádios nativos. A versão em linha compara valores, a versão em cartões explica cada um.",
  inline.root,
  choices(
    "Em cartões",
    [mode("v1", "HPKE v1", "Por conta"), mode("v3", "Relação v3", "Sem conta")],
    (v) => say(v)(),
    "cards",
  ).root,
);
const list = group(
  "div",
  "proofTabs",
  ...["Resumo", "Estrutura", "Evidências"].map((x) => {
    const tab = action(x, () => {});
    tab.setAttribute("role", "tab");
    return tab;
  }),
);
list.setAttribute("role", "tablist");
list.setAttribute("aria-label", "Exemplo de abas");
tabs(list, (tab) => say(tab.textContent ?? "")())(list.children[0] as HTMLElement);
show("Abas", "Setas, Home e End percorrem. A seleção tem forma e cor.", list);
const field = el("input");
field.id = "sample";
field.placeholder = "Opcional";
const label = el("label", "Campo com rótulo visível");
label.htmlFor = "sample";
const check = el("input");
check.type = "checkbox";
show(
  "Campos",
  "O consentimento nunca vem marcado.",
  label,
  field,
  group("label", "check", check, el("span", "Compartilhar com este contato")),
);
show(
  "Desenhos",
  "Traço único, mesma projeção e mesma luz em todas as peças.",
  canvas(
    760,
    300,
    "Peças isométricas",
    move(380, 90, grid(-240, 240, 40)),
    move(130, 150, slab([-40, -40], [80, 80, 10], 14)),
    move(270, 150, box([-22, -22], [44, 44, 44], "accent")),
    move(420, 130, phone([-36, -62])),
    move(600, 130, server([-40, -40])),
  ),
  row(...(["bench", "concepts", "explore", "simulate", "evidence", "archive"] as const).map(glyph)),
);
const scene = transit("Mensagem entre dois aparelhos");
show("Percurso", "O pacote só anda quando algo de fato aconteceu.", scene.svg);
