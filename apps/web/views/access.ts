// Para onde vai cada segredo do cadastro. O desenho acompanha o campo em uso.
import { box, canvas, flow, grid, label, line, move, slab } from "../drawing/iso.ts";
import { phone, server } from "../drawing/parts.ts";
import { el, find, group, shape } from "../ui/dom.ts";
type Note = { title: string; text: string; at: string };
const notes: Record<string, Note> = {
  login: {
    title: "Duas senhas, dois lugares",
    text: "Uma abre a sessão no servidor. A outra abre o cofre que está neste navegador. Por isso precisam ser diferentes.",
    at: "toServer toVault",
  },
  register: {
    title: "Duas senhas, dois lugares",
    text: "As chaves são criadas aqui e guardadas em um cofre cifrado. O servidor recebe só a parte pública.",
    at: "toServer toVault",
  },
  recover: {
    title: "Um acesso novo",
    text: "O código troca senha, identificador e chaves. O histórico antigo não volta.",
    at: "toServer",
  },
  accessId: {
    title: "Identificador de acesso",
    text: "Serve para o servidor encontrar a conta. Seus contatos não o veem.",
    at: "toServer",
  },
  accountPassword: {
    title: "Senha da conta",
    text: "Vai para o servidor, que guarda só um verificador dela. Não abre suas mensagens.",
    at: "toServer",
  },
  vaultPhrase: {
    title: "Frase do cofre",
    text: "Fica neste navegador. Dela sai a chave que cifra o cofre. Ninguém pode recuperá-la para você.",
    at: "toVault",
  },
  recoveryInput: {
    title: "Código de recuperação",
    text: "Prova que a conta é sua sem a senha. Vale uma vez.",
    at: "toServer",
  },
  aliasInput: {
    title: "Pseudônimo",
    text: "É o nome que os contatos veem. O servidor também o conhece.",
    at: "toServer",
  },
};
const key = (kind: string) =>
  shape(
    "g",
    { class: `key ${kind}` },
    slab([-20, -14], [40, 28, 6], 9, kind === "up" ? "accent" : "teal"),
    line([
      [-8, 0, 6],
      [8, 0, 6],
    ]),
  );
export function access() {
  const up = flow([
    [-20, 110],
    [-20, -70],
  ]);
  const svg = canvas(
    520,
    430,
    "",
    move(
      260,
      238,
      grid(-260, 260, 52),
      up,
      move(100, -122, server([-52, -52])),
      move(-122, 60, phone([-60, -80])),
      // O cofre fica dentro do aparelho.
      move(-122, 60, shape("g", { class: "vault" }, box([-34, -20, 10], [52, 44, 30], "teal"))),
      move(-30, -12, key("up")),
      move(-129, -6, key("down")),
      label(100, 12, "Servidor", "name"),
      label(-122, 160, "Este navegador", "name"),
    ),
  );
  const text = group("div", "");
  find("#accessArt").append(svg, text);
  let base = "login";
  function show(name: string) {
    const note = notes[name] ?? notes[base];
    svg.setAttribute("class", `drawing ${note.at}`);
    text.replaceChildren(el("h3", note.title), el("p", note.text));
  }
  const form = find("#access");
  form.addEventListener("focusin", (event) => show((event.target as HTMLElement).id));
  show(base);
  return (mode: string) => {
    base = mode;
    show(mode);
  };
}
