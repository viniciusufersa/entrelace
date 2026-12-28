import { decode, fingerprint, generate } from "../../packages/crypto.ts";
import { el, find, press, shape } from "./figures.ts";

const parts = {
  classic: [
    "X25519, o método clássico",
    "Estudado há muitos anos e usado em boa parte da internet. Um computador quântico grande o bastante poderia quebrá-lo, inclusive em tráfego gravado hoje.",
  ],
  quantum: [
    "ML-KEM-768, o método pós-quântico",
    "Padronizado pelo NIST em 2024 para resistir também a computadores quânticos. É mais recente e teve menos tempo de análise.",
  ],
  both: [
    "X-Wing, os dois juntos",
    "Os dois segredos entram em uma única derivação, junto com dados do X25519 e um rótulo fixo. O objetivo é que a chave continue protegida enquanto um dos dois métodos resistir. Não é uma simples concatenação feita aqui. O projeto usa a implementação de uma biblioteca.",
  ],
} as const;
type Part = keyof typeof parts;
function hybrid() {
  const buttons = document.querySelectorAll<HTMLElement>("#hybrid [data-part]");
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
  const label = (x: number, y: number, text: string, kind: string) => {
    const node = shape("text", { x, y, class: kind });
    node.textContent = text;
    return node;
  };
  const svg = shape(
    "svg",
    { viewBox: "0 0 720 260", "aria-hidden": "true" },
    circuit(1, "violet"),
    circuit(-1, "teal"),
    shape("polygon", { points: octagon(98), class: "shell" }),
    shape("polygon", { points: octagon(82), class: "plateau" }),
    shape("circle", { cx: 360, cy: 130, r: 56, class: "seal" }),
    label(360, 128, "X-Wing", "name"),
    label(360, 148, "uma só chave", "note"),
  );
  function choose(part: Part) {
    press(buttons, (b) => b.dataset.part === part);
    svg.setAttribute("class", part);
    find("#hybrid .hybridText").replaceChildren(el("h4", parts[part][0]), el("p", parts[part][1]));
  }
  for (const b of buttons) b.onclick = () => choose(b.dataset.part as Part);
  find("#hybrid .hybridArt").append(svg);
  choose("both");
}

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
function evolution() {
  const [profile, renew, attacker] = ["evoProfile", "evoRenew", "evoAttacker"].map((id) =>
    find<HTMLSelectElement>(`#${id}`),
  );
  const show = () => {
    const p = profile.value;
    const fixed = p === "v1";
    renew.disabled = fixed;
    const items = [];
    for (let i = 1; i <= 8; i++) {
      const fate = reach(p, renew.value, attacker.value, i);
      const item = el("li", "", fate);
      item.append(el("strong", String(i)), el("span", words[fate]));
      items.push(item);
      if (i === 4) items.push(el("li", "Cópia do estado", "event"));
      if (i === 6)
        items.push(
          el(
            "li",
            fixed || renew.value === "none"
              ? "Sem renovação"
              : renew.value === "exposed"
                ? "Bia renova"
                : "Ana renova",
            "event",
          ),
        );
    }
    find("#evolution .timeline").replaceChildren(...items);
    const text: string[] = [];
    if (p === "mls")
      text.push(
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
      text.push(
        "A chave da relação abre tudo o que foi selado para ela, inclusive antes da cópia.",
        renew.value === "exposed"
          ? attacker.value === "active"
            ? "Com quem também interfere não há resposta. As chaves antigas podem anunciar outra renovação."
            : "Depois que Bia renova, a chave copiada não abre o que vem a seguir. O passado continua exposto."
          : "A chave de Bia não mudou, então a cópia continua abrindo.",
      );
    else
      text.push(
        "A chave de quem recebe é fixa e este perfil não tem renovação. A cópia abre tudo o que foi gravado.",
      );
    const tested =
      p === "v1" || (p === "v3" && renew.value !== "exposed")
        ? "Consequência do desenho do perfil, sem ensaio próprio."
        : "Regra observada em ensaio com estado sintético, em tests/exposure.test.ts.";
    find("#evolution .evoText").replaceChildren(
      ...text.map((x) => el("p", x)),
      el("small", `Ilustração. ${tested} Nada é cifrado aqui.`),
    );
  };
  for (const s of [profile, renew, attacker]) s.onchange = show;
  show();
}

const hex = (pin: string) =>
  Array.from(decode(pin), (x) => x.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .match(/.{4}/g) ?? [];
function comparison() {
  const root = find("#compare .prints");
  async function show(swap: boolean) {
    const bia = await generate("bia");
    // A chave trocada mantém o nome. Só a impressão denuncia a diferença.
    const delivered = swap ? await generate("bia") : bia;
    const [own, seen] = await Promise.all([bia, delivered].map((k) => fingerprint(k.device)));
    const [a, b] = [hex(own), hex(seen)];
    const card = (title: string, groups: string[], other: string[]) => {
      const node = el("div");
      const code = el("code", "", "print");
      for (const [i, group] of groups.entries())
        code.append(i ? " " : "", group === other[i] ? group : el("mark", group));
      node.append(el("h4", title), code);
      return node;
    };
    root.hidden = false;
    root.replaceChildren(
      card("No aparelho de Bia", a, b),
      card("O que Ana recebeu do servidor", b, a),
      el(
        "p",
        swap
          ? "Os códigos não batem. Ana deve parar e não enviar nada. Sem essa comparação, ela conversaria com quem fez a troca."
          : "Os códigos batem. Ana está usando a chave que Bia mostra.",
        swap ? "verdict failed" : "verdict",
      ),
      el("small", "Chaves e impressões reais, criadas agora e descartadas. A troca é simulada."),
    );
  }
  find("#compareHonest").onclick = () => show(false);
  find("#compareSwap").onclick = () => show(true);
}
export function setupConcepts() {
  hybrid();
  evolution();
  comparison();
}
