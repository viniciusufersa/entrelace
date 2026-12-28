import { decode, generate, open, seal, type Keys } from "../../../packages/crypto.ts";
import type { Envelope } from "../../../packages/schema.ts";
import { wave } from "../drawing/parts.ts";
import { transit } from "../drawing/transit.ts";
import { sequence } from "../ui/choices.ts";
import { action, el, find, group, number, press } from "../ui/dom.ts";
const samples = ["Encontro às 15h", "Levo o livro amanhã", "Combinado, até já"];
const stages = ["Escrever", "Cifrar", "Transmitir", "Abrir"];
type Run = { envelope: Envelope; opened: string };
export function journey() {
  const root = find("#journeyDemo");
  const ends = group("div", "ends");
  const caption = group("div", "caption");
  caption.setAttribute("aria-live", "polite");
  const scene = transit();
  scene.svg.classList.add("transit");
  let keys: Promise<[Keys, Keys]> | undefined;
  let text = samples[0];
  let result: Run | undefined;
  const { steps, controls, go } = sequence(stages, move, { first: "Cifrar" });
  find(".demo", root).append(
    steps,
    group("div", "stage", group("div", "plate", scene.svg), ends),
    group("div", "under", caption, controls),
  );
  async function run(): Promise<Run> {
    keys ??= Promise.all([generate("ana"), generate("bia")]);
    const [ana, bia] = await keys;
    const envelope = await seal(ana, bia.device, text);
    return { envelope, opened: await open(bia, ana.device, envelope) };
  }
  async function move(to: number) {
    if (to && !result)
      try {
        result = await run();
      } catch {
        caption.replaceChildren(el("p", "Este navegador não executou a cifra. Nada foi simulado."));
        throw Error("Cifra indisponível.");
      }
    if (!to) result = undefined;
    root.dataset.stage = String(to);
    scene.load.classList.toggle("closed", to === 1 || to === 2);
    scene.light(to < 2 ? ["ana"] : to === 2 ? ["server"] : ["bia"], to < 2 ? [] : [to - 2]);
    const size = result ? new TextEncoder().encode(JSON.stringify(result.envelope)).length : 0;
    scene.say(
      to === 2
        ? [
            "Vê remetente e destino",
            `Vê ${number(size)} bytes`,
            "Vê horário e endereço",
            "Não lê o texto",
          ]
        : [],
    );
    scene.send(to < 2 ? "ana" : to === 2 ? "server" : "bia");
    show(to, size);
  }
  function box(title: string, now: boolean, ...content: Node[]) {
    return group("div", now ? "now" : "", el("h3", title), ...content);
  }
  function show(current: number, total: number) {
    const e = result?.envelope;
    const body = e ? decode(e.body) : new Uint8Array();
    const plain = new TextEncoder().encode(text);
    const cipher = () =>
      wave(body, "sealed", `Primeiros bytes do conteúdo cifrado, ${body.length} no total`);
    const own: Node[] = [];
    if (!current) {
      const choice = el("fieldset", "", "samples");
      choice.setAttribute("aria-label", "Texto fictício");
      choice.append(
        ...samples.map((sample) => {
          const b = action(sample, () => {
            text = sample;
            press(choice.children, (x) => x === b);
          });
          b.setAttribute("aria-pressed", String(sample === text));
          return b;
        }),
      );
      own.push(choice);
    } else {
      own.push(el("p", text, "words"));
      own.push(wave(plain, "plain", `Bytes do texto, ${plain.length} no total`));
      if (current === 1) own.push(cipher());
    }
    const waiting = () => el("p", "Ainda não recebeu nada", "idle");
    const transfer: Node[] =
      current < 2 || !e
        ? [waiting()]
        : [
            cipher(),
            el(
              "p",
              `Lê: remetente ${e.from}, destino ${e.to}, tamanho exato, horário e endereço de rede.`,
            ),
          ];
    const arrival: Node[] =
      current < 2 || !result
        ? [waiting()]
        : current === 2
          ? [cipher()]
          : [cipher(), el("p", result.opened, "words")];
    ends.replaceChildren(
      box("Aparelho de Ana", current < 2, ...own),
      box("Servidor", current === 2, ...transfer),
      box("Aparelho de Bia", current === 3, ...arrival),
    );
    const words = [
      "O texto existe só no aparelho de Ana. Nada é enviado enquanto ela escreve.",
      `Os ${plain.length} bytes do texto viraram ${body.length}, já com 16 de autenticação. Junto vão ${e ? number(decode(e.enc).length) : 0} bytes do X-Wing, que só a chave de Bia usa, e a assinatura de Ana.`,
      `O envelope completo tem ${number(total)} bytes. O servidor guarda e entrega sem conseguir ler o texto, mas vê os dados em volta dele.`,
      "O aparelho de Bia confere a assinatura e a autenticação antes de mostrar o texto. Se um byte mudar no caminho, nada é aberto.",
    ];
    caption.replaceChildren(
      el("p", words[current]),
      el(
        "small",
        current
          ? "Cifra real, executada agora com o envelope HPKE v1. O transporte é ilustrado. Cada barra é um byte. No MLS as chaves avançam a cada mensagem, e na relação independente o remetente também vai cifrado."
          : "Escolha um dos textos fictícios e continue.",
      ),
    );
  }
  go(0);
}
