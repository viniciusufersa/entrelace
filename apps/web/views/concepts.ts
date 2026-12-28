// Quatro tarefas que costumam ser confundidas e quatro propriedades com seus limites.
import { area, box, canvas, flow, line, move, round, slab } from "../drawing/iso.ts";
import { phone } from "../drawing/parts.ts";
import { tabs } from "../ui/choices.ts";
import { action, el, find, group } from "../ui/dom.ts";
const tasks = [
  {
    name: "KEM",
    title: "Estabelecer o segredo",
    text: "Quem envia usa a chave pública de quem recebe para criar um segredo que só as duas pontas conhecem. É a única etapa híbrida nos três perfis.",
    use: ["X-Wing", "X-Wing", "X-Wing"],
  },
  {
    name: "KDF",
    title: "Derivar as chaves",
    text: "O segredo passa por uma derivação que mistura o contexto do protocolo. Dela saem a chave da cifra e o valor inicial. Não cifra nada sozinha.",
    use: ["HKDF-SHA-256", "HKDF-SHA-512", "HKDF-SHA-256"],
  },
  {
    name: "AEAD",
    title: "Cifrar e autenticar o texto",
    text: "Esconde o texto e acrescenta 16 bytes que denunciam qualquer alteração. Prova que a chave é a mesma, não quem a usou.",
    use: ["AES-256-GCM", "AES-256-GCM", "AES-256-GCM"],
  },
  {
    name: "Assinatura",
    title: "Provar a origem",
    text: "Liga o envelope à identidade de quem enviou. Ser híbrido no KEM não torna a assinatura híbrida. Só a relação v3 usa dois esquemas.",
    use: ["Ed25519", "Ed25519", "Ed25519 e ML-DSA-65"],
  },
];
export function pipeline() {
  const root = find("#tasks .body");
  const list = group("div", "taskList");
  list.setAttribute("aria-label", "Tarefas");
  const svgs = tasks.map(({ name }, i) => {
    const height = [46, 26, 46, 26][i];
    const marks = [
      [flat(18, 18, 24), flat(38, 38, 24)],
      [0, 1, 2].map((n) =>
        line([
          [14, 20 + n * 20, height],
          [66, 20 + n * 20, height],
        ]),
      ),
      [
        area(
          [
            [0, 0, height],
            [80, 0, height],
            [80, 80, height],
            [0, 80, height],
          ],
          "hatched",
        ),
      ],
      [
        line([
          [12, 50, height],
          [26, 26, height],
          [36, 56, height],
          [48, 30, height],
          [68, 50, height],
        ]),
      ],
    ][i];
    function flat(x: number, y: number, w: number) {
      return area(round(x, y, w, w, 12, height), "line");
    }
    const svg = canvas(170, 140, "", move(85, 52, box([0, 0], [80, 80, height]), ...marks));
    const b = group("button", "", svg, el("span", name));
    return b;
  });
  list.append(...svgs);
  const text = group("div", "explain");
  text.id = "taskText";
  text.setAttribute("aria-live", "polite");
  root.append(list, text);
  const select = tabs(list, (tab) => {
    const { title, text: words, use } = tasks[svgs.indexOf(tab as HTMLButtonElement)];
    text.replaceChildren(
      el("h4", title),
      el("p", words),
      group(
        "dl",
        "figures small",
        ...["HPKE v1", "MLS 0xf00d", "Relação v3"].map((x, i) =>
          group("div", "", el("dt", x), el("dd", use[i])),
        ),
      ),
    );
  });
  select(svgs[0]);
}
type Card = { name: string; text: string; where: string; limit: string; to?: [string, string] };
const cards: Card[] = [
  {
    name: "Sigilo do passado",
    text: "Copiar o aparelho hoje não abre o que já foi lido ontem. Também chamado de forward secrecy.",
    where: "MLS, em ensaio. HPKE v1 e relação v3 não têm, porque a chave de quem recebe é fixa.",
    limit: "O histórico guardado no cofre é outra história. Quem abre o cofre lê o que está nele.",
    to: ["#evolution", "Testar a cópia"],
  },
  {
    name: "Recuperação depois da cópia",
    text: "Depois de uma renovação, a cópia antiga para de abrir o que vem a seguir. Também chamada de PCS.",
    where: "MLS e relação v3, em ensaio, quando a parte copiada é quem renova.",
    limit: "Só contra quem escuta. Com um atacante que também interfere, não foi demonstrado.",
    to: ["#evolution", "Testar a renovação"],
  },
  {
    name: "Autenticação",
    text: "A assinatura diz qual chave enviou. A comparação das impressões diz de quem é a chave.",
    where: "Assinatura nos três perfis. A comparação depende das duas pessoas.",
    limit: "Sem comparar por outro canal, uma troca feita no primeiro contato passa despercebida.",
    to: ["#compare", "Trocar uma chave"],
  },
  {
    name: "Pseudonimidade",
    text: "Os contatos veem o nome escolhido. Na relação independente, cada contato vê chaves diferentes.",
    where: "Cadastro sem nome real, telefone ou e-mail. Vínculo ausente do banco na relação v3.",
    limit:
      "Não é anonimato. Endereço de rede, horário e volume continuam visíveis para o servidor.",
    to: ["#visibility", "Ver o que sobra"],
  },
];
function figure(index: number) {
  if (index === 0)
    return [0, 1, 2, 3].map((i) =>
      move(
        70 + i * 58,
        70 + i * 14,
        box([0, 0], [36, 36, 30], i === 3 ? "accent" : ""),
        ...(i < 3
          ? [
              area(
                [
                  [0, 0, 30],
                  [36, 0, 30],
                  [36, 36, 30],
                  [0, 36, 30],
                ],
                "hatched",
              ),
            ]
          : []),
      ),
    );
  if (index === 1)
    return [
      move(
        160,
        88,
        slab([-110, -50], [90, 100, 8], 12),
        slab([20, -50], [90, 100, 8], 12, "accent"),
        line([
          [-20, 0, 8],
          [20, 0, 8],
        ]),
        box([-6, -50], [12, 100, 34], "ghost"),
      ),
    ];
  if (index === 2)
    return [
      move(
        160,
        86,
        flow([
          [-60, 60],
          [60, -60],
        ]),
        phone([50, -110], "small"),
        phone([-122, 62], "small"),
        ...[0, 1].map((n) =>
          move(
            n ? 104 : -104,
            n ? 18 : 34,
            box([-14, -14, 14], [28, 28, 12], n ? "accent" : "accent"),
          ),
        ),
      ),
    ];
  return [0, 1, 2].map((i) =>
    move(
      76 + i * 84,
      70 + (i % 2) * 12,
      slab([-34, -34], [68, 68, 8], 12, i === 1 ? "accent" : ""),
      area(round(-14, -22, 24, 24, 12, 8), "line"),
      area(round(-22, 8, 42, 14, 7, 8), i === 1 ? "line" : "line fill"),
    ),
  );
}
export function properties(open: (query: string) => void) {
  find("#properties .body").append(
    ...cards.map(({ name, text, where, limit, to }, i) => {
      const more = group(
        "details",
        "",
        el("summary", "Onde existe e limites"),
        group(
          "dl",
          "",
          el("dt", "Onde existe"),
          el("dd", where),
          el("dt", "Limite"),
          el("dd", limit),
        ),
      );
      const card = group(
        "article",
        "module",
        group("div", "plate", canvas(320, 176, "", ...figure(i))),
        el("h4", name),
        el("p", text),
        more,
      );
      if (to) card.append(action(to[1], () => open(to[0]), "quiet"));
      return card;
    }),
  );
}
