// Moldura do inspetor: três abas e a posição da mensagem. Recebe só valores já apurados.
import { transit } from "../drawing/transit.ts";
import { tabs } from "../ui/choices.ts";
import { el, group } from "../ui/dom.ts";
export type Status = "Pendente" | "Enviada" | "Entregue" | "Recebida";
const names = ["Resumo", "Estrutura", "Evidências"] as const;
export function inspection(root: HTMLElement, status: Status, receipts: boolean) {
  const panels = names.map((name) => {
    const panel = group("div", "panel");
    panel.id = `proof-${name === "Evidências" ? "evidencias" : name.toLowerCase()}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-label", name);
    return panel;
  });
  const list = group("div", "proofTabs");
  list.setAttribute("aria-label", "Partes da proteção");
  list.append(...names.map((name) => el("button", name)));
  root.replaceChildren(list, ...panels);
  const select = tabs(list, (tab) => {
    for (const [i, panel] of panels.entries()) panel.hidden = list.children[i] !== tab;
  });
  select(list.children[0] as HTMLElement);
  const scene = transit();
  const came = status === "Recebida";
  const at = { Pendente: "ana", Enviada: "server", Entregue: "bia", Recebida: "ana" } as const;
  scene.load.classList.toggle("closed", status !== "Recebida");
  if (came) scene.send("bia").then(() => scene.send("ana"));
  else scene.send(at[status]);
  scene.light([at[status]], status === "Pendente" ? [] : status === "Enviada" ? [0] : [0, 1]);
  panels[0].append(
    group(
      "figure",
      "whereabouts",
      scene.svg,
      group(
        "figcaption",
        "",
        el("span", "Este navegador"),
        el("span", "Servidor"),
        el("span", came || receipts ? "Contato" : "Contato, sem recibo"),
      ),
    ),
  );
  let current = panels[0];
  return {
    // As próximas linhas entram na aba indicada.
    in(index: 0 | 1 | 2) {
      current = panels[index];
    },
    add: (node: Node) => current.append(node),
    title: (text: string) => current.append(el("h3", text)),
    row: (name: string, value: string) => current.append(el("strong", name), el("div", value)),
  };
}
