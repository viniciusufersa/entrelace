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
import { draw } from "./art.ts";
import { setupLab } from "./lab.ts";
const unnamed = "Pessoa sem pseudônimo";
function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
function icon(name: string) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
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
function queue(action: () => Promise<void>) {
  tasks = tasks.then(action).catch((error) => {
    if (modal.open) modal.close();
    warn(
      error instanceof Error && error.constructor === Error
        ? error.message
        : "Operação interrompida. Confira os dados e tente de novo.",
    );
  });
  return tasks;
}
function page(id: string) {
  if (id !== "chat") hideInvite();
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
function theme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  draw(dark);
}
let preferred = matchMedia("(prefers-color-scheme:dark)").matches;
try {
  if (localStorage.theme) preferred = localStorage.theme === "dark";
} catch {
  warn("Preferências locais indisponíveis.");
}
theme(preferred);
get("theme").onclick = () => {
  const dark = !document.documentElement.classList.contains("dark");
  theme(dark);
  try {
    localStorage.theme = dark ? "dark" : "light";
  } catch {
    warn("Tema aplicado somente nesta página.");
  }
};
setupLab();
for (const b of document.querySelectorAll<HTMLElement>("[data-page]"))
  b.onclick = () => page(b.dataset.page ?? "home");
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
  for (const field of form("access").querySelectorAll("input")) complain(field, "");
  get("aliasField").hidden = !creating;
  accessInput.readOnly = creating;
  accessInput.value = creating ? identifier("a") : "";
  get<HTMLInputElement>("recoveryInput").required = recover;
  passwordInput.autocomplete = login ? "current-password" : "new-password";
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
get("begin").onclick = () => (token ? page("chat") : auth("register"));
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
function submit(id: string, action: (data: Record<string, string>) => Promise<void>) {
  const f = form(id);
  f.onsubmit = (event) => {
    event.preventDefault();
    const button = f.querySelector<HTMLButtonElement>("button[type=submit]");
    if (!button || button.disabled) return;
    warn();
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
    queue(async () => {
      if ((id === "composer" && selected !== peer) || (id === "access" && selectedMode !== mode))
        throw Error("Seleção alterada. Confira os dados e tente novamente.");
      await action(data);
    }).finally(() => {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      // A tela de acesso troca o texto do botão quando muda de modo.
      if (id !== "access" || selectedMode === mode) button.replaceChildren(...label);
    });
  };
}
function lock() {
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
    async (p) => equal(p, await lookup(p.name)),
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
submit("revoke", async ({ password }) => {
  if (!confirm("Revogar o dispositivo e apagar os dados locais?")) return;
  await request("revoke", { password });
  try {
    await box.erase();
  } finally {
    lock();
  }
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
submit("erase", async ({ password }) => {
  if (!confirm("Excluir a conta do servidor e o cofre deste navegador? Não há como desfazer."))
    return;
  await request("erase", { password });
  try {
    await box.erase();
  } finally {
    lock();
  }
});
get("exportData").onclick = () =>
  queue(async () => {
    const data = JSON.stringify(await request("export"), null, 2);
    download(data, "entrelace-meus-dados.json");
  });
historyBox.onchange = () =>
  queue(async () => {
    if (!historyBox.checked && !confirm("Remover o histórico persistido deste navegador?")) {
      historyBox.checked = true;
      return;
    }
    box.state.history = historyBox.checked;
    try {
      await box.save();
    } catch (error) {
      historyBox.checked = box.state.history;
      throw error;
    }
  });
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
        () => {
          if (!confirm("Cancelar e apagar as chaves desta relação?")) return;
          queue(async () => {
            hideOffer();
            await privately.cancel(r.id);
          });
        },
      );
  }
}
function face(node: HTMLElement, name: string) {
  const label = labelFor(name);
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
async function showRelation(r: Relation, candidate?: Relation["candidates"][number]) {
  for (const id of ["recordBox", "reportBox", "trust", "decline", "block", "remove"])
    get(id).hidden = true;
  const active = r.phase === "active";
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
  get("rotate").hidden = !active || !!r.previous;
  get("endRelation").hidden = !active;
  get("block").hidden = !active;
  get("remove").hidden = !!candidate;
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
  const run = (question: string, action: () => Promise<void>) => () => {
    if (!confirm(question)) return;
    modal.close();
    queue(action);
  };
  get("rotate").onclick = run(
    "Gerar novas chaves e novo endereço para esta relação? O contato verificará a troca automaticamente.",
    () => privately.rotate(r.id),
  );
  get("endRelation").onclick = run(
    "Encerrar a relação, avisar o contato e apagar as chaves? O histórico local permanece.",
    () => privately.end(r.id, true),
  );
  get("block").onclick = run(
    "Bloquear sem avisar? O endereço desta relação deixa de existir e as chaves são apagadas.",
    () => privately.end(r.id, false),
  );
  get("remove").onclick = run("Apagar o histórico local desta conversa?", async () => {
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
  });
  modal.showModal();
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
  if (!get<HTMLDetailsElement>("independent").open) return;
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
  for (const id of ["rotate", "endRelation"]) get(id).hidden = true;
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
  get("decline").hidden = !incoming;
  get("block").hidden = !person;
  get("decline").onclick = () => {
    modal.close();
    queue(() => decide("decline"));
  };
  get("block").onclick = () => {
    if (
      !confirm(
        "Bloquear definitivamente este contato e encerrar a comunicação? O histórico local será mantido.",
      )
    )
      return;
    modal.close();
    queue(() => decide("block"));
  };
  get("warning").textContent = changed
    ? "A identidade mudou. Envio bloqueado até nova conferência."
    : old
      ? "Identidade conferida neste navegador."
      : "Compare os dois códigos pessoalmente ou por outro canal confiável.";
  get("contactSummary").textContent = old
    ? box.state.messages.filter((m) => m.peer === device.name).length +
      " mensagens nesta sessão e no histórico local."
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
  get("reportBox").hidden = !person;
  form("report").reset();
  form("report").onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(form("report"));
    const excerpts = data.get("attach")
      ? box.state.messages
          .filter((m) => m.peer === device.name && m.status === "Recebida")
          .slice(-3)
          .map((m) => m.text.slice(0, 1000))
      : [];
    if (excerpts.length && !confirm("O operador poderá ler as mensagens anexadas. Continuar?"))
      return;
    modal.close();
    queue(async () => {
      await request("report", {
        peer: device.name,
        category: data.get("category"),
        note: data.get("note"),
        excerpts,
      });
      warn("Denúncia registrada para o operador desta instalação.", true);
    });
  };
  get("remove").hidden = !old;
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
  get("remove").onclick = () => {
    if (!confirm("Apagar o histórico local desta conversa?")) return;
    modal.close();
    queue(async () => {
      box.state.messages = box.state.messages.filter((m) => m.peer !== device.name);
      await box.save();
      render();
    });
  };
  modal.showModal();
}
get("close").onclick = () => modal.close();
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
  if (peer?.name !== device.name) form("composer").reset();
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
async function inspect(m: Message) {
  const root = get("proof");
  root.replaceChildren();
  const group = (title: string) => {
    const h = document.createElement("h3");
    h.textContent = title;
    root.append(h);
  };
  const row = (name: string, value: string) => {
    const dt = document.createElement("strong"),
      dd = document.createElement("div");
    dt.textContent = name;
    dd.textContent = value;
    root.append(dt, dd);
  };
  group("Mensagem");
  row("Identificador", m.id);
  row("Estado", `${m.status} · ${day(m.time)} às ${clock(m.time)}`);
  if (m.checkpoint) {
    row(
      "Registro de identidade",
      `Inclusão verificada · versão ${m.checkpoint.size} · ${m.checkpoint.root}`,
    );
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
  if (m.mls) {
    const p = m.mls;
    group("MLS experimental · 0xf00d");
    row("Versões", `Aplicação ${p.app} · MLS 1.0 · envelope v2`);
    row("Sessão", p.sid);
    row("Estado MLS", `Época ${p.epoch} · geração ${p.generation} · posição ${p.seq}`);
    row("Perfil", "X-Wing · HKDF-SHA512 · AES-256-GCM · Ed25519");
    const current = known(m.peer);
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
    const encoded = 4 * Math.ceil(p.binary / 3);
    row(
      "Quadro MLS",
      `${p.binary} B binários · ${encoded} B em Base64 · ${p.json - encoded} B de campos e sintaxe JSON · total ${p.json} B sem HTTP. Assinatura e tag internas ao quadro.`,
    );
    group("Alcance da evidência");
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
    inspector.showModal();
    return;
  }
  if (m.relay) {
    const p = m.relay;
    const r = privately.get(m.peer);
    group("Relação independente · envelope v3");
    row("Versões", `Aplicação ${p.app} · envelope v3`);
    row("Perfil", "HPKE Base · X-Wing · HKDF-SHA-256 · AES-256-GCM · Ed25519 e ML-DSA-65");
    row(
      "Integridade",
      m.status === "Recebida"
        ? "As duas assinaturas e a tag autenticada foram verificadas ao receber."
        : "Cifrada e assinada aqui. Não há recibo de entrega neste perfil.",
    );
    row(
      "Identidade do contato",
      r?.pins.at(-1) === p.pin
        ? "Coincide com as chaves atuais desta relação."
        : "Chaves anteriores desta relação, renovadas com assinatura.",
    );
    if (p.position)
      row(
        "Posição",
        p.gap
          ? `${p.position} · fora da sequência esperada. Pode faltar mensagem.`
          : `${p.position} · na sequência esperada.`,
      );
    row(
      "Tamanho",
      `Corpo de ${p.body} B, igual ao de outras mensagens da mesma classe. Envelope de ${p.bytes} B.`,
    );
    group("Alcance da evidência");
    row(
      "O servidor armazena",
      "Digest da caixa, corpo cifrado e dia. Não armazena contas, remetente nem hora.",
    );
    row(
      "Limites",
      "Endereço de rede e horário continuam visíveis a quem controla o servidor. A chave de recepção só muda ao renovar. Sem forward secrecy por mensagem. Composição sem auditoria.",
    );
    inspector.showModal();
    return;
  }
  const p = m.proof;
  if (!p)
    row(
      "Registro anterior à v0.2",
      "Sem evidências locais suficientes para reconstituir a validação.",
    );
  else {
    const contact = known(m.peer);
    const matches = contact && p.peerHash === (await fingerprint(contact));
    row(
      "Integridade",
      p.direction === "opened"
        ? "Assinatura e tag autenticada verificadas ao receber."
        : "Cifrada e assinada aqui. Abertura remota não comprovada.",
    );
    row(
      "Envelope JSON",
      `${p.bytes} B · encapsulamento ${p.encBytes} B · corpo com tag ${p.bodyBytes} B`,
    );
    const parts = composition(p);
    if (parts) {
      const detail = document.createElement("details");
      const title = document.createElement("summary");
      title.textContent = "Composição em bytes";
      detail.append(title);
      const add = (name: string, count: number, total: number) => {
        const label = document.createElement("label");
        label.textContent = `${name} · ${count} B`;
        const meter = document.createElement("meter");
        meter.min = 0;
        meter.max = total;
        meter.value = count;
        label.append(meter);
        detail.append(label);
      };
      const heading = (s: string) => {
        const h = document.createElement("strong");
        h.textContent = s;
        detail.append(h);
      };
      heading(`Material binário · ${parts.binary} B`);
      add("Encapsulamento", parts.enc, parts.binary);
      add("Carga cifrada", parts.cipher, parts.binary);
      add("Tag AES-GCM", parts.tag, parts.binary);
      add("Assinatura", parts.signatureBytes, parts.binary);
      heading(`Transporte JSON · ${p.bytes} B`);
      add("Campos binários em Base64", parts.base64, p.bytes);
      add("Metadados e sintaxe JSON", parts.metadata, p.bytes);
      const note = document.createElement("p");
      note.textContent = `Base64 acrescenta ${parts.expansion} B aos três campos binários. As duas impressões já estão incluídas nos metadados. Sem HTTP.`;
      detail.append(note);
      root.append(detail);
    }
    group("Contexto deste envio");
    row(
      `Identidade de ${labelFor(m.peer)}`,
      matches
        ? "Coincide com a identidade conferida localmente."
        : "Diferente da identidade local atual.",
    );
    row(
      "Versões",
      `${p.app ? `Aplicação ${p.app}` : "Aplicação sem versão registrada"} · protocolo Entrelace v1 · envelope v${p.v}`,
    );
    row(
      "Suíte do perfil v1",
      `HPKE Base · ${[p.kem, p.kdf, p.aead].map((id) => `0x${id.toString(16).padStart(4, "0")}`).join(" / ")}`,
    );
    row("Sessão", "Contexto independente. Sem identificador persistente ou atualização de época.");
    row("Estabelecimento", p.kem === 0x647a ? "X-Wing · X25519 + ML-KEM-768" : `KEM ${p.kem}`);
    row(
      "Derivação e cifra",
      (p.kdf === 1 ? "HKDF-SHA-256" : `KDF ${p.kdf}`) +
        " · " +
        (p.aead === 2 ? "AES-256-GCM" : `AEAD ${p.aead}`),
    );
    row("Assinatura", p.signature);
    group("Limites da arquitetura");
    row(
      "Sem ratchet",
      "Cada envio usa outro contexto. A chave receptora é estática. A assinatura é clássica. O recibo vem do servidor.",
    );
  }
  inspector.showModal();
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
const guidance = {
  legacy:
    "Cada envio usa uma chave nova, mas a chave de quem recebe é fixa. Se ela vazar, mensagens gravadas por terceiros podem ser lidas. O MLS experimental troca as chaves ao longo da conversa.",
  invited: "Seu contato propôs trocar para o MLS experimental. O envio volta depois do aceite.",
  waiting: "Proposta enviada. O envio volta quando o contato aceitar o MLS.",
  active:
    "As chaves avançam a cada mensagem. Renovar troca os segredos da sessão. Se alguém copiou este aparelho, é nele que a renovação precisa ser feita.",
  blocked:
    "O estado guardado aqui não combina com a sequência do servidor. Encerre para continuar.",
  closed: "Escolha como continuar antes de enviar.",
};
let shown = "";
function describe(state: string, help: string, attention: boolean) {
  const panel = get<HTMLDetailsElement>("session");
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
  composer.placeholder = allowed ? "Escreva uma mensagem" : "Envio indisponível agora";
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
      active ? "Cifrada de ponta a ponta · relação independente" : closedLabel(own),
      active
        ? "O servidor não registra este vínculo. As chaves podem ser renovadas em Ver identidade."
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
    c?.outbox
      ? "Envio aguardando confirmação do servidor"
      : calm
        ? `Cifrada de ponta a ponta${phase === "active" ? " · MLS experimental" : ""}`
        : labels[phase],
    guidance[phase],
    !calm,
  );
}
function control(id: string, operation: (p: Identity) => Promise<void>) {
  get(id).onclick = () => {
    const p = peer;
    if (!p) return;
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
control("activate", async (p) => {
  const invited = links.local(p.name)?.phase === "invited";
  if (
    confirm(
      `Usar MLS experimental com ${labelFor(p.name)}? Suíte privada, sem certificação. Use apenas dados fictícios.`,
    )
  )
    await links.transmit(p, invited ? "welcome" : "offer");
});
control("renew", (p) => links.transmit(p, "commit"));
control("refresh", sync);
control("finish", async (p) => {
  if (
    confirm(
      "Encerrar MLS? Isso invalida a sessão e descarta entregas pendentes. O histórico local permanece.",
    )
  )
    await links.close(p.name);
});
control("legacy", async (p) => {
  if (confirm("Voltar ao HPKE v1 legado, sem evolução de chaves?")) await links.legacy(p.name);
});
function render() {
  sessionBar();
  pendingRelations(get("requests"));
  if (peer) {
    get("peerName").textContent = labelFor(peer.name);
    face(get("peerAvatar"), peer.name);
  }
  contacts();
  const log = get("messages");
  const atEnd =
    log.scrollHeight - log.scrollTop - log.clientHeight < 70 || log.dataset.peer !== peer?.name;
  log.dataset.peer = peer?.name ?? "";
  const focused =
    document.activeElement instanceof HTMLElement
      ? document.activeElement.dataset.message
      : undefined;
  log.replaceChildren();
  let last: Message | undefined;
  for (const m of box.state.messages.filter((x) => x.peer === peer?.name)) {
    const out = m.status !== "Recebida";
    if (!last || day(m.time) !== day(last.time)) {
      const date = document.createElement("time");
      date.textContent = dayTitle(m.time);
      log.append(date);
    }
    const p = document.createElement("p");
    const inspectButton = document.createElement("button");
    inspectButton.type = "button";
    inspectButton.dataset.message = m.id;
    inspectButton.title = "Inspecionar proteção da mensagem";
    inspectButton.onclick = () => queue(() => inspect(m));
    inspectButton.textContent = m.text;
    const small = document.createElement("small");
    small.textContent = out ? `${clock(m.time)} · ${m.status}` : clock(m.time);
    inspectButton.append(small);
    p.append(inspectButton);
    if (out) p.className = "out";
    if (
      last &&
      day(last.time) === day(m.time) &&
      out === (last.status !== "Recebida") &&
      m.time - last.time < 180000
    )
      p.classList.add("joined");
    log.append(p);
    if (focused === m.id) inspectButton.focus({ preventScroll: true });
    last = m;
  }
  if (!last) {
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent =
      "Tudo pronto. Depois de enviar, clique em uma mensagem para ver como ela foi protegida.";
    log.append(hint);
  }
  if (atEnd) log.scrollTop = log.scrollHeight;
}
submit("composer", async ({ text }) => {
  if (!peer) return;
  const to = peer;
  if (independent(to.name)) {
    try {
      await privately.send(to.name, text);
    } finally {
      const last = box.state.messages.at(-1);
      if (peer === to && last?.peer === to.name && last.text === text) form("composer").reset();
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
        peer === to &&
        composer.value === text &&
        box.state.messages.some(
          (m) =>
            m.mls?.sid === channel.sid &&
            m.mls.seq > channel.seq &&
            m.status !== "Recebida" &&
            m.text === text,
        )
      )
        form("composer").reset();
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
  if (peer === to && composer.value === text) form("composer").reset();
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
function connect() {
  if (!token) return;
  const ws = new WebSocket(`ws://${location.host}/events`);
  socket = ws;
  ws.onopen = () => ws.send(token);
  ws.onmessage = () => {
    get("connection").textContent = "Conectado";
    get("connection").classList.add("online");
    queue(sync);
  };
  ws.onclose = (event) => {
    if (!token) return;
    if (event.code === 4001) return lock();
    get("connection").textContent = "Reconectando…";
    get("connection").classList.remove("online");
    setTimeout(connect, 2500);
  };
}
setInterval(() => {
  if (token && socket?.readyState === WebSocket.OPEN) queue(sync);
}, 30000);
