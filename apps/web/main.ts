import { verifyRecord } from "../../packages/transparency.ts";
import { sessions } from "./channels.ts";
let links: ReturnType<typeof sessions>;
import { consents } from "./consents.ts";
let trust: ReturnType<typeof consents>;
import { directory, type Person } from "../../packages/directory.ts";
import { extend, type Continuity } from "../../packages/consent.ts";
import { freshCode, recoveryKeys } from "../../packages/recovery.ts";
import { solve } from "../../packages/work.ts";
import { independent, Missing, relations, type Relation, type Relay } from "./relations.ts";
let privately: ReturnType<typeof relations>;
import { pinOf } from "../../packages/relay.ts";
import { identity, mailbox, handle, pseudonym, type Identity } from "../../packages/schema.ts";
import {
  bytes,
  decode,
  generate,
  fingerprint,
  seal,
  open,
  evidence,
  composition,
  repeated,
} from "../../packages/crypto.ts";
import { vault, type Message } from "../../packages/vault.ts";
import { draw } from "./drawing/hero.ts";
import { glyph, type Glyph } from "./drawing/glyphs.ts";
import { openLab, setupLab } from "./views/lab.ts";
import { ask } from "./ui/ask.ts";
import { copier, el, icon } from "./ui/dom.ts";
import { access } from "./views/access.ts";
import { anatomy } from "./views/anatomy.ts";
import { architecture } from "./views/architecture.ts";
import { home } from "./views/home.ts";
import { inspection } from "./views/inspector.ts";
import { journey } from "./views/journey.ts";
import { encapsulation, towers } from "./views/kem.ts";
import { method } from "./views/method.ts";
import { visibility } from "./views/visibility.ts";
import { version } from "../../packages/version.ts";
const unnamed = "Pessoa sem pseudônimo";
function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
const form = (id: string) => get<HTMLFormElement>(id);
const modal = get<HTMLDialogElement>("verify");
const historyBox = get<HTMLInputElement>("history");
let mode = "login";
let token = "";
let box: Awaited<ReturnType<typeof vault>>;
let peer: Identity | undefined;
let socket: WebSocket | undefined;
let tasks = Promise.resolve();
const search = form("search").querySelector("input") as HTMLInputElement;
const inspector = get<HTMLDialogElement>("inspector");
let fading: ReturnType<typeof setTimeout> | undefined;
function warn(text = "", success = false) {
  clearTimeout(fading);
  const notice = get("notice");
  notice.classList.toggle("success", success);
  notice.hidden = !text;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "icon";
  close.setAttribute("aria-label", "Fechar aviso");
  close.append(icon("close"));
  close.onclick = () => warn();
  notice.replaceChildren(text, close);
  // Erros ficam até a próxima ação. Confirmações saem sozinhas.
  if (success) fading = setTimeout(warn, 8000);
}
function queue(action: () => Promise<void>, report: (text: string) => void = warn) {
  tasks = tasks.then(action).catch((error) => {
    if (modal.open) modal.close();
    report(
      error instanceof Error && error.constructor === Error
        ? error.message
        : "Operação interrompida. Confira os dados e tente de novo.",
    );
  });
  return tasks;
}
function page(id: string) {
  if (id !== "chat") {
    hideInvite();
    hideOffer();
  }
  if (!get("backup").hidden && id !== "backup" && get("backupCode").textContent) return;
  warn();
  for (const section of document.querySelectorAll("main>section"))
    section.toggleAttribute("hidden", section.id !== id);
  for (const b of document.querySelectorAll<HTMLElement>("header nav button, #login")) {
    if (b.dataset.page === id || (b.id === "login" && id === "settings"))
      b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  document.body.classList.toggle("messenger", id === "chat");
  if (id === "chat" && peer) markRead();
  window.scrollTo(0, 0);
  // Quem navega por teclado não pode ficar com o foco em uma tela escondida.
  if (document.activeElement?.closest("[hidden]")) get("main").focus({ preventScroll: true });
}
const system = matchMedia("(prefers-color-scheme:dark)");
function theme(choice: string) {
  const dark = choice === "system" ? system.matches : choice === "dark";
  document.documentElement.classList.toggle("dark", dark);
  for (const b of document.querySelectorAll<HTMLElement>("#themes button"))
    b.setAttribute("aria-pressed", String(b.dataset.theme === choice));
  draw(dark);
}
// Preferências deste navegador. Nada aqui é secreto nem vai ao servidor.
function preference(name: string, value?: string) {
  try {
    if (value !== undefined) localStorage.setItem(name, value);
    return localStorage.getItem(name);
  } catch {
    if (value !== undefined) warn("Preferência aplicada somente nesta página.");
    return value ?? null;
  }
}
theme(preference("theme") ?? "system");
system.onchange = () => {
  if ((preference("theme") ?? "system") === "system") theme("system");
};
function chooseTheme(choice: string) {
  theme(choice);
  preference("theme", choice);
}
get("theme").onclick = () =>
  chooseTheme(document.documentElement.classList.contains("dark") ? "light" : "dark");
for (const b of document.querySelectorAll<HTMLElement>("#themes button"))
  b.onclick = () => chooseTheme(b.dataset.theme ?? "system");
get("appVersion").textContent = version;
home();
architecture();
journey();
visibility(document.querySelector("#views .viewHost") as HTMLElement);
get("homeTowers").append(towers().svg);
method();
setupLab();
for (const input of document.querySelectorAll(".switch input"))
  input.setAttribute("role", "switch");
const illustrate = access();
for (const holder of document.querySelectorAll<HTMLElement>("span[data-glyph]"))
  holder.append(glyph(holder.dataset.glyph as Glyph));
// Os códigos do perfil ficam em um painel. A confirmação precisa aparecer nele mesmo.
for (const id of ["theirs", "own"])
  get(id).after(copier(() => get(id).textContent ?? "", "Copiar código"));
// Escape dispensa a dica de um botão até o próximo movimento.
addEventListener("keydown", (e) => {
  document.body.classList.toggle("untipped", e.key === "Escape");
});
addEventListener("pointermove", () => document.body.classList.remove("untipped"), {
  passive: true,
});
for (const b of document.querySelectorAll<HTMLElement>("[data-page]"))
  b.onclick = () => {
    if (b.dataset.open) openLab(b.dataset.open);
    page(b.dataset.page ?? "home");
  };
const leads: Record<string, string> = {
  login: "Use o identificador que você guardou no cadastro.",
  register:
    "Nenhum dado pessoal é pedido. Escolha duas senhas diferentes, uma para a conta e outra para o que fica neste navegador.",
  recover:
    "Cria novo acesso e novas chaves, encerra sessões e apaga a fila. O histórico não é transferido e os contatos precisam conferir você de novo.",
};
const hints: Record<string, string> = {
  login: "É o código gerado no cadastro, não o seu pseudônimo.",
  register: "Gerado para você e usado só para entrar. Salve no gerenciador de senhas.",
  recover: "O identificador que a conta tinha até agora.",
};
const accessInput = get<HTMLInputElement>("accessId");
const passwordInput = get<HTMLInputElement>("accountPassword");
const phraseInput = get<HTMLInputElement>("vaultPhrase");
function auth(next: string, lead = leads[next]) {
  if (!get("backup").hidden && get("backupCode").textContent) return;
  mode = next;
  const login = mode === "login",
    recover = mode === "recover",
    creating = mode === "register";
  get("submit").textContent = get("authTitle").textContent = login
    ? "Entrar"
    : recover
      ? "Recuperar conta"
      : "Criar conta";
  get("authLead").textContent = lead;
  get("accessHint").textContent = hints[mode];
  get("passwordHint").hidden = login;
  get("switch").textContent = login ? "Criar conta" : "Já tenho conta";
  get("reset").hidden = recover;
  get("recovery").hidden = !recover;
  form("access").reset();
  phraseInput.setCustomValidity("");
  for (const field of form("access").querySelectorAll("input")) complain(field, "");
  get("aliasField").hidden = !creating;
  accessInput.readOnly = creating;
  accessInput.value = creating ? identifier("a") : "";
  get<HTMLInputElement>("recoveryInput").required = recover;
  passwordInput.autocomplete = login ? "current-password" : "new-password";
  illustrate(next);
  page("auth");
  (creating ? passwordInput : recover ? get("recoveryInput") : accessInput).focus();
}
function complain(field: HTMLInputElement, text: string) {
  const id = `${field.id}Error`;
  let note = document.getElementById(id);
  const described = (field.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter((x) => x && x !== id);
  if (text) {
    if (!note) {
      note = document.createElement("small");
      note.id = id;
      note.className = "error";
      field.closest(".field")?.append(note);
    }
    note.textContent = text;
    field.setAttribute("aria-invalid", "true");
    described.push(id);
  } else {
    note?.remove();
    field.removeAttribute("aria-invalid");
  }
  if (described.length) field.setAttribute("aria-describedby", described.join(" "));
  else field.removeAttribute("aria-describedby");
}
function review(field: HTMLInputElement) {
  const v = field.validity;
  complain(
    field,
    v.valid
      ? ""
      : v.valueMissing
        ? "Preencha este campo."
        : v.tooShort
          ? `Faltam ${field.minLength - field.value.length} caracteres para o mínimo de ${field.minLength}.`
          : v.patternMismatch
            ? "Confira o identificador. São letras minúsculas, números ou _."
            : field.validationMessage,
  );
}
for (const field of form("access").querySelectorAll("input")) {
  field.addEventListener("input", () => {
    phraseInput.setCustomValidity(
      phraseInput.value && phraseInput.value === passwordInput.value
        ? "Escolha uma frase diferente da senha da conta."
        : "",
    );
    for (const x of [field, phraseInput]) if (x.hasAttribute("aria-invalid")) review(x);
  });
  field.addEventListener("change", () => {
    if (field.value) review(field);
  });
  field.addEventListener("invalid", (event) => {
    event.preventDefault();
    review(field);
    form("access").querySelector<HTMLInputElement>("[aria-invalid]")?.focus();
  });
}
for (const field of document.querySelectorAll<HTMLInputElement>("input[type=password]")) {
  const holder = document.createElement("span");
  holder.className = "reveal";
  const toggle = document.createElement("button");
  toggle.type = "button";
  field.replaceWith(holder);
  holder.append(field, toggle);
  const name = field.labels?.[0]?.firstChild?.textContent?.trim().toLowerCase() ?? "senha";
  const show = (open: boolean) => {
    field.type = open ? "text" : "password";
    toggle.textContent = open ? "Ocultar" : "Mostrar";
    toggle.setAttribute("aria-label", `${toggle.textContent} ${name}`);
  };
  toggle.onclick = () => show(field.type === "password");
  // Um valor revelado não deve continuar visível depois do envio ou da troca de tela.
  field.form?.addEventListener("reset", () => show(false));
  field.form?.addEventListener("submit", () => show(false));
  show(false);
}
get("begin").onclick = get("tryIt").onclick = () => (token ? page("chat") : auth("register"));
get("login").onclick = () => (token ? page("settings") : auth("login"));
get("switch").onclick = () => auth(mode === "login" ? "register" : "login");
get("reset").onclick = () => auth("recover");

async function request(action: string, data: unknown = {}) {
  let response: Response;
  try {
    response = await fetch(`/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw Error("Sem resposta do servidor. Confira a conexão antes de tentar novamente.");
  }
  if (!response.ok) {
    if (response.status === 401 && token) {
      lock();
      throw Error("Sessão encerrada. Entre novamente.");
    }
    if (response.status === 403 && ["password", "erase", "revoke"].includes(action))
      throw Error("Senha atual incorreta.");
    const errors: Record<number, string> = {
      400: "Confira o formato dos dados.",
      401: "Credenciais inválidas ou dispositivo revogado.",
      403: "Operação recusada. Confira senha e identidade.",
      404: "Contato ou convite indisponível. Confira os dados ou uma solicitação existente.",
      409: "Usuário já cadastrado, mensagem repetida ou fila cheia.",
      429: "Limite de tentativas atingido. Aguarde alguns minutos.",
    };
    if (action === "preferences" && response.status === 409)
      throw Error("Usuário indisponível ou reservado.");
    if (action === "channel" && response.status === 409)
      throw Error("Conflito na sessão ou fila cheia. Sincronize antes de tentar novamente.");
    throw Error(errors[response.status] ?? "Servidor indisponível.");
  }
  return response.json();
}
async function anonymous(route: string, data: unknown) {
  // Sem Authorization, cookies ou identificador de conta.
  let response: Response;
  try {
    response = await fetch(`/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw Error("Sem resposta do servidor. O envio pendente será repetido.");
  }
  if (response.status === 404) throw new Missing();
  if (response.status === 409) throw Error("A caixa do contato está cheia. Tente mais tarde.");
  if (response.status === 429) throw Error("Limite de envios atingido. Aguarde um minuto.");
  if (!response.ok) throw Error("Operação de relação recusada pelo servidor.");
  return response.json();
}
const relay: Relay = async (input) =>
  anonymous(
    "relay",
    input.op === "create"
      ? { ...input, work: await solve((await anonymous("challenge", {})).challenge) }
      : input,
  );
function submit(
  id: string,
  action: (data: Record<string, string>) => Promise<void>,
  question?: Parameters<typeof ask>[0],
) {
  const f = form(id);
  f.onsubmit = async (event) => {
    event.preventDefault();
    const button = f.querySelector<HTMLButtonElement>("button[type=submit]");
    if (!button || button.disabled) return;
    if (question && !(await ask(question))) return;
    warn();
    if (id === "composer") failed();
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    const label = [...button.childNodes];
    const working: Record<string, string> = {
      login: "Abrindo o cofre…",
      register: "Criando suas chaves…",
      recover: "Recuperando…",
    };
    if (id !== "composer") button.textContent = id === "access" ? working[mode] : "Aguarde…";
    const data = Object.fromEntries(new FormData(f)) as Record<string, string>;
    if (id === "search") search.value = "";
    const selected = peer,
      selectedMode = mode;
    queue(
      async () => {
        if ((id === "composer" && selected !== peer) || (id === "access" && selectedMode !== mode))
          throw Error("Seleção alterada. Confira os dados e tente novamente.");
        await action(data);
      },
      id === "composer" ? failed : warn,
    ).finally(() => {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      if (id === "composer") ready();
      // A tela de acesso troca o texto do botão quando muda de modo.
      if (id !== "access" || selectedMode === mode) button.replaceChildren(...label);
    });
  };
}
let clearing = false;
let deferredLock = false;
function lock() {
  if (clearing) {
    deferredLock = true;
    return;
  }
  token = "";
  socket?.close();
  location.reload();
}
async function display(d: Identity) {
  return (
    Array.from(decode(await fingerprint(d)), (x) => x.toString(16).padStart(2, "0"))
      .join("")
      .match(/.{4}/g)
      ?.join(" ")
      .toUpperCase() ?? ""
  );
}
function identifier(prefix: "a" | "p") {
  return (
    prefix +
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 23)
  );
}
submit("access", async ({ name, password, phrase, code, alias }) => {
  if (password === phrase) throw Error("Escolha uma frase diferente da senha de acesso.");
  const operation = mode;
  if (operation !== "login") {
    const recovering = operation === "recover";
    const current = recovering ? await recoveryKeys(code.trim()) : undefined;
    const located = current ? await request("target", { name, code: current.auth }) : undefined;
    const route = located ? handle.parse(located.route) : identifier("p");
    const access = recovering ? identifier("a") : name;
    const keys = await generate(route);
    const fresh = await vault(access, phrase, keys);
    const recovery = freshCode();
    const next = await recoveryKeys(recovery);
    fresh.state.anchor = next.anchor;
    const pin = await fingerprint(keys.device);
    const continuity =
      current?.sign && next.anchor && typeof located?.pin === "string"
        ? await extend(current.sign, route, located.pin, pin, next.anchor)
        : undefined;
    await request(operation, {
      device: keys.device,
      password,
      recovery: next.auth,
      access,
      ...(current
        ? { name, code: current.auth, ...(continuity ? { continuity } : {}) }
        : { alias, work: await solve((await request("challenge")).challenge) }),
    });
    get("backupCode").textContent = recovery;
    get("accessCode").textContent = access;
    form("access").reset();
    page("backup");
    const saved = get<HTMLButtonElement>("saved");
    saved.textContent = "Guardei o código";
    saved.onclick = () => {
      get("backupCode").textContent = "";
      get("accessCode").textContent = "";
      auth("login", "Conta pronta. Entre com as duas senhas que você acabou de escolher.");
      accessInput.value = access;
      passwordInput.focus();
    };
    saved.disabled = true;
    try {
      await fresh.save();
    } catch {
      saved.textContent = "Guardei o código e preciso recuperar a conta";
      saved.onclick = () => {
        get("backupCode").textContent = "";
        get("accessCode").textContent = "";
        auth("recover");
      };
      throw Error(
        "O servidor registrou a identidade, mas o cofre não foi salvo. Guarde o código abaixo para recuperar a conta.",
      );
    } finally {
      saved.disabled = false;
    }
    return;
  }
  const local = await vault(name, phrase);
  const result = await request("login", { name, password });
  if (
    (await fingerprint(identity.parse(result.device))) !==
    (await fingerprint(local.state.keys.device))
  ) {
    throw Error("O dispositivo registrado mudou. Acesso bloqueado.");
  }
  token = result.token;
  setTimeout(lock, 8 * 3600000);
  box = local;
  trust = consents(box);
  privately = relations(box, relay, visible, render);
  links = sessions(
    box,
    (op) => request("channel", op),
    async (p) => trust.authorized(relation(p.name)) && equal(p, await lookup(p.name)),
    visible,
    render,
  );
  try {
    const ownRecord = await lookup(box.state.keys.device.name);
    await refreshPeople(true);
    if (!equal(ownRecord, local.state.keys.device))
      throw Error("Identidade local divergente do registro.");
  } catch (error) {
    token = "";
    throw error;
  }
  get("myRoot").textContent = reference(box.state.keys.device.name);
  form("access").reset();
  for (const field of document.querySelectorAll<HTMLInputElement>(".accountName"))
    field.value = name;
  get("mine").textContent = await display(box.state.keys.device);
  historyBox.checked = box.state.history;
  get("login").textContent = "Minha conta";
  get("begin").textContent = "Minhas conversas";
  for (const item of document.querySelectorAll<HTMLElement>(".signed")) item.hidden = false;
  page("chat");
  if (local.interrupted)
    warn("Referência local divergente. Confira as identidades e encerre as sessões bloqueadas.");
  render();
  connect();
});
get("leave").onclick = () =>
  queue(async () => {
    try {
      await request("logout");
    } finally {
      lock();
    }
  });
async function clearDevice(action: "revoke" | "erase", password: string) {
  clearing = true;
  let confirmed = false;
  try {
    await request(action, { password });
    confirmed = true;
    try {
      await box.erase();
    } catch {
      try {
        sessionStorage.setItem("cleanupFailed", "1");
      } catch {
        alert("Não foi possível confirmar a limpeza do cofre local.");
      }
    }
  } finally {
    clearing = false;
    if (!confirmed && deferredLock) {
      try {
        sessionStorage.setItem("cleanupUnknown", "1");
      } catch {
        alert("Sem confirmação remota. O cofre local foi mantido.");
      }
    }
    if (confirmed || deferredLock) lock();
  }
}
submit("revoke", ({ password }) => clearDevice("revoke", password), {
  title: "Revogar este dispositivo?",
  text: "O cofre deste navegador é apagado, com chaves e histórico. Para voltar, será preciso o código de recuperação.",
  action: "Revogar e apagar",
  danger: true,
});
function download(data: string, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
submit("password", async ({ password, next, again }) => {
  if (next !== again) throw Error("A confirmação não coincide com a nova senha.");
  await request("password", { password, next });
  form("password").reset();
  lock();
});
submit("erase", ({ password }) => clearDevice("erase", password), {
  title: "Excluir a conta para sempre?",
  text: "Apaga a conta no servidor e o cofre deste navegador. As mensagens que já chegaram aos contatos continuam com eles.",
  action: "Excluir conta e cofre",
  danger: true,
});
get("exportData").onclick = () =>
  queue(async () => {
    const data = JSON.stringify(await request("export"), null, 2);
    download(data, "entrelace-meus-dados.json");
  });
historyBox.onchange = async () => {
  if (
    !historyBox.checked &&
    !(await ask({
      title: "Parar de salvar o histórico?",
      text: "As mensagens guardadas neste navegador são removidas agora. As cópias dos contatos continuam com eles.",
      action: "Remover histórico",
      danger: true,
    }))
  ) {
    historyBox.checked = true;
    return;
  }
  queue(async () => {
    box.state.history = historyBox.checked;
    try {
      await box.save();
    } catch (error) {
      historyBox.checked = box.state.history;
      throw error;
    }
  });
};
const records = new Map<string, Continuity[]>();
async function lookup(name: string) {
  const prior = checkpoint(name);
  const {
    device,
    continuity,
    checkpoint: next,
  } = await verifyRecord(name, await request("identity", { name, prior: prior?.size ?? 0 }), prior);
  if (!prior || prior.size !== next.size) {
    box.state.checkpoints = (box.state.checkpoints ?? [])
      .filter((c) => c.name !== name)
      .concat(next);
    await box.save();
  }
  if (!device) throw Error("Identidade revogada. Comunicação bloqueada.");
  records.set(name, continuity);
  return device;
}
function checkpoint(name: string) {
  return box.state.checkpoints?.find((x) => x.name === name);
}
function reference(name: string) {
  const point = checkpoint(name);
  return point ? `Versão ${point.size} · ${point.root}` : "Sem referência local";
}
const known = (name: string) => box.state.contacts.find((c) => c.name === name);
function equal(a: Identity, b: Identity) {
  return a.name === b.name && a.kem === b.kem && a.verify === b.verify;
}
let people: Person[] = [];
let activeInvite = false;
const relation = (name: string) => people.find((person) => person.peer === name);
const labelFor = (name: string) =>
  (independent(name) ? privately.get(name)?.peerAlias : relation(name)?.alias) || unnamed;
async function refreshPeople(initialize = false) {
  const result = directory.parse(await request("directory"));
  people = result.peers.filter((p) => !trust.blocked(p.peer));
  activeInvite = result.activeInvite;
  if (!activeInvite) hideInvite();
  if (initialize && result.username) await trust.register("username", result.username);
  // Contato já conferido com a mesma identidade. A prova assinada é verificada sem nova comparação.
  for (const person of people) {
    const pinned = known(person.peer);
    if (person.status === "accepted" && pinned) await trust.keep(person, pinned);
  }
  get("profile").textContent = result.alias || unnamed;
  get("ownName").textContent = result.alias || "Definir pseudônimo";
  if (initialize) {
    get<HTMLInputElement>("publicAlias").value = result.alias;
    get<HTMLInputElement>("publicUsername").value = result.username ?? "";
    get<HTMLInputElement>("discover").checked = result.visible;
  }
  const list = get("requests");
  list.replaceChildren();
  const waiting = trust.waiting(people);
  if (waiting) {
    const text = document.createElement("small");
    text.textContent = `Aguardando aceite · ${waiting}`;
    list.append(text);
  }
  for (const person of people) {
    const { status, peer: name } = person;
    if (status === "incoming" || (status === "accepted" && !trust.authorized(person))) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.status = status;
      button.textContent =
        (status === "incoming" ? "Solicitação · " : "Conferir identidade · ") + labelFor(name);
      button.onclick = () => queue(async () => verify(await lookup(name)));
      list.append(button);
    }
  }
  pendingRelations(list);
  render();
}
function pendingRelations(list: HTMLElement) {
  for (const item of list.querySelectorAll(".independent")) item.remove();
  for (const r of privately.all()) {
    if (r.phase !== "offered" && r.phase !== "requested") continue;
    const add = (text: string, status: string, action: () => void) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = status === "candidate" ? "independent" : "independent pending";
      button.dataset.status = status;
      button.textContent = text;
      button.onclick = action;
      list.append(button);
    };
    for (const c of r.candidates)
      add(`Pedido independente · ${c.alias || unnamed}`, "candidate", () =>
        queue(() => showRelation(r, c)),
      );
    if (!r.candidates.length)
      add(
        r.phase === "offered"
          ? "Convite independente aberto · cancelar"
          : "Pedido independente enviado · cancelar",
        r.phase,
        async () => {
          const sure = await ask({
            title: r.phase === "offered" ? "Cancelar o convite?" : "Cancelar o pedido?",
            text: "As chaves criadas para esta relação são apagadas e o código deixa de funcionar.",
            action: "Cancelar e apagar",
            danger: true,
          });
          if (!sure) return;
          queue(async () => {
            hideOffer();
            await privately.cancel(r.id);
          });
        },
      );
  }
}
function face(node: HTMLElement, name: string, alias?: string) {
  const label = alias === undefined ? labelFor(name) : alias || unnamed;
  // A cor diferencia contatos sem pseudônimo. Não representa identidade nem confiança.
  const tone = Array.from(name).reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7) % 4;
  node.className = `avatar tone${tone}`;
  node.replaceChildren(label === unnamed ? icon("person") : label.slice(0, 2).toUpperCase());
}
const spell = (pin: string) =>
  Array.from(decode(pin), (x) => x.toString(16).padStart(2, "0"))
    .join("")
    .match(/.{4}/g)
    ?.join(" ")
    .toUpperCase() ?? "";
type Fact = [string, string];
function facts(target: string, items: Fact[]) {
  get(target).replaceChildren(
    ...items.flatMap(([name, value]) => {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = name;
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}
// Cada ação tem uma explicação ao lado. As duas aparecem ou somem juntas.
function deeds(shown: Record<string, boolean>) {
  for (const [id, on] of Object.entries(shown)) get(id).hidden = !on;
  for (const id of ["manage", "risk"])
    get(id).hidden = ![...get(id).querySelectorAll<HTMLElement>(".deed")].some((x) => !x.hidden);
}
async function showRelation(r: Relation, candidate?: Relation["candidates"][number]) {
  for (const id of ["recordBox", "trust", "decline"]) get(id).hidden = true;
  const active = r.phase === "active";
  face(get("whoAvatar"), r.id, candidate ? candidate.alias : undefined);
  facts("standing", [
    [
      "Conversa",
      candidate ? "Aguarda sua decisão" : active ? "Aceita pelas duas partes" : "Encerrada",
    ],
    [
      "Identidade",
      candidate
        ? "Ainda não conferida"
        : "Chaves próprias desta relação. A comparação por outro canal não fica registrada.",
    ],
    ["Proteção", "Envelope v3. X-Wing, com assinaturas Ed25519 e ML-DSA-65"],
    ["Denúncia", "Indisponível aqui. O servidor não sabe que esta relação existe."],
  ]);
  get("who").textContent = candidate ? candidate.alias || unnamed : labelFor(r.id);
  get("theirs").textContent = candidate
    ? spell(await pinOf(candidate.party))
    : spell(r.pins.at(-1) ?? "");
  get("own").textContent = spell(r.ownPins.at(-1) ?? "");
  get("contactSummary").textContent = r.alias
    ? `Aqui você aparece como ${r.alias}.`
    : "Aqui você aparece sem pseudônimo.";
  get("warning").textContent = candidate
    ? "Antes de aceitar, compare as impressões por outro canal. Sem isso, o servidor ou quem copiou o convite pode se passar por esta pessoa."
    : r.phase === "closed"
      ? closedLabel(r)
      : r.pins.length > 1
        ? `As chaves do contato foram renovadas ${r.pins.length - 1} vez(es). Cada troca foi assinada pelas chaves anteriores.`
        : "Chaves exclusivas desta relação. Compare por outro canal para confirmar quem é a pessoa.";
  get("consentProof").textContent =
    "Assinaturas Ed25519 e ML-DSA-65 verificadas neste navegador. O servidor não registra este vínculo.";
  deeds({
    rotateBox: active && !r.previous,
    reportBox: false,
    endBox: active,
    blockBox: active,
    removeBox: !candidate,
  });
  get("blockHelp").textContent = "Não avisa o contato. O endereço e as chaves são apagados.";
  get("removeHelp").textContent =
    r.phase === "closed"
      ? "Tira a relação e as mensagens deste navegador. O contato mantém a cópia dele."
      : "Apaga as mensagens só deste navegador. O contato mantém a cópia dele.";
  get("remove").textContent =
    r.phase === "closed" ? "Remover relação e histórico" : "Apagar conversa local";
  if (candidate) {
    const accept = get("trust");
    accept.hidden = get("decline").hidden = false;
    accept.textContent = "Aceitar conversa";
    accept.onclick = () => {
      modal.close();
      queue(async () => {
        hideOffer();
        await privately.agree(r.id, candidate);
        const agreed = privately.get(r.id);
        if (agreed) openRelation(agreed);
      });
    };
    get("decline").onclick = () => {
      modal.close();
      queue(() => privately.decline(r.id, candidate.id));
    };
  }
  const run =
    (title: string, text: string, action: string, operation: () => Promise<void>, danger = true) =>
    async () => {
      if (!(await ask({ title, text, action, danger }))) return;
      modal.close();
      queue(operation);
    };
  get("rotate").onclick = run(
    "Renovar as chaves?",
    "Novas chaves e novo endereço são criados. O contato confere a troca sozinho, pela assinatura das chaves atuais.",
    "Renovar",
    () => privately.rotate(r.id),
    false,
  );
  get("endRelation").onclick = run(
    "Encerrar a relação?",
    "O contato é avisado e as chaves são apagadas. O histórico continua neste navegador.",
    "Encerrar relação",
    () => privately.end(r.id, true),
  );
  get("block").onclick = run(
    "Bloquear este contato?",
    "O contato não é avisado. O endereço desta relação deixa de existir e as chaves são apagadas.",
    "Bloquear",
    () => privately.end(r.id, false),
  );
  get("remove").onclick = run(
    r.phase === "closed" ? "Remover relação e histórico?" : "Apagar a conversa local?",
    "As mensagens somem só deste navegador. Não há como recuperá-las.",
    "Apagar",
    async () => {
      box.state.messages = box.state.messages.filter((m) => m.peer !== r.id);
      if (privately.get(r.id)?.phase === "closed") {
        if (peer?.name === r.id) {
          peer = undefined;
          get("chat").classList.remove("talking");
          start(false);
        }
        await privately.forget(r.id);
      } else await box.save();
      render();
    },
  );
  modal.showModal();
  modal.scrollTop = 0;
}
function closedLabel(r: Relation) {
  const reasons = {
    local: "Você encerrou esta relação.",
    blocked: "Você bloqueou esta relação.",
    remote: "O contato encerrou esta relação.",
    unreachable: "O endereço do contato não existe mais. A relação pode ter sido encerrada.",
    expired: "Seu endereço expirou por falta de uso ou foi removido.",
  };
  return reasons[r.reason ?? "local"];
}
const asContact = (r: Relation): Identity => ({
  name: r.id,
  kem: r.peer?.kem ?? "",
  verify: r.peer?.verify ?? "",
});
const openRelation = (r: Relation) => select(asContact(r));
function hideOffer() {
  get("offerCode").textContent = "";
  get("offerResult").hidden = true;
}
get("independent").ontoggle = () => {
  if (!get<HTMLDetailsElement>("independent").open) hideOffer();
};
submit("offer", async ({ alias }) => {
  hideOffer();
  const code = await privately.offer(pseudonym.parse(alias));
  form("offer").reset();
  if (get("chat").hidden || !get<HTMLDetailsElement>("independent").open) return;
  get("offerCode").textContent = code;
  get("offerResult").hidden = false;
});
get("copyOffer").onclick = () =>
  queue(async () => {
    try {
      await navigator.clipboard.writeText(get("offerCode").textContent ?? "");
      warn("Convite copiado. Quem tiver este código poderá pedir a conversa.", true);
    } catch {
      throw Error("Selecione o código e copie manualmente.");
    }
  });
submit("join", async ({ code }) => {
  const alias = pseudonym.parse(new FormData(form("offer")).get("alias"));
  await privately.join(code.trim(), alias);
  form("join").reset();
  form("offer").reset();
  leaveStart();
  warn("Pedido enviado pela caixa do convite. Aguarde o aceite.", true);
});
submit("copy", async ({ phrase }) => {
  const file = new FormData(form("copy")).get("file");
  if (file instanceof File && file.size) {
    if (file.size > 5000000) throw Error("Cópia inválida ou frase incorreta.");
    const n = await privately.restore(await file.text(), phrase);
    warn(`${n} relação(ões) restaurada(s). Renove as chaves de cada uma.`, true);
  } else download(await privately.backup(phrase), "entrelace-relacoes.json");
  form("copy").reset();
});
let polling = false;
setInterval(() => {
  if (!token || polling || document.hidden || !privately.all().length) return;
  polling = true;
  tasks = tasks
    .then(() => privately.sync())
    .catch(() => {})
    .finally(() => {
      polling = false;
    });
}, 4000);
submit("preferences", async ({ display, username, discover }) => {
  if (discover && !username) throw Error("Escolha um usuário para ativar a descoberta.");
  if (username) await trust.register("username", username);
  await request("preferences", { alias: display, username: username || null, visible: !!discover });
  await refreshPeople(true);
  warn("Perfil salvo.", true);
});
for (const b of document.querySelectorAll<HTMLElement>("[data-copy]"))
  b.onclick = async () => {
    try {
      await navigator.clipboard.writeText(get(b.dataset.copy ?? "").textContent ?? "");
      warn("Copiado. Limpe a área de transferência depois de guardar.", true);
    } catch {
      warn("Selecione o código e copie manualmente.");
    }
  };
function hideInvite() {
  get("inviteCode").textContent = "";
  get("inviteResult").hidden = true;
}
get("invitations").ontoggle = () => {
  if (!get<HTMLDetailsElement>("invitations").open) hideInvite();
};
get("issue").onclick = () =>
  queue(async () => {
    hideInvite();
    const { invite } = await request("issue");
    if (typeof invite !== "string" || !/^[-_a-zA-Z0-9]{43}$/.test(invite))
      throw Error("Convite inválido.");
    await trust.register("invite", invite);
    if (get("chat").hidden || !get<HTMLDetailsElement>("invitations").open) return;
    get("inviteCode").textContent = invite;
    get("inviteResult").hidden = false;
  });
get("copyInvite").onclick = () =>
  queue(async () => {
    try {
      await navigator.clipboard.writeText(get("inviteCode").textContent ?? "");
      warn("Convite copiado. Compartilhe em um canal privado.", true);
    } catch {
      throw Error("Selecione o código e copie manualmente.");
    }
  });
get("cancelInvite").onclick = () =>
  queue(async () => {
    await request("cancel");
    hideInvite();
    warn("Convite revogado.", true);
  });
async function verify(device: Identity) {
  const mine = box.state.keys.device;
  get("recordBox").hidden = false;
  get("remove").textContent = "Apagar conversa local";
  if (device.name === mine.name) throw Error("Busque outra pessoa.");
  const old = known(device.name);
  const changed = old && !equal(device, old);
  if (changed) await refreshPeople();
  const person = relation(device.name);
  const incoming = person?.status === "incoming";
  const genuine = !incoming || (await trust.genuine(person, device));
  const continued = changed && (await trust.continued(device, records.get(device.name) ?? []));
  const decide = async (action: "accept" | "decline" | "block") => {
    if (!person) throw Error("Solicitação indisponível.");
    const proof = action === "accept" ? { proof: await trust.agree(person, device) } : {};
    if (action === "block") await trust.block(device.name);
    await request("decide", { action, peer: device.name, id: person.id, ...proof });
    await refreshPeople();
  };
  get("who").textContent = labelFor(device.name);
  face(get("whoAvatar"), device.name);
  get("decline").hidden = !incoming;
  const phase = links.local(device.name)?.phase;
  facts("standing", [
    [
      "Conversa",
      incoming
        ? "Aguarda sua decisão"
        : trust.authorized(person)
          ? "Aceita pelas duas partes"
          : person?.status === "accepted"
            ? "Aceita, falta conferir a identidade"
            : "Suspensa",
    ],
    [
      "Identidade",
      changed
        ? "Mudou desde a última conferência"
        : old
          ? "Você confirmou neste navegador"
          : "Ainda não conferida",
    ],
    [
      "Proteção",
      phase === "active"
        ? "MLS experimental. Chaves avançam a cada mensagem"
        : !phase || phase === "legacy"
          ? "HPKE v1. A chave de quem recebe é fixa"
          : "MLS, com envio suspenso",
    ],
  ]);
  deeds({
    rotateBox: false,
    reportBox: !!person,
    endBox: false,
    blockBox: !!person,
    removeBox: !!old,
  });
  get("blockHelp").textContent =
    "Encerra a conversa nos dois sentidos e apaga a fila no servidor. Esta versão não tem desbloqueio.";
  get("removeHelp").textContent =
    "Apaga as mensagens só deste navegador. O contato mantém a cópia dele.";
  get("decline").onclick = () => {
    modal.close();
    queue(() => decide("decline"));
  };
  get("block").onclick = async () => {
    const sure = await ask({
      title: `Bloquear ${labelFor(device.name)}?`,
      text: "A conversa termina nos dois sentidos e não pode ser reaberta com este contato. O histórico continua aqui. Se quiser denunciar, faça isso antes.",
      action: "Bloquear",
      danger: true,
    });
    if (!sure) return;
    modal.close();
    queue(() => decide("block"));
  };
  get("warning").textContent = changed
    ? "A identidade mudou. Envio bloqueado até nova conferência."
    : old
      ? ""
      : "Compare os dois códigos pessoalmente ou por outro canal confiável.";
  get("contactSummary").textContent = old
    ? `Mensagens neste navegador: ${box.state.messages.filter((m) => m.peer === device.name).length}`
    : "";
  get("theirs").textContent = await display(device);
  get("contactRoot").textContent = reference(device.name);
  get("own").textContent = await display(mine);
  get("trust").hidden =
    !genuine ||
    (!incoming && (person?.status !== "accepted" || (trust.authorized(person) && !changed)));
  get("trust").textContent = incoming
    ? "Conferi as impressões e aceito conversar"
    : "Conferi as duas impressões";
  if (incoming)
    get("warning").textContent =
      (changed ? "A identidade mudou. " : "") +
      (genuine ? "Pedido assinado. " : "Pedido sem prova válida. Não é possível aceitar. ") +
      "Solicitação de conversa. Confira as impressões por outro canal. O pseudônimo não comprova identidade civil.";
  if (person?.status === "changed")
    get("warning").textContent =
      "A identidade mudou. Solicite uma nova conversa antes de verificar.";
  if (person?.status === "unsigned")
    get("warning").textContent =
      "Consentimento anterior à versão 0.8, sem assinatura. Solicite a conversa novamente.";
  if (changed)
    get("warning").textContent += continued
      ? " A chave de recuperação deste contato assinou a troca. Quem trocou possui o código de recuperação."
      : " Nenhuma prova de continuidade foi apresentada. Trate como outra pessoa até conferir.";
  get("consentProof").textContent = incoming
    ? ""
    : trust.authorized(person)
      ? "Pedido e aceite assinados pelas duas identidades e verificados neste navegador."
      : "Sem par de assinaturas verificado para esta conversa.";
  get("openReport").onclick = () => openReport(device);
  get("trust").onclick = () => {
    modal.close();
    queue(async () => {
      if (incoming) await decide("accept");
      else await refreshPeople();
      const accepted = relation(device.name);
      if (accepted?.status !== "accepted" || !equal(device, await lookup(device.name)))
        throw Error("Identidade ou consentimento alterado.");
      if (!(await trust.keep(accepted, device)))
        throw Error("Aceite sem prova válida. Comunicação bloqueada.");
      box.state.contacts = box.state.contacts.filter((c) => c.name !== device.name).concat(device);
      await box.save();
      select(device);
      await sync();
    });
  };
  get("remove").onclick = async () => {
    const sure = await ask({
      title: "Apagar a conversa local?",
      text: "As mensagens somem só deste navegador. Não há como recuperá-las.",
      action: "Apagar",
      danger: true,
    });
    if (!sure) return;
    modal.close();
    queue(async () => {
      box.state.messages = box.state.messages.filter((m) => m.peer !== device.name);
      await box.save();
      render();
    });
  };
  modal.showModal();
  modal.scrollTop = 0;
}
get("close").onclick = () => modal.close();
const reporting = get<HTMLDialogElement>("reporting");
get("cancelReport").onclick = () => reporting.close();
function openReport(device: Identity) {
  const f = form("report");
  f.reset();
  const recent = box.state.messages
    .filter((m) => m.peer === device.name && m.status === "Recebida")
    .slice(-10)
    .reverse();
  const list = get("excerpts").querySelector("div") as HTMLElement;
  list.replaceChildren(
    ...recent.map((m) => {
      const label = document.createElement("label"),
        input = document.createElement("input"),
        text = document.createElement("span");
      label.className = "check";
      input.type = "checkbox";
      input.name = "attach";
      input.value = m.id;
      text.textContent = m.text;
      label.append(input, text);
      return label;
    }),
  );
  get("excerpts").hidden = !recent.length;
  const boxes = [...list.querySelectorAll("input")];
  const category = f.querySelector("select") as HTMLSelectElement;
  const chosen = () =>
    recent
      .filter((m) => boxes.some((x) => x.checked && x.value === m.id))
      .reverse()
      .map((m) => m.text.slice(0, 1000));
  const note = () => String(new FormData(f).get("note") ?? "").trim();
  // A prévia usa os mesmos valores do envio. Só isto e o contato denunciado saem daqui.
  const preview = () => {
    const full = boxes.filter((x) => x.checked).length >= 3;
    for (const x of boxes) x.disabled = full && !x.checked;
    get("reportPreview").textContent = [
      `Contato: ${labelFor(device.name)}`,
      `Motivo: ${category.selectedOptions[0].text}`,
      `Descrição: ${note() || "nenhuma"}`,
      ...(chosen().length ? chosen().map((x) => `Mensagem: ${x}`) : ["Mensagens: nenhuma"]),
    ].join("\n");
  };
  f.oninput = preview;
  preview();
  f.onsubmit = (event) => {
    event.preventDefault();
    const data = {
      peer: device.name,
      category: category.value,
      note: note(),
      excerpts: chosen(),
    };
    reporting.close();
    modal.close();
    queue(async () => {
      await request("report", data);
      warn("Denúncia registrada para o operador desta instalação.", true);
    });
  };
  reporting.showModal();
}
const narrow = matchMedia("(max-width: 720px)");
// Em tela pequena a lista fica escondida. Os pedidos acompanham a tela aberta.
function placeRequests() {
  const chat = get("chat");
  const starting = narrow.matches && chat.classList.contains("active") && !get("empty").hidden;
  if (starting) get("empty").querySelector(".bar")?.after(get("requests"));
  else get("contacts").before(get("requests"));
}
narrow.onchange = placeRequests;
function start(active = true) {
  get("conversation").hidden = true;
  get("empty").hidden = false;
  get("chat").classList.toggle("active", active);
  placeRequests();
}
function leaveStart() {
  get("chat").classList.remove("active");
  if (peer) {
    get("empty").hidden = true;
    get("conversation").hidden = false;
  }
  placeRequests();
}
get("add").onclick = () => {
  start();
  search.focus();
};
get("leaveStart").onclick = leaveStart;
submit("search", async ({ peer: value }) => {
  const input = value.trim();
  search.value = "";
  if (input.startsWith("r3.")) {
    get<HTMLDetailsElement>("independent").open = true;
    const code = get<HTMLInputElement>("joinCode");
    code.value = input;
    code.focus();
    throw Error("Este convite é de uma relação independente. Confira o pseudônimo e entre por lá.");
  }
  const invited = input.length === 43;
  const subject = invited ? input : input.replace(/^@/, "");
  const proof = await trust.solicit(invited ? "invite" : "username", subject);
  try {
    await request("introduce", {
      ...(invited ? { invite: subject } : { username: subject }),
      proof,
    });
  } catch (error) {
    await trust.dismiss(proof.id);
    throw error;
  }
  await refreshPeople();
  leaveStart();
  warn(
    invited
      ? "Solicitação enviada. Aguarde o aceite."
      : "Se este usuário existir e aceitar solicitações, receberá o pedido.",
    true,
  );
});
get("info").onclick = () =>
  queue(async () => {
    const r = peer && privately.get(peer.name);
    if (r) await showRelation(r);
    else if (peer) await verify(await lookup(peer.name));
  });
function select(device: Identity) {
  if (peer?.name !== device.name) {
    keepDraft();
    failed();
    peer = device;
    composer.value = drafts.get(device.name) ?? "";
    grow();
  }
  peer = device;
  search.value = "";
  get("chat").classList.add("active", "talking");
  get("peerName").textContent = labelFor(device.name);
  get("conversation").hidden = false;
  get("empty").hidden = true;
  placeRequests();
  markRead();
  render();
}
get("back").onclick = () => {
  get("chat").classList.remove("active");
  contacts();
};
function visible(name: string) {
  return (
    peer?.name === name &&
    !document.hidden &&
    !get("chat").hidden &&
    get("conversation").getClientRects().length > 0
  );
}
function markRead() {
  if (!peer || !visible(peer.name)) return;
  const current = peer.name;
  queue(async () => {
    const items = box.state.messages.filter((m) => m.peer === current && m.unread);
    if (!items.length) return;
    for (const m of items) m.unread = false;
    await box.save();
    contacts();
  });
}
document.addEventListener("visibilitychange", () => {
  if (token) markRead();
});
const clock = (time: number) =>
  new Date(time).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const day = (time: number) => new Date(time).toLocaleDateString("pt-BR");
const dayTitle = (time: number) =>
  day(time) === day(Date.now())
    ? "Hoje"
    : day(time) === day(Date.now() - 86400000)
      ? "Ontem"
      : new Date(time).toLocaleDateString("pt-BR", {
          day: "numeric",
          month: "long",
          year: "numeric",
        });
const filter = get<HTMLInputElement>("filter");
function contacts() {
  const list = get("contacts");
  list.replaceChildren();
  const latest = new Map<string, Message>();
  const counts = new Map<string, number>();
  for (const m of box.state.messages) {
    latest.set(m.peer, m);
    if (m.unread) counts.set(m.peer, (counts.get(m.peer) ?? 0) + 1);
  }
  const time = (name: string) => latest.get(name)?.time ?? 0;
  const everyone = box.state.contacts.concat(
    privately
      .all()
      .filter((r) => r.phase === "active" || r.phase === "closed")
      .map(asContact),
  );
  filter.hidden = everyone.length < 6;
  const wanted = filter.hidden ? "" : filter.value.toLowerCase();
  const matches = everyone
    .filter((c) => labelFor(c.name).toLowerCase().includes(wanted))
    .sort((a, b) => time(b.name) - time(a.name) || a.name.localeCompare(b.name));
  if (!matches.length) {
    const text = document.createElement("p");
    text.textContent = everyone.length
      ? "Nenhuma conversa com esse nome."
      : "Nenhuma conversa ainda. Comece com um convite.";
    list.append(text);
  }
  if (!everyone.length) {
    const begin = document.createElement("button");
    begin.type = "button";
    begin.className = "outline first";
    begin.textContent = "Nova conversa";
    begin.onclick = () => get("add").click();
    list.append(begin);
  }
  for (const c of matches) {
    const b = document.createElement("button");
    b.type = "button";
    const avatar = document.createElement("span");
    face(avatar, c.name);
    avatar.setAttribute("aria-hidden", "true");
    const detail = document.createElement("div");
    const preview = document.createElement("small"),
      stamp = document.createElement("small");
    const m = latest.get(c.name);
    preview.textContent = m ? (m.status === "Recebida" ? "" : "Você · ") + m.text : "Sem mensagens";
    stamp.textContent = m
      ? day(m.time) === day(Date.now())
        ? clock(m.time)
        : day(m.time).slice(0, 5)
      : "";
    const title = document.createElement("span");
    title.textContent = labelFor(c.name);
    if (independent(c.name)) {
      const type = document.createElement("small");
      type.textContent = "independente";
      title.append(" ", type);
    }
    detail.append(title, preview);
    if (counts.has(c.name)) {
      const dot = document.createElement("strong");
      dot.textContent = String(counts.get(c.name));
      dot.setAttribute("aria-label", `${dot.textContent} não lidas`);
      stamp.append(dot);
    }
    b.append(avatar, detail, stamp);
    b.onclick = () => {
      select(c);
      if (!narrow.matches) composer.focus();
    };
    if (c.name === peer?.name) b.setAttribute("aria-current", "page");
    list.append(b);
  }
}
filter.oninput = contacts;
const meaning = {
  Pendente: "Guardada neste navegador, sem confirmação do servidor.",
  Enviada: "Aceita pelo servidor. Não indica que chegou ao contato.",
  Entregue: "O servidor informou que o navegador do contato a recebeu. Não indica leitura.",
  Recebida: "Aberta neste navegador.",
};
const profileOf = (m: Message) =>
  m.mls
    ? "MLS experimental, 0xf00d"
    : m.relay
      ? "Relação independente, envelope v3"
      : m.proof
        ? "HPKE v1, um contexto por mensagem"
        : "Sem registro do perfil";
// Só apresenta o que foi guardado no envio ou na abertura. Nada é recalculado como se fosse prova.
async function inspect(m: Message) {
  const view = inspection(get("proof"), m.status, !m.relay);
  const { row, title } = view;
  row("Estado", `${m.status} · ${day(m.time)} às ${clock(m.time)}. ${meaning[m.status]}`);
  row("Perfil", profileOf(m));
  const current = known(m.peer);
  if (m.mls) {
    const p = m.mls;
    row(
      "Identidade",
      current && (await fingerprint(current)) === p.pin
        ? "Vínculo com o contato conferido."
        : "Identidade local divergente.",
    );
    row(
      "Integridade",
      m.status === "Recebida"
        ? "Assinatura e autenticação verificadas pelo cliente MLS."
        : "Cifrada e assinada aqui. Recibo do servidor não comprova leitura.",
    );
    view.in(1);
    const encoded = 4 * Math.ceil(p.binary / 3);
    view.add(
      anatomy(`Quadro transmitido, ${p.json} B`, [
        {
          name: "Quadro MLS",
          bytes: p.binary,
          kind: "violet",
          text: "Mensagem privada em formato binário. A assinatura e a tag ficam dentro dela.",
        },
        {
          name: "Base64",
          bytes: encoded - p.binary,
          kind: "tint",
          text: "Acréscimo da conversão para texto.",
        },
        {
          name: "JSON",
          bytes: p.json - encoded,
          text: "Campos e sintaxe do transporte, legíveis para o servidor.",
        },
      ]),
    );
    row(
      "Quadro MLS",
      `${p.binary} B binários · ${encoded} B em Base64 · ${p.json - encoded} B de campos e sintaxe JSON · total ${p.json} B sem HTTP. Assinatura e tag internas ao quadro.`,
    );
    row("Estado MLS", `Época ${p.epoch} · geração ${p.generation} · posição ${p.seq}`);
    row("Sessão", p.sid);
    row("Suíte", "X-Wing · HKDF-SHA512 · AES-256-GCM · Ed25519");
    row("Versões", `Aplicação ${p.app} · MLS 1.0 · envelope v2`);
  } else if (m.relay) {
    const p = m.relay;
    row(
      "Identidade do contato",
      privately.get(m.peer)?.pins.at(-1) === p.pin
        ? "Coincide com as chaves atuais desta relação."
        : "Chaves anteriores desta relação, renovadas com assinatura.",
    );
    row(
      "Integridade",
      m.status === "Recebida"
        ? "As duas assinaturas e a tag autenticada foram verificadas ao receber."
        : "Cifrada e assinada aqui. Não há recibo de entrega neste perfil.",
    );
    view.in(1);
    view.add(
      anatomy("Envelope v3", [
        {
          name: "X-Wing",
          bytes: encapsulation.both,
          kind: "violet",
          text: "Encapsulamento para a chave do contato nesta relação.",
        },
        {
          name: "Corpo",
          bytes: p.body,
          kind: "teal",
          text: "Conteúdo, duas assinaturas e preenchimento, com a tag. O tamanho é o mesmo para toda a classe.",
        },
      ]),
    );
    row(
      "Tamanho",
      `Corpo de ${p.body} B, igual ao de outras mensagens da mesma classe. Envelope de ${p.bytes} B.`,
    );
    if (p.position)
      row(
        "Posição",
        p.gap
          ? `${p.position} · fora da sequência esperada. Pode faltar mensagem.`
          : `${p.position} · na sequência esperada.`,
      );
    row("Suíte", "HPKE Base · X-Wing · HKDF-SHA-256 · AES-256-GCM · Ed25519 e ML-DSA-65");
    row("Versões", `Aplicação ${p.app} · envelope v3`);
  } else if (m.proof) {
    const p = m.proof;
    row(
      `Identidade de ${labelFor(m.peer)}`,
      current && p.peerHash === (await fingerprint(current))
        ? "Coincide com a identidade conferida localmente."
        : "Diferente da identidade local atual.",
    );
    row(
      "Integridade",
      p.direction === "opened"
        ? "Assinatura e tag autenticada verificadas ao receber."
        : "Cifrada e assinada aqui. Abertura remota não comprovada.",
    );
    view.in(1);
    const parts = composition(p);
    if (parts) {
      view.add(
        anatomy(`Material binário, ${parts.binary} B`, [
          {
            name: "X-Wing",
            bytes: parts.enc,
            kind: "violet",
            text: "Encapsulamento para a chave de quem recebe.",
          },
          {
            name: "Texto cifrado",
            bytes: parts.cipher,
            kind: "teal",
            text: "Tem o mesmo tamanho do texto em bytes.",
          },
          {
            name: "Tag",
            bytes: parts.tag,
            kind: "tint",
            text: "Autenticação. Qualquer alteração impede a abertura.",
          },
          {
            name: "Assinatura",
            bytes: parts.signatureBytes,
            kind: "violet",
            text: "Ed25519, sobre todo o envelope.",
          },
        ]),
      );
      const detail = el("details");
      detail.append(el("summary", "Composição em bytes"));
      const add = (name: string, count: number, total: number) => {
        const label = el("label", `${name} · ${count} B`);
        const meter = el("meter");
        meter.min = 0;
        meter.max = total;
        meter.value = count;
        label.append(meter);
        detail.append(label);
      };
      detail.append(el("strong", `Material binário · ${parts.binary} B`));
      add("Encapsulamento", parts.enc, parts.binary);
      add("Carga cifrada", parts.cipher, parts.binary);
      add("Tag AES-GCM", parts.tag, parts.binary);
      add("Assinatura", parts.signatureBytes, parts.binary);
      detail.append(el("strong", `Transporte JSON · ${p.bytes} B`));
      add("Campos binários em Base64", parts.base64, p.bytes);
      add("Metadados e sintaxe JSON", parts.metadata, p.bytes);
      detail.append(
        el(
          "p",
          `Base64 acrescenta ${parts.expansion} B aos três campos binários. As duas impressões já estão incluídas nos metadados. Sem HTTP.`,
        ),
      );
      view.add(detail);
    }
    row(
      "Envelope JSON",
      `${p.bytes} B · encapsulamento ${p.encBytes} B · corpo com tag ${p.bodyBytes} B`,
    );
    row(
      "Suíte do perfil v1",
      `HPKE Base · ${[p.kem, p.kdf, p.aead].map((id) => `0x${id.toString(16).padStart(4, "0")}`).join(" / ")}`,
    );
    row("Estabelecimento", p.kem === 0x647a ? "X-Wing · X25519 + ML-KEM-768" : `KEM ${p.kem}`);
    row(
      "Derivação e cifra",
      (p.kdf === 1 ? "HKDF-SHA-256" : `KDF ${p.kdf}`) +
        " · " +
        (p.aead === 2 ? "AES-256-GCM" : `AEAD ${p.aead}`),
    );
    row("Assinatura", p.signature);
    row(
      "Versões",
      `${p.app ? `Aplicação ${p.app}` : "Aplicação sem versão registrada"} · protocolo Entrelace v1 · envelope v${p.v}`,
    );
  } else {
    row(
      "Registro anterior à v0.2",
      "Sem evidências locais suficientes para reconstituir a validação.",
    );
    view.in(1);
    row("Estrutura", "Não registrada para esta mensagem.");
  }
  row("Identificador", m.id);
  view.in(0);
  view.add(copier(() => m.text, "Copiar texto"));
  view.in(2);
  title("Registro de identidades");
  if (m.checkpoint) {
    row("Inclusão", `Inclusão verificada · versão ${m.checkpoint.size} · ${m.checkpoint.root}`);
    row(
      "Continuidade",
      m.mls
        ? "Posição, referência local e controle de continuidade do servidor no processamento. A testemunha compartilha o servidor."
        : "Perfil sem estado MLS.",
    );
    row(
      "Limite",
      "Compare a raiz por outro canal. O primeiro registro pode apresentar uma visão isolada.",
    );
  } else row("Transparência", "Sem checkpoint registrado nesta mensagem.");
  title("Alcance da evidência");
  if (m.mls) {
    row("Especificação", "MLS prevê evolução por geração e época. A suíte é privada.");
    row("Interoperabilidade", "Verificada apenas no controle 0x0001. Esta mensagem usa 0xf00d.");
    row(
      "Observação",
      "Estado e mensagem gravados em conjunto. Modelo TLC restrito à fila de envio.",
    );
    row(
      "Limites",
      "Em ensaio, mensagem lida não reabriu com o estado posterior, e uma cópia perdeu acesso quando a parte exposta renovou. Atacante ativo não ensaiado. Confiança no cliente web e no servidor de continuidade.",
    );
  } else if (m.relay) {
    row(
      "O servidor armazena",
      "Digest da caixa, corpo cifrado e dia. Não armazena contas, remetente nem hora.",
    );
    row(
      "Limites",
      "Endereço de rede e horário continuam visíveis a quem controla o servidor. A chave de recepção só muda ao renovar. Sem forward secrecy por mensagem. Composição sem auditoria.",
    );
  } else {
    row("Sessão", "Contexto independente. Sem identificador persistente ou atualização de época.");
    row(
      "Sem ratchet",
      "Cada envio usa outro contexto. A chave receptora é estática. A assinatura é clássica. O recibo vem do servidor.",
    );
  }
  inspector.showModal();
  inspector.scrollTop = 0;
}
get("dismiss").onclick = () => inspector.close();
const composer = form("composer").querySelector("textarea") as HTMLTextAreaElement;
composer.onkeydown = (event) => {
  // Em telas de toque, Enter quebra a linha e o botão envia.
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  if (matchMedia("(pointer: coarse)").matches) return;
  event.preventDefault();
  form("composer").requestSubmit();
};
// Rascunhos ficam só na memória desta página. Nada é enviado enquanto a pessoa digita.
const drafts = new Map<string, string>();
const limit = 4096;
const sendButton = form("composer").querySelector("button") as HTMLButtonElement;
function keepDraft() {
  if (!peer) return;
  if (composer.value) drafts.set(peer.name, composer.value);
  else drafts.delete(peer.name);
}
function sentDraft(to: Identity, text: string) {
  if (drafts.get(to.name) === text) drafts.delete(to.name);
  if (peer?.name !== to.name || composer.value !== text) return;
  form("composer").reset();
  grow();
}
function failed(text = "") {
  get("sendError").textContent = text;
  get("sendError").hidden = !text;
}
function ready() {
  const size = bytes(composer.value).length;
  const count = get("composeCount");
  // O limite é em bytes. Letras acentuadas ocupam dois e emojis, quatro ou mais.
  count.hidden = size < limit * 0.9;
  count.textContent =
    size > limit
      ? `Texto longo demais. Passou ${size - limit} de ${limit} bytes.`
      : `Restam ${limit - size} bytes.`;
  count.classList.toggle("error", size > limit);
  sendButton.disabled =
    composer.disabled || !composer.value.trim() || size > limit || sendButton.ariaBusy === "true";
}
function grow() {
  if (!CSS.supports("field-sizing", "content")) {
    composer.style.height = "auto";
    composer.style.height = `${composer.scrollHeight}px`;
  }
  ready();
}
composer.oninput = () => {
  failed();
  grow();
};
const guidance = {
  legacy:
    "Cada envio usa uma chave nova, mas a chave de quem recebe é fixa. Se ela vazar, mensagens gravadas por terceiros podem ser lidas. O MLS experimental troca as chaves ao longo da conversa.",
  invited: "Seu contato propôs trocar para o MLS experimental. O envio volta depois do aceite.",
  waiting: "Proposta enviada. O envio será retomado quando o contato aceitar.",
  active:
    "As chaves avançam a cada mensagem. Renovar troca os segredos da sessão. Se alguém copiou este aparelho, é nele que a renovação precisa ser feita.",
  blocked:
    "O estado guardado aqui não combina com a sequência do servidor. Encerre para continuar.",
  closed: "Escolha como continuar antes de enviar.",
};
let shown = "";
// Em situação normal a proteção é um painel sobre a conversa e sai com Escape ou toque fora.
// Quando pede uma decisão, fica no fluxo e não some.
const protection = get<HTMLDetailsElement>("session");
const settle = () => {
  if (protection.dataset.tone === "calm") protection.open = false;
};
addEventListener("pointerdown", (e) => {
  const at = e.target as Element;
  if (protection.open && !protection.contains(at) && !at.closest("dialog")) settle();
});
protection.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || protection.dataset.tone !== "calm" || !protection.open) return;
  settle();
  protection.querySelector("summary")?.focus();
});
function describe(state: string, help: string, attention: boolean) {
  const panel = protection;
  get("sessionState").textContent = state;
  get("sessionLabel").hidden = get("sessionLabel").textContent === state;
  get("sessionHelp").textContent = help;
  panel.dataset.tone = attention ? "attention" : "calm";
  const key = `${peer?.name} ${attention}`;
  // Só abre ou fecha quando a situação muda. Depois disso vale a escolha da pessoa.
  if (key !== shown) panel.open = attention;
  shown = key;
}
function writable(allowed: boolean) {
  composer.disabled = !allowed;
  composer.placeholder = allowed ? "Escreva uma mensagem" : "Envio suspenso";
  ready();
}
function sessionBar() {
  if (!peer) return;
  const own = privately.get(peer.name);
  if (own) {
    const active = own.phase === "active";
    get("verificationStatus").textContent = active
      ? own.pins.length > 1
        ? "Chaves renovadas com assinatura anterior"
        : "Chaves exclusivas desta relação"
      : "Envio encerrado";
    get("sessionLabel").textContent = active
      ? "Independente · X-Wing e assinatura híbrida"
      : closedLabel(own);
    for (const id of ["activate", "renew", "finish", "legacy", "refresh"]) get(id).hidden = true;
    describe(
      active ? "Cifrada de ponta a ponta" : closedLabel(own),
      active
        ? "O servidor não registra este vínculo. As chaves podem ser renovadas no perfil do contato."
        : "O histórico continua neste navegador. Para voltar a conversar, crie outro convite.",
      !active,
    );
    writable(active);
    return;
  }
  const status = relation(peer.name)?.status;
  const unavailable = !trust.authorized(relation(peer.name));
  get("verificationStatus").textContent = unavailable
    ? "Envio suspenso"
    : "Identidade conferida localmente";
  const c = links.local(peer.name);
  const phase = c?.phase ?? "legacy";
  const labels = {
    legacy: "HPKE v1 · legado",
    invited: "Convite MLS experimental",
    waiting: "MLS · aguardando aceite",
    active: `MLS experimental · época ${c?.epoch}`,
    blocked: "MLS bloqueado · continuidade perdida",
    closed: "MLS encerrado · escolha o perfil",
  };
  // O nome técnico fica nos detalhes. O título diz o que está acontecendo.
  const situation = {
    legacy: "Cifrada de ponta a ponta",
    invited: "Seu contato propôs outra proteção",
    waiting: "Aguardando confirmação do contato",
    active: "Cifrada de ponta a ponta",
    blocked: "Envio bloqueado · a sessão perdeu a sequência",
    closed: "Sessão encerrada · escolha como continuar",
  };
  get("sessionLabel").textContent = c?.outbox ? "MLS · envio pendente" : labels[phase];
  get("activate").hidden = !!c?.outbox || !["legacy", "closed", "invited"].includes(phase);
  get("activate").textContent = phase === "invited" ? "Aceitar MLS" : "Ativar MLS";
  get("renew").hidden = phase !== "active" || !!c?.outbox;
  get("finish").hidden = phase === "legacy" || phase === "closed";
  get("legacy").hidden = phase !== "closed";
  get("refresh").hidden = phase === "legacy";
  writable(!unavailable && !c?.outbox && ["legacy", "active"].includes(phase));

  if (unavailable) {
    get("sessionLabel").textContent =
      status === "changed"
        ? "Identidade alterada · novo aceite necessário"
        : status === "unsigned"
          ? "Consentimento sem assinatura · solicite novamente"
          : status === "accepted"
            ? "Aceite sem prova verificada"
            : "Comunicação indisponível";
    for (const id of ["activate", "renew", "finish", "legacy", "refresh"]) get(id).hidden = true;
    describe(
      get("sessionLabel").textContent ?? "",
      "O histórico continua neste navegador. Para voltar a conversar, faça um novo pedido em Nova conversa.",
      true,
    );
    return;
  }
  const calm = phase === "legacy" || phase === "active";
  describe(
    c?.outbox ? "Envio aguardando confirmação do servidor" : situation[phase],
    c?.outbox
      ? "A mensagem está guardada neste navegador e já foi cifrada. Sincronizar repete o mesmo envio, sem duplicar."
      : guidance[phase],
    !calm || !!c?.outbox,
  );
}
function control(
  id: string,
  operation: (p: Identity) => Promise<void>,
  question?: (p: Identity) => Parameters<typeof ask>[0],
) {
  get(id).onclick = async () => {
    const p = peer;
    if (!p || (question && !(await ask(question(p))))) return;
    queue(async () => {
      if (peer !== p) return;
      warn();
      try {
        await operation(p);
      } finally {
        render();
      }
    });
  };
}
control(
  "activate",
  (p) => links.transmit(p, links.local(p.name)?.phase === "invited" ? "welcome" : "offer"),
  (p) => ({
    title: `Usar MLS experimental com ${labelFor(p.name)}?`,
    text: "As chaves passam a avançar a cada mensagem. O envio fica suspenso até as duas pessoas aceitarem. A suíte é privada e não tem certificação.",
    action: "Usar MLS",
  }),
);
control("renew", (p) => links.transmit(p, "commit"));
control("refresh", sync);
control(
  "finish",
  (p) => links.close(p.name),
  () => ({
    title: "Encerrar a sessão MLS?",
    text: "As chaves da sessão deixam de valer e entregas pendentes são descartadas. O histórico local permanece.",
    action: "Encerrar sessão",
    danger: true,
  }),
);
control(
  "legacy",
  (p) => links.legacy(p.name),
  () => ({
    title: "Voltar ao HPKE v1?",
    text: "As mensagens continuam cifradas, mas a chave de quem recebe volta a ser fixa. Se ela vazar, mensagens gravadas podem ser lidas.",
    action: "Usar HPKE v1",
  }),
);
function render() {
  sessionBar();
  pendingRelations(get("requests"));
  if (peer) {
    get("peerName").textContent = labelFor(peer.name);
    face(get("peerAvatar"), peer.name);
  }
  contacts();
  messages();
}
const log = get("messages");
// A lista rola e precisa receber foco pelo teclado.
log.tabIndex = 0;
const latest = get("latest");
const nearEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 70;
function toEnd() {
  log.scrollTop = log.scrollHeight;
  latest.hidden = true;
}
latest.onclick = () => {
  toEnd();
  log.focus({ preventScroll: true });
};
log.onscroll = () => {
  if (nearEnd()) latest.hidden = true;
};
function bubble(m: Message) {
  const p = document.createElement("p");
  const text = document.createElement("span");
  text.textContent = m.text;
  const details = document.createElement("button");
  details.type = "button";
  details.dataset.message = m.id;
  details.title = "Ver como esta mensagem foi protegida";
  // Uma gravação recusada troca os objetos do cofre. Por isso a busca é pelo identificador.
  details.onclick = () =>
    queue(async () => {
      const current = box.state.messages.find((x) => x.id === m.id && x.peer === m.peer);
      if (current) await inspect(current);
    });
  p.append(text, details);
  return p;
}
// Só acrescenta ou ajusta o que mudou. Recriar a lista perderia a seleção de texto e o foco, e
// faria leitores de tela repetirem a conversa.
function messages() {
  const name = peer?.name ?? "";
  const moved = log.dataset.peer !== name;
  if (moved) log.replaceChildren();
  log.dataset.peer = name;
  const stay = !moved && !nearEnd();
  const old = new Map([...log.children].map((x) => [(x as HTMLElement).dataset.key ?? "", x]));
  let place = log.firstElementChild;
  let arrived = 0;
  const put = (key: string, make: () => HTMLElement) => {
    let node = old.get(key) as HTMLElement | undefined;
    if (!node) {
      node = make();
      node.dataset.key = key;
    }
    old.delete(key);
    if (node === place) place = node.nextElementSibling;
    else log.insertBefore(node, place);
    return node;
  };
  let last: Message | undefined;
  for (const m of box.state.messages.filter((x) => x.peer === name)) {
    const out = m.status !== "Recebida";
    if (!last || day(m.time) !== day(last.time))
      put(`d${day(m.time)}`, () => document.createElement("time")).textContent = dayTitle(m.time);
    if (!old.has(m.id) && !out) arrived++;
    const p = put(m.id, () => bubble(m));
    p.classList.toggle("out", out);
    p.classList.toggle("waiting", m.status === "Pendente");
    p.classList.toggle(
      "joined",
      !!last &&
        day(last.time) === day(m.time) &&
        out === (last.status !== "Recebida") &&
        m.time - last.time < 180000,
    );
    const label = out ? `${clock(m.time)} · ${m.status}` : clock(m.time);
    const details = p.querySelector("button");
    if (details && details.textContent !== label) {
      const sign = { Pendente: "wait", Enviada: "sent", Entregue: "arrived" }[m.status as string];
      details.replaceChildren(label, ...(sign ? [icon(sign)] : []));
      details.dataset.state = m.status;
    }
    last = m;
  }
  if (!last)
    put("hint", () => {
      const hint = document.createElement("div");
      hint.className = "hint";
      hint.textContent =
        "Nenhuma mensagem ainda. Depois de enviar, toque no horário para ver como ela foi protegida.";
      return hint;
    });
  for (const x of old.values()) x.remove();
  if (!stay) toEnd();
  else if (arrived) {
    (latest.querySelector("span") as HTMLElement).textContent = "Novas mensagens";
    latest.hidden = false;
  }
}
submit("composer", async ({ text }) => {
  if (!peer) return;
  const to = peer;
  if (independent(to.name)) {
    try {
      await privately.send(to.name, text);
    } finally {
      const last = box.state.messages.at(-1);
      if (last?.peer === to.name && last.text === text) sentDraft(to, text);
      render();
    }
    return;
  }
  if (!trust.authorized(relation(to.name)))
    throw Error("É preciso obter consentimento antes de enviar.");
  const current = await lookup(to.name);
  if (!equal(current, to)) return verify(current);
  const channel = links.local(to.name);
  if (channel && channel.phase !== "legacy") {
    if (channel.phase !== "active" || channel.outbox)
      throw Error("Confira a sessão MLS antes de enviar.");
    try {
      await links.transmit(to, "message", text);
    } finally {
      if (
        box.state.messages.some(
          (m) =>
            m.mls?.sid === channel.sid &&
            m.mls.seq > channel.seq &&
            m.status !== "Recebida" &&
            m.text === text,
        )
      )
        sentDraft(to, text);
      render();
    }
    return;
  }
  await links.checkLegacy(to);
  const e = await seal(box.state.keys, to, text);
  try {
    await request("send", e);
  } catch (error) {
    throw Error(
      "Envio sem confirmação. O texto continua no campo. " +
        (error instanceof Error ? error.message : "Confira a conexão."),
    );
  }
  box.state.messages.push({
    id: e.id,
    peer: to.name,
    text,
    proof: evidence(e, "sent"),
    checkpoint: checkpoint(to.name),
    time: Date.now(),
    status: "Enviada",
  });
  sentDraft(to, text);
  try {
    await box.save();
  } catch {
    throw Error("Enviada ao servidor, mas o histórico local não foi salvo. Não reenvie.");
  }
  render();
});
async function sync() {
  if (!token) return;
  await refreshPeople();
  const { messages, receipts } = mailbox.parse(await request("inbox"));
  const state = box.state;
  let dirty = false;
  for (const m of state.messages)
    if (m.status === "Enviada" && receipts.includes(m.id)) {
      m.status = "Entregue";
      dirty = true;
    }
  const checked = new Map<string, Identity | null>();
  const acknowledgements = new Set<string>();
  for (const e of messages) {
    const pinned = known(e.from);
    if (pinned && !trust.authorized(relation(e.from))) continue;
    if (!pinned) {
      warn(`Mensagem pendente de ${labelFor(e.from)}. Busque o contato para verificar.`);
      continue;
    }
    if (!checked.has(e.from)) {
      try {
        checked.set(e.from, await lookup(e.from));
      } catch (error) {
        if (!token) throw error;
        checked.set(e.from, null);
      }
    }
    const active = checked.get(e.from);
    if (!active) {
      warn(
        `Não foi possível confirmar a identidade de ${labelFor(e.from)}. A mensagem continua na fila.`,
      );
      continue;
    }
    if (!equal(pinned, active)) {
      warn(`Identidade alterada. Verifique ${labelFor(e.from)} novamente.`);
      continue;
    }
    if (!repeated(state.seen, e)) {
      let text: string;
      try {
        text = await open(state.keys, pinned, e);
      } catch {
        warn("Envelope inválido recusado.");
        continue;
      }
      state.messages.push({
        id: e.id,
        peer: e.from,
        text,
        proof: evidence(e, "opened"),
        checkpoint: checkpoint(e.from),
        unread: !visible(e.from),
        time: Date.now(),
        status: "Recebida",
      });

      state.seen.push(`${e.sender}.${e.id}`);
      dirty = true;
    }
    acknowledgements.add(e.id);
  }
  if (dirty) {
    await box.save();
    render();
  }
  for (const id of acknowledgements) await request("ack", { id });
  await links.sync((name) => trust.authorized(relation(name)));
  await privately.sync();
}
let syncing = false;
let requested = false;
function scheduleSync() {
  if (syncing) {
    requested = true;
    return;
  }
  syncing = true;
  queue(sync).finally(() => {
    syncing = false;
    if (requested && token) {
      requested = false;
      scheduleSync();
    }
  });
}
function connect() {
  if (!token) return;
  const ws = new WebSocket(`ws://${location.host}/events`);
  socket = ws;
  ws.onopen = () => ws.send(token);
  ws.onmessage = () => {
    get("connection").textContent = "Conectado ao servidor";
    get("offline").hidden = true;
    get("connection").classList.add("online");
    scheduleSync();
  };
  ws.onclose = (event) => {
    if (!token) return;
    if (event.code === 4001) return lock();
    get("connection").textContent = "Reconectando…";
    get("offline").hidden = false;
    get("connection").classList.remove("online");
    setTimeout(connect, 2500);
  };
}
setInterval(() => {
  if (token && socket?.readyState === WebSocket.OPEN) scheduleSync();
}, 30000);
// O servidor só conta pedidos, e a sincronização automática os renova. Quem mede o uso é a página.
const idle = get<HTMLSelectElement>("idle");
idle.value = preference("idle") ?? "30";
if (!idle.value) idle.value = "30";
idle.onchange = () => preference("idle", idle.value);
let used = Date.now();
let warned = false;
function touch() {
  used = Date.now();
  if (warned) warn();
  warned = false;
}
for (const kind of ["pointerdown", "keydown", "wheel"])
  addEventListener(kind, touch, { passive: true, capture: true });
setInterval(() => {
  const minutes = Number(idle.value);
  if (!token || !minutes) return;
  const left = used + minutes * 60000 - Date.now();
  if (left <= 0) {
    fetch("/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: "{}",
      keepalive: true,
    }).catch(() => {});
    try {
      sessionStorage.setItem("ended", "1");
    } catch {}
    lock();
  } else if (left <= 60000 && !warned) {
    warned = true;
    warn(
      "Sem uso há algum tempo. A sessão será encerrada em 1 minuto. Toque ou digite para continuar.",
    );
  }
}, 5000);
try {
  if (sessionStorage.getItem("cleanupUnknown")) {
    sessionStorage.removeItem("cleanupUnknown");
    warn("Sem confirmação remota. O cofre local foi mantido.");
  } else if (sessionStorage.getItem("cleanupFailed")) {
    sessionStorage.removeItem("cleanupFailed");
    warn("A operação remota foi concluída, mas o cofre local pode permanecer neste navegador.");
  } else if (sessionStorage.getItem("ended")) {
    sessionStorage.removeItem("ended");
    warn("Sessão encerrada por falta de uso. Entre de novo para continuar.");
  }
} catch {}

// A lista de seções da conta acompanha a rolagem.
const rail = [...document.querySelectorAll<HTMLAnchorElement>(".rail a")];
const seen = new IntersectionObserver(
  (entries) => {
    const top = entries.find((x) => x.isIntersecting);
    if (!top) return;
    for (const link of rail)
      if (link.hash === `#${top.target.id}`) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
  },
  { rootMargin: "-20% 0px -70% 0px" },
);
for (const link of rail) seen.observe(get(link.hash.slice(1)));
