// Explorador das propriedades. Resume docs/evidencias.md, que é a fonte.
import { choices } from "../ui/choices.ts";
import { el, find, group } from "../ui/dom.ts";
const levels = ["Implementado", "Testado", "Interoperável", "Modelo formal", "Auditado"] as const;
type Mark = "yes" | "part" | "no";
type Cell = { marks: [Mark, Mark, Mark, Mark, Mark]; text: string };
const cell = (code: string, text: string): Cell => ({
  marks: [...code].map((x) => ({ x: "yes", p: "part", "-": "no" })[x]) as Cell["marks"],
  text,
});
type Property = {
  name: string;
  cells: [Cell, Cell, Cell];
  supposes: string;
  procedure: string;
  control: string;
  limit: string;
  source: string;
};
const properties: Property[] = [
  {
    name: "Só o destinatário abre",
    cells: [
      cell("xxp--", "Testado"),
      cell("xx---", "Testado"),
      cell("xxxx-", "Testado e modelo formal"),
    ],
    supposes: "Impressões comparadas e aparelho íntegro.",
    procedure:
      "Selar, entregar fora de ordem e abrir. No v3, também abrir em Java o que o TypeScript selou e o contrário.",
    control:
      "Contexto e signatário trocados são recusados. No modelo, expor a chave de abertura derruba o sigilo.",
    limit:
      "O modelo usa primitivas ideais e não verifica o código. No HPKE v1, a segunda implementação cobriu o KEM, não o perfil inteiro.",
    source: "tests/crypto.test.ts, tests/relay.test.ts, research/evidencias/proverif-v3.txt",
  },
  {
    name: "Origem autenticada",
    cells: [
      cell("xx-x-", "Testado e modelo formal"),
      cell("xx---", "Testado"),
      cell("xxxx-", "Testado e modelo formal"),
    ],
    supposes: "A chave do contato foi conferida por outro canal.",
    procedure: "Conferir a assinatura antes de abrir e recusar identidade diferente da fixada.",
    control: "Identidade ou conteúdo trocado é recusado.",
    limit:
      "Quem aceita um convite não está autenticado até a comparação. Nesse cenário, o modelo falha.",
    source: "research/formal/envelope.pv, research/formal/relation.pv, tests/crypto.test.ts",
  },
  {
    name: "Origem resiste à exposição de um dos esquemas de assinatura",
    cells: [cell("-----", "Não"), cell("-----", "Não"), cell("x--x-", "Modelo formal")],
    supposes: "Só um dos dois esquemas falha.",
    procedure:
      "Cenários com as chaves Ed25519 expostas e, em separado, com as chaves ML-DSA-65 expostas.",
    control: "Com as duas expostas, a prova falha, como deveria.",
    limit:
      "Vale para as relações independentes. Contas, consentimento e registro seguem só em Ed25519.",
    source: "research/formal/relation.pv, cenários ed25519-exposta e mldsa-exposta",
  },
  {
    name: "Mensagem lida não reabre com o estado posterior",
    cells: [cell("-----", "Não"), cell("xx---", "Testado"), cell("-----", "Não, até renovar")],
    supposes: "O histórico aberto do cofre não foi copiado.",
    procedure: "Copiar o estado sintético depois da leitura e tentar abrir com o próprio cliente.",
    control: "A cópia feita antes da leitura abre.",
    limit:
      "Compara o estado serializado, não a memória do processo. Mensagens fora de ordem retêm até quatro gerações.",
    source: "tests/exposure.test.ts",
  },
  {
    name: "Cópia roubada perde acesso quando a parte exposta renova",
    cells: [
      cell("-----", "Não"),
      cell("xx---", "Testado, atacante passivo"),
      cell("xx-x-", "Testado e modelo formal, atacante passivo"),
    ],
    supposes: "Quem copiou só escuta.",
    procedure: "Copiar o estado, renovar no aparelho copiado e tentar abrir com a cópia.",
    control: "Quando só o outro lado renova, a cópia continua lendo.",
    limit: "Um atacante ativo com a chave de assinatura não foi ensaiado.",
    source: "tests/exposure.test.ts, cenário kem-exposto-depois",
  },
  {
    name: "Segunda implementação",
    cells: [
      cell("xxp--", "Vetor X-Wing e abertura entre bibliotecas"),
      cell("xxp--", "Só no controle 0x0001"),
      cell("xxx--", "Java, nos dois sentidos"),
    ],
    supposes: "Bouncy Castle 1.87 como segunda biblioteca.",
    procedure: "Trocar mensagens entre TypeScript e Java e comparar os resultados.",
    control: "O Java recusou os códigos 0xf00d e 0xf017, que são privados.",
    limit: "Não há segundo cliente para o MLS híbrido usado no mensageiro.",
    source: "research/evidencias/interop-java-v3.jsonl, interop-java-mls.jsonl",
  },
  {
    name: "Repetição recusada",
    cells: [cell("xx---", "Testado"), cell("xx---", "Testado"), cell("xx---", "Testado")],
    supposes: "O estado local não voltou no tempo.",
    procedure: "Entregar duas vezes o mesmo envelope.",
    control: "A primeira entrega é aceita.",
    limit:
      "Restaurar um cofre antigo pode reapresentar mensagens em v1 e v3. No MLS, a sequência do servidor bloqueia.",
    source: "tests/sessions.test.ts, relations.test.ts, server.test.ts",
  },
];
const names = ["HPKE v1", "MLS 0xf00d", "Relação v3"];
const said = { yes: "sim", part: "em parte", no: "não" };
function ladder({ marks, text }: Cell) {
  const row = group(
    "span",
    "ladder",
    ...marks.map((mark, i) => {
      const step = el("i", "", mark);
      step.title = `${levels[i]}: ${said[mark]}`;
      return step;
    }),
  );
  row.setAttribute("aria-hidden", "true");
  return group("span", "level", row, el("span", text));
}
type Result = "yes" | "no" | "open";
const model: [string, [Result, string][]][] = [
  [
    "Base",
    [
      ["yes", "Provado"],
      ["yes", "Provado"],
      ["yes", "Provada"],
    ],
  ],
  [
    "Chaves Ed25519 expostas",
    [
      ["yes", "Provado"],
      ["yes", "Provado"],
      ["yes", "Provada"],
    ],
  ],
  [
    "Chaves ML-DSA-65 expostas",
    [
      ["yes", "Provado"],
      ["yes", "Provado"],
      ["yes", "Provada"],
    ],
  ],
  [
    "As duas expostas, controle",
    [
      ["yes", "Provado"],
      ["open", "Sem prova"],
      ["no", "Falha em um sentido, sem prova no outro"],
    ],
  ],
  [
    "Chaves de abertura expostas depois, controle",
    [
      ["no", "Falha em um sentido, sem prova no outro"],
      ["yes", "Provado"],
      ["yes", "Provada"],
    ],
  ],
  [
    "Quem convida não compara impressões",
    [
      ["no", "Falha em um sentido"],
      ["yes", "Provado"],
      ["no", "Falha em um sentido"],
    ],
  ],
];
export function evidence() {
  const list = group("div", "properties");
  const filter = choices(
    "Perfil",
    [{ value: "all", label: "Todos" }, ...names.map((label, i) => ({ value: String(i), label }))],
    show,
  );
  filter.root.id = "evidenceProfile";
  const key = group("ol", "ladderKey", ...levels.map((x) => el("li", x)));
  key.setAttribute("aria-label", "Degraus de evidência, da esquerda para a direita");
  find("#propertyList").append(
    group("div", "row viewControls", filter.root),
    group("div", "keyLine", key, el("small", "Cheio: sim. Meio: em parte. Vazio: não.")),
    list,
  );
  const items = properties.map((p) => {
    const cells = p.cells.map((c, i) => group("div", "", el("small", names[i]), ladder(c)));
    const node = group(
      "details",
      "",
      group("summary", "", el("b", p.name), group("span", "cells", ...cells)),
      group(
        "dl",
        "facts",
        ...(
          [
            ["Hipótese", p.supposes],
            ["Procedimento", p.procedure],
            ["Controle", p.control],
            ["Limite", p.limit],
          ] as const
        ).flatMap(([k, v]) => [el("dt", k), el("dd", v)]),
        el("dt", "Fonte"),
        el("dd", p.source, "mono"),
      ),
    );
    return { node, cells };
  });
  list.append(...items.map((x) => x.node));
  function show(value: string) {
    list.dataset.only = value;
    for (const { cells } of items)
      for (const [i, c] of cells.entries()) c.hidden = value !== "all" && value !== String(i);
  }
  filter.value = "all";
  show("all");
  const body = find("#formal tbody");
  body.append(
    ...model.map(([name, results]) => {
      const head = el("th", name);
      head.scope = "row";
      return group(
        "tr",
        "",
        head,
        ...results.map(([kind, text]) => el("td", text, `mark ${kind}`)),
      );
    }),
  );
}
