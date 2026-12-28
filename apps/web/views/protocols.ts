// Percursos dos protocolos. A biblioteca do mensageiro executa a operação com chaves descartáveis
// e estas funções só apresentam o que ela devolveu.
import type { demonstration } from "../../lab/synthetic.ts";
import type { Exercise } from "../../lab/mls/conversation.ts";
import type { recordTrial } from "../../lab/records.ts";
import { bytes, composition, decode, evidence } from "../../../packages/crypto.ts";
import { generateParty, inbox, openFrom, pinOf, sealTo } from "../../../packages/relay.ts";
import { calm, action, el, find, number } from "../ui/dom.ts";
import { anatomy, type Segment } from "./anatomy.ts";
import { hpke, mls, registry, relation, type Diagram } from "./diagrams.ts";
type Demo = Awaited<ReturnType<typeof demonstration>>;
type Trial = Awaited<ReturnType<typeof recordTrial>>;
type Step = readonly [title: string, text: string, mark?: string];
function walk(source: string, title: string, diagram: Diagram, steps: Step[], extra?: Node) {
  const list = find("#steps");
  const detail = find("#detail");
  find("#route").hidden = false;
  find("#journey").textContent = title;
  find("#routeArt").replaceChildren(diagram.svg);
  find("#anatomy").replaceChildren(...(extra ? [extra] : []));
  for (const card of document.querySelectorAll("#paths button"))
    card.setAttribute("aria-pressed", String(card.id === source));
  function select(index: number, focus = false) {
    diagram.stage(index);
    follow();
    for (const [i, node] of [...list.children].entries()) {
      if (i === index) node.setAttribute("aria-current", "step");
      else node.removeAttribute("aria-current");
    }
    const last = index === steps.length - 1;
    const next = action(last ? "Reiniciar percurso" : "Próxima etapa", () =>
      select((index + 1) % steps.length, true),
    );
    next.className = "outline";
    detail.replaceChildren(el("h4", steps[index][0]), el("p", steps[index][1]), next);
    if (focus) next.focus();
  }
  list.replaceChildren(
    ...steps.map(([label], i) => action(`${i + 1} · ${label}`, () => select(i))),
  );
  select(0);
}
// Em telas estreitas o desenho rola. A etapa ativa fica sempre à vista.
function follow() {
  const frame = find("#routeArt");
  if (frame.scrollWidth <= frame.clientWidth) return;
  const lit = [...frame.querySelectorAll(".on")].map((x) => x.getBoundingClientRect());
  const box = frame.getBoundingClientRect();
  const middle = lit.length
    ? (Math.min(...lit.map((x) => x.left)) + Math.max(...lit.map((x) => x.right))) / 2
    : box.left - frame.scrollLeft + frame.scrollWidth / 2;
  const wide = lit.length
    ? Math.max(...lit.map((x) => x.right)) - Math.min(...lit.map((x) => x.left))
    : 0;
  frame.scrollBy({
    left:
      wide > box.width - 24
        ? Math.min(...lit.map((x) => x.left)) - box.left - 12
        : middle - box.left - box.width / 2,
    behavior: calm() ? "auto" : "smooth",
  });
}
export function showEnvelope(d: Demo) {
  const e = d.envelope;
  const size = composition(evidence(e, "sent"));
  const body = decode(e.body);
  const segments: Segment[] = [
    {
      name: "X-Wing",
      bytes: decode(e.enc).length,
      kind: "violet",
      data: decode(e.enc),
      text: "Encapsulamento. Só a chave privada de Bia transforma estes bytes no segredo.",
    },
    {
      name: "Texto cifrado",
      bytes: size?.cipher ?? body.length - 16,
      kind: "teal",
      data: body.slice(0, -16),
      text: "Tem o mesmo tamanho do texto. Neste perfil o servidor vê o tamanho exato.",
    },
    {
      name: "Tag",
      bytes: 16,
      kind: "tint",
      data: body.slice(-16),
      text: "Autenticação do AES-256-GCM. Um byte alterado impede a abertura.",
    },
    {
      name: "Assinatura",
      bytes: decode(e.sig).length,
      kind: "violet",
      data: decode(e.sig),
      text: "Ed25519 sobre o cabeçalho, o encapsulamento e o corpo. É clássica.",
    },
    {
      name: "Cabeçalho",
      kind: "plain",
      text: "Segue legível para o servidor. A assinatura impede alterar, mas não esconde.",
      fields: [
        ["Versão", String(e.v)],
        ["Identificador", e.id],
        ["Remetente", e.from],
        ["Destino", e.to],
        ["Impressão do remetente", e.sender],
        ["Impressão do destino", e.recipient],
      ],
    },
  ];
  walk(
    "trace",
    "HPKE v1, um envelope por mensagem",
    hpke(),
    [
      [
        "Identidades",
        `Duas identidades descartáveis com chaves públicas X-Wing e Ed25519. Identificador da mensagem: ${d.id}`,
      ],
      [
        "Encapsulamento",
        `O emissor criou um contexto HPKE para a chave pública de destino. X-Wing produziu ${d.encBytes} bytes de encapsulamento.`,
      ],
      [
        "Derivação",
        "HKDF-SHA-256 no HPKE deriva a chave e o nonce base com o contexto do protocolo. Etapa interna sem medição isolada.",
      ],
      [
        "Cifra e assinatura",
        `AES-256-GCM gerou ${d.bodyBytes} bytes com a tag. Ed25519 assinou o envelope.`,
      ],
      ["Canal", `Transmissão simulada em memória. Envelope JSON de ${number(d.bytes)} bytes.`],
      [
        "Recepção",
        `Assinatura verificada. O receptor desencapsulou, derivou o contexto e validou a tag. Texto recuperado: ${d.opened}`,
      ],
      [
        "Novo envio",
        d.independent && d.staticRecipient
          ? "O segundo encapsulamento diferiu do primeiro. A identidade receptora permaneceu igual. Não há ratchet."
          : "Resultado inesperado na comparação dos dois envios.",
      ],
    ],
    anatomy(
      "Anatomia do envelope que acabou de ser criado",
      segments,
      size
        ? `Material binário de ${number(size.binary)} B. No transporte, Base64 e campos JSON levam o total a ${number(d.bytes)} B.`
        : "",
    ),
  );
}
export function showSession(d: Exercise) {
  walk(
    "sessionTrace",
    "MLS 0xf00d, uma sessão com épocas",
    mls(),
    [
      [
        "Sessão",
        `Identidades sintéticas fixadas. Sessão ${d.sessionId} · MLS 1.0 · suíte 0x${d.suite.toString(16)}`,
      ],
      [
        "Welcome",
        `Bia ingressou na época ${d.original} com a árvore incluída no Welcome. Os dois estados concordaram sobre a transcrição.`,
      ],
      [
        "Gerações",
        "Ana enviou duas mensagens e Bia enviou uma antes das entregas. A árvore de segredos MLS avança por emissor.",
      ],
      [
        "Fora de ordem",
        `Aberturas confirmadas na ordem ${d.order.join(" → ")}. A janela configurada retém até quatro gerações.`,
      ],
      [
        "Repetição",
        d.replayRejected
          ? "A biblioteca rejeitou a geração já processada."
          : "A repetição foi aceita.",
      ],
      [
        "Commit",
        `Bia enviou um Commit de ${number(d.renewal)} B. A época avançou para ${d.epoch} e Ana abriu a mensagem ${d.post}.`,
      ],
      [
        "Persistência",
        `Ensaio real em memória · dois estados codificados e restaurados, ${number(d.codec.stateBytes)} B. No mensageiro, a reserva precede a cifra e o cofre guarda o quadro antes da transmissão. Esta etapa do mensageiro é ilustrativa aqui.`,
      ],
      [
        "Encerramento",
        "A execução terminou. Os buffers sinalizados pela biblioteca foram sobrescritos e o worker foi encerrado. Não há garantia de apagamento físico.",
      ],
    ],
    anatomy(
      "Partes de uma mensagem privada MLS",
      [
        {
          name: "Grupo e época",
          kind: "plain",
          text: "Seguem legíveis. Dizem qual sessão e qual época usar para abrir.",
        },
        {
          name: "Tipo de conteúdo",
          kind: "plain",
          text: "Segue legível. Distingue mensagem, proposta e Commit.",
        },
        {
          name: "Dados autenticados",
          kind: "tint",
          text: "Campo opcional da aplicação, legível e protegido contra alteração.",
        },
        {
          name: "Remetente cifrado",
          kind: "violet",
          text: "Leva a posição na árvore e a geração, cifradas com uma chave própria da época.",
        },
        {
          name: "Conteúdo cifrado",
          kind: "teal",
          text: "Contém a mensagem, a assinatura e o preenchimento, com a tag de autenticação.",
        },
      ],
      "Estrutura da RFC 9420, sem tamanhos: a biblioteca devolve o quadro pronto e esta página não o desmonta. A suíte 0xf00d é privada, não padronizada, e não foi testada com outro cliente.",
    ),
  );
}
export async function showRelation() {
  const [ana, bia] = await Promise.all([generateParty(), generateParty()]);
  const target = inbox();
  const text = "Encontro às 15h.";
  const content = { id: crypto.randomUUID(), type: "text" as const, text, n: 1 };
  const e = await sealTo(ana, bia.party, target.box, content);
  const opened = await openFrom(bia, target.box, e, ana.party);
  if (opened.type !== "text" || opened.text !== text) throw Error("Controle positivo inválido.");
  // Controles negativos: outra caixa e outra pessoa como remetente.
  const refused = async (box: string, from: typeof ana) => {
    try {
      await openFrom(bia, box, e, from.party);
      return false;
    } catch {
      return true;
    }
  };
  const [moved, forged] = [await refused(inbox().box, ana), await refused(target.box, bia)];
  const json = bytes(JSON.stringify(content)).length;
  const [enc, body] = [decode(e.enc), decode(e.body)];
  const total = bytes(JSON.stringify(e)).length;
  walk(
    "relationTrace",
    "Relação v3, sem conta no servidor",
    relation(),
    [
      ["Conteúdo", `Um JSON de ${json} bytes com identificador, tipo, posição e texto.`],
      [
        "Assinaturas",
        "Ed25519 com 64 bytes e ML-DSA-65 com 3.309, sobre os mesmos dados. As duas são obrigatórias, sem aceitação parcial.",
      ],
      [
        "Preenchimento",
        `Zeros completam ${number(body.length - 16)} bytes. Textos de tamanhos diferentes ficam com o mesmo tamanho dentro da classe.`,
      ],
      [
        "Selagem",
        `X-Wing gerou ${number(enc.length)} bytes e AES-256-GCM cifrou tudo, inclusive as assinaturas e o remetente.`,
      ],
      [
        "Caixa",
        `O servidor receberia ${number(total)} bytes para um endereço aleatório, sem conta nem remetente. Aqui nada foi enviado.`,
      ],
      [
        "Abertura",
        `Bia abriu e conferiu as duas assinaturas. Texto recuperado: ${opened.text} ${moved && forged ? "O mesmo envelope foi recusado em outra caixa e com outro remetente." : "Um dos controles negativos falhou. Não confie neste resultado."}`,
      ],
      [
        "Limite",
        `A impressão de Bia é ${(await pinOf(bia.party)).slice(0, 12)}… e a chave dela continua a mesma até renovar. Quem a copiar abre o que foi selado para ela.`,
      ],
    ],
    anatomy(
      "Anatomia do envelope que acabou de ser criado",
      [
        {
          name: "X-Wing",
          bytes: enc.length,
          kind: "violet",
          data: enc,
          text: "Encapsulamento para a chave de Bia nesta relação.",
        },
        {
          name: "Corpo cifrado",
          bytes: body.length - 16,
          kind: "teal",
          data: body.slice(0, -16),
          text: "Comprimento, duas assinaturas, conteúdo e preenchimento. De fora, só se vê a classe de tamanho.",
        },
        {
          name: "Tag",
          bytes: 16,
          kind: "tint",
          data: body.slice(-16),
          text: "Autenticação do AES-256-GCM, que também vincula a versão e a caixa.",
        },
      ],
      `Só versão, encapsulamento e corpo são públicos. Em JSON com Base64, o total é ${number(total)} B.`,
    ),
  );
}
export function showRegistry(r: Trial) {
  walk("recordTrace", "Registro de identidades", registry(), [
    ["Três versões", `Raiz anterior · ${r.roots[0]}`],
    ["Inclusão", `A folha mais recente reconstruiu a raiz A · ${r.roots[1]}`],
    ["Consistência", "A prova ligou as três primeiras versões à quarta."],
    ["Outra visão", `Uma segunda quarta versão também preservou o prefixo. Raiz B · ${r.roots[2]}`],
    [
      "Comparação",
      r.controls.fork
        ? "Raízes diferentes na mesma versão. Interrompa a comunicação até conferir a origem."
        : "Divergência não identificada.",
    ],
  ]);
}
