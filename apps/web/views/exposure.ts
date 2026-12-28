// Cópia do estado de um aparelho: o que ela abre antes e depois de uma renovação.
import { area, box, canvas, label, line, move } from "../drawing/iso.ts";
import { choices } from "../ui/choices.ts";
import { el, find, group } from "../ui/dom.ts";
type Fate = "open" | "shut" | "unknown";
// Regras tiradas de tests/exposure.test.ts. O caso ativo não foi ensaiado e fica sem resposta.
export function reach(profile: string, renew: string, attacker: string, message: number): Fate {
  const past = message <= 4;
  if (past) return profile === "mls" ? "shut" : "open";
  if (message > 6 && profile !== "v1" && renew === "exposed")
    return attacker === "active" ? "unknown" : "shut";
  return "open";
}
const words = { open: "abre", shut: "não abre", unknown: "sem ensaio" };
// Caixa aberta com o texto à vista, caixa fechada ou contorno sem resposta.
function cube(fate: Fate) {
  const parts =
    fate === "open"
      ? [
          box([0, 0], [40, 40, 16], "warn"),
          area(
            [
              [0, 0, 16],
              [40, 0, 16],
              [40, 0, 40],
              [0, 0, 40],
            ],
            "lid",
          ),
          line([
            [8, 14, 16],
            [32, 14, 16],
          ]),
          line([
            [8, 24, 16],
            [26, 24, 16],
          ]),
        ]
      : [
          box([0, 0], [40, 40, 22], fate === "unknown" ? "ghost" : ""),
          ...(fate === "unknown"
            ? [label(0, 24, "?", "ask")]
            : [
                area(
                  [
                    [0, 0, 22],
                    [40, 0, 22],
                    [40, 40, 22],
                    [0, 40, 22],
                  ],
                  "hatched",
                ),
              ]),
        ];
  return canvas(84, 88, "", move(42, 43, ...parts));
}
export function exposure() {
  const root = find("#evolution");
  const profile = choices(
    "Perfil",
    [
      { value: "mls", label: "MLS 0xf00d" },
      { value: "v3", label: "Relação v3" },
      { value: "v1", label: "HPKE v1" },
    ],
    show,
  );
  const renew = choices(
    "Quem renova",
    [
      { value: "exposed", label: "Bia, a copiada" },
      { value: "other", label: "Ana" },
      { value: "none", label: "Ninguém" },
    ],
    show,
  );
  const attacker = choices(
    "Quem copiou",
    [
      { value: "passive", label: "Só escuta" },
      { value: "active", label: "Também interfere" },
    ],
    show,
  );
  profile.root.id = "evoProfile";
  renew.root.id = "evoRenew";
  attacker.root.id = "evoAttacker";
  const timeline = el("ol", "", "timeline");
  const text = group("div", "evoText");
  text.setAttribute("aria-live", "polite");
  const legend = el("p", "", "legend");
  legend.append(
    group("span", "", el("i", "", "mark reach"), "ao alcance da cópia"),
    group("span", "", el("i", "", "mark doubt"), "sem resposta"),
    group("span", "", el("i", "", "mark epoch"), "segredos iniciais"),
    group("span", "", el("i", "", "mark epoch next"), "segredos após renovar"),
  );
  find(".body", root).append(
    group("div", "row viewControls", profile.root, renew.root, attacker.root),
    group("div", "plate frame", timeline, legend),
    text,
  );
  function show() {
    const p = profile.value;
    const fixed = p === "v1";
    renew.disabled = fixed;
    attacker.disabled = fixed || renew.value !== "exposed";
    const renewed = !fixed && renew.value !== "none";
    const items: HTMLElement[] = [];
    for (let i = 1; i <= 8; i++) {
      const fate = reach(p, renew.value, attacker.value, i);
      const item = group("li", fate, cube(fate), el("strong", `M${i}`), el("span", words[fate]));
      if (renewed && i > 6) item.classList.add("next");
      items.push(item);
      if (i === 4) items.push(group("li", "event copy", el("b", "Cópia do estado")));
      if (i === 6)
        items.push(
          group(
            "li",
            renewed ? "event renewal" : "event none",
            el(
              "b",
              renewed ? (renew.value === "exposed" ? "Bia renova" : "Ana renova") : "Sem renovação",
            ),
          ),
        );
    }
    timeline.replaceChildren(...items);
    const lines: string[] = [];
    if (p === "mls")
      lines.push(
        "As mensagens lidas antes da cópia não abrem, porque o estado já tinha avançado.",
        renew.value === "exposed"
          ? attacker.value === "active"
            ? "Com quem também interfere não há resposta. Uma cópia com a chave de assinatura pode agir como Bia e atrapalhar a renovação. Esse caso não foi ensaiado."
            : "A renovação feita por Bia deixou a cópia para trás."
          : renew.value === "other"
            ? "Ana renovou, mas a cópia acompanha. Renovar no aparelho errado não recupera nada."
            : "Sem renovação, a cópia acompanha a conversa.",
      );
    else if (p === "v3")
      lines.push(
        "A chave da relação abre tudo o que foi selado para ela, inclusive antes da cópia.",
        renew.value === "exposed"
          ? attacker.value === "active"
            ? "Com quem também interfere não há resposta. As chaves antigas podem anunciar outra renovação."
            : "Depois que Bia renova, a chave copiada não abre o que vem a seguir. O passado continua exposto."
          : "A chave de Bia não mudou, então a cópia continua abrindo.",
      );
    else
      lines.push(
        "A chave de quem recebe é fixa e este perfil não tem renovação. A cópia abre tudo o que foi gravado.",
      );
    const tested =
      p === "v1" || (p === "v3" && renew.value !== "exposed")
        ? "Consequência do desenho do perfil, sem ensaio próprio."
        : "Regra observada em ensaio com estado sintético, em tests/exposure.test.ts.";
    text.replaceChildren(
      ...lines.map((x) => el("p", x)),
      el("small", `Simulação didática. ${tested} Nada é cifrado aqui.`),
    );
  }
  profile.value = "mls";
  renew.value = "exposed";
  attacker.value = "passive";
  show();
}
