// Troca de chave no caminho e comparação das impressões. As chaves são reais e descartadas.
import { decode, fingerprint, generate } from "../../../packages/crypto.ts";
import { transit } from "../drawing/transit.ts";
import { choices } from "../ui/choices.ts";
import { copier, el, find, group } from "../ui/dom.ts";
const hex = (pin: string) =>
  Array.from(decode(pin), (x) => x.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .match(/.{4}/g) ?? [];
export function comparison() {
  const body = find("#compare .body");
  const scene = transit();
  scene.svg.classList.add("transit", "keys");
  const result = group("div", "prints");
  result.setAttribute("aria-live", "polite");
  let latest = 0;
  const control = choices(
    "O que o servidor entrega a Ana",
    [
      { value: "honest", label: "A chave de Bia" },
      { value: "swap", label: "Outra chave" },
    ],
    (value) => show(value === "swap"),
  );
  control.root.id = "swap";
  body.append(
    group("div", "row viewControls", control.root),
    group("div", "stage", group("div", "plate", scene.svg)),
    result,
  );
  async function show(swap: boolean) {
    const id = ++latest;
    const bia = await generate("bia");
    // A chave trocada mantém o nome. Só a impressão denuncia a diferença.
    const delivered = swap ? await generate("bia") : bia;
    const [own, seen] = await Promise.all([bia, delivered].map((k) => fingerprint(k.device)));
    if (id !== latest) return;
    const [a, b] = [hex(own), hex(seen)];
    const different = a.filter((x, i) => x !== b[i]).length;
    const card = (title: string, groups: string[], other: string[]) => {
      const code = el("code", "", "print");
      for (const [i, part] of groups.entries())
        code.append(i ? " " : "", part === other[i] ? part : el("mark", part));
      return group(
        "div",
        "",
        el("h4", title),
        code,
        copier(() => groups.join(" "), "Copiar código"),
      );
    };
    result.replaceChildren(
      card("O que Ana recebeu", b, a),
      card("No aparelho de Bia", a, b),
      el(
        "p",
        swap
          ? `Os códigos não batem em ${different} de ${a.length} grupos. Ana deve parar e não enviar nada. Sem essa comparação, ela conversaria com quem fez a troca.`
          : `Os códigos batem nos ${a.length} grupos. Ana está usando a chave que Bia mostra.`,
        swap ? "verdict failed" : "verdict",
      ),
      el(
        "small",
        "Chaves e impressões reais, criadas agora e descartadas. A troca é simulada. A comparação precisa acontecer por voz ou pessoalmente, porque o servidor também controla o que passa por aqui.",
      ),
    );
    scene.svg.classList.remove("swapped");
    scene.light(["bia"], [1]);
    await scene.send("bia");
    await scene.send("server");
    if (id !== latest) return;
    scene.svg.classList.toggle("swapped", swap);
    scene.light(["server"], [0]);
    scene.say(swap ? ["O nome continua Bia", "A chave é outra"] : ["Repassa a chave"]);
    await scene.send("ana");
    if (id === latest) scene.light(["ana", "bia"]);
  }
  control.value = "honest";
  // As chaves só são criadas quando a seção aparece.
  new IntersectionObserver((entries, observer) => {
    if (!entries.some((x) => x.isIntersecting)) return;
    observer.disconnect();
    if (!latest) show(false);
  }).observe(body);
}
