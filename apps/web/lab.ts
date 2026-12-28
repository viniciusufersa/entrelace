import { ask } from "./ask.ts";
import { script } from "./trusted.ts";
import { version } from "../../packages/version.ts";
import { recordTrial } from "../lab/records.ts";
import type { Series, Exercise } from "../lab/mls/conversation.ts";
import { metrics, csv, type run } from "../lab/experiment.ts";
import type { demonstration } from "../lab/synthetic.ts";
type Report = Awaited<ReturnType<typeof run>> & {
  app?: string;
  runtime: string;
  cores: number;
  versions: Record<string, string>;
};
type Demo = Awaited<ReturnType<typeof demonstration>>;
const number = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const get = (id: string) => document.getElementById(id) as HTMLElement;
const button = (id: string) => get(id) as HTMLButtonElement;
function el<T extends keyof HTMLElementTagNameMap>(tag: T, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function action(label: string, click: () => void) {
  const b = el("button", label);
  b.type = "button";
  b.onclick = click;
  return b;
}
function table(target: string, fields: string[], rows: (string | number)[][]) {
  const grid = el("table");
  const head = grid.createTHead().insertRow();
  for (const field of fields) {
    const cell = el("th", field);
    cell.scope = "col";
    head.append(cell);
  }
  const body = grid.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const [i, value] of row.entries()) {
      const cell = el(i ? "td" : "th", typeof value === "number" ? number(value) : value);
      if (!i) cell.setAttribute("scope", "row");
      line.append(cell);
    }
  }
  const frame = el("div");
  frame.className = "tableFrame";
  frame.tabIndex = 0;
  frame.setAttribute("role", "region");
  frame.setAttribute("aria-label", `Tabela por ${fields[0].toLowerCase()}`);
  frame.append(grid);
  get(target).replaceChildren(frame);
}
type Range = { name: string; lo: number; mid: number; hi: number; end: number };
// Marcas em 1, 2, 2,5 ou 5 vezes uma potência de dez, para o eixo ter valores legíveis.
export function ticks(max: number) {
  const raw = Math.max(max, 1e-4) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5].find((m) => m * power >= raw * 0.999) ?? 10) * power;
  const count = Math.ceil((max / step) * 0.999);
  return Array.from({ length: Math.max(count, 1) + 1 }, (_, i) => i * step);
}
const drawing = new WeakMap<HTMLElement, () => void>();
const resized = new ResizeObserver((entries) => {
  for (const { target } of entries) drawing.get(target as HTMLElement)?.();
});
// Sem distribuição, desenha barras desde o zero. Com distribuição, quartis, mediana e P95.
function plot(target: string, rows: Range[], unit: string, spread = false) {
  const root = get(target);
  const marks = ticks(Math.max(...rows.map((r) => r.end)));
  const max = marks[marks.length - 1];
  const ns = "http://www.w3.org/2000/svg";
  const charts = rows.map((r) => {
    const line = el("div");
    const caption = el("div");
    const text = `${number(r.mid)} ${unit}`;
    caption.append(el("strong", r.name), el("span", text));
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("aria-hidden", "true");
    const title = document.createElementNS(ns, "title");
    title.textContent = spread
      ? `${r.name} · mediana ${text} · P25 ${number(r.lo)} · P75 ${number(r.hi)} · P95 ${number(r.end)}`
      : `${r.name} · ${text}`;
    line.append(caption, svg);
    return { r, line, svg, title };
  });
  const axis = el("footer");
  axis.className = "scale";
  axis.append(...marks.map((v) => el("span", number(v))));
  root.replaceChildren(...charts.map((c) => c.line), axis);
  function render() {
    const width = root.clientWidth;
    if (!width) return;
    const x = (v: number) => (v / max) * width;
    for (const [i, mark] of Array.from(axis.children).entries())
      (mark as HTMLElement).style.left = `${x(marks[i])}px`;
    for (const { r, svg, title } of charts) {
      svg.replaceChildren(title);
      const shape = (tag: string, name: string, values: Record<string, number>) => {
        const item = document.createElementNS(ns, tag);
        item.setAttribute("class", name);
        for (const [key, value] of Object.entries(values)) item.setAttribute(key, String(value));
        svg.append(item);
      };
      // Área transparente para a dica aparecer em toda a linha.
      shape("rect", "hit", { x: 0, y: 0, width, height: 30, "fill-opacity": 0 });
      for (const v of marks) shape("line", "grid", { x1: x(v), x2: x(v), y1: 0, y2: 30 });
      if (!spread) {
        shape("rect", "bar", { x: 0, y: 7, width: Math.max(x(r.mid), 2), height: 16, rx: 3 });
        continue;
      }
      shape("line", "whisker", { x1: x(r.lo), x2: x(r.end), y1: 15, y2: 15 });
      const wide = Math.max(x(r.hi) - x(r.lo), 2);
      shape("rect", "box", { x: x(r.lo), y: 6, width: wide, height: 18, rx: 3 });
      shape("line", "whisker", { x1: x(r.end), x2: x(r.end), y1: 8, y2: 22 });
      shape("circle", "dot", { cx: x(r.mid), cy: 15, r: 6 });
    }
  }
  drawing.set(root, render);
  resized.observe(root);
  render();
}
function download(name: string, value: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([value], { type: name.endsWith("csv") ? "text/csv" : "application/json" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function show(data: Report) {
  get("results").hidden = false;
  get("before").hidden = true;
  const metric = get("metric") as HTMLSelectElement;
  function chart() {
    const stats = data.summary.map((s) => ({ name: s.algorithm, ...s.times[metric.value] }));
    plot(
      "bars",
      stats.map((r) => ({ name: r.name, lo: r.p25, mid: r.median, hi: r.p75, end: r.p95 })),
      "ms",
      true,
    );
    table(
      "statistics",
      ["Mecanismo", "P25", "P50", "P75", "P95", "IQR", "Zeros"],
      stats.map((r) => [r.name, r.p25, r.median, r.p75, r.p95, r.iqr, r.zeros]),
    );
  }
  metric.onchange = chart;
  chart();
  table(
    "sizes",
    ["Bytes", "Pública", "Privada¹", "Enc.", "Corpo", "Canal", "Extra"],
    data.summary.map((r) => [
      r.algorithm,
      r.publicBytes,
      r.secretBytes,
      r.encBytes,
      r.bodyBytes,
      r.wireBytes,
      r.wireBytes - data.payloadBytes,
    ]),
  );
  get("sizes").append(el("small", "¹ Serializada, inclusive quando representada por semente."));
  get("environment").replaceChildren(
    ...[
      ["Início", new Date(data.started).toLocaleString("pt-BR")],
      ["Navegador", data.runtime],
      ["Processadores lógicos", number(data.cores)],
      ["Método", data.method],
      ["Amostras", `${data.count} por mecanismo, após ${data.warmup} aquecimentos`],
      ["Mensagem", `${data.payloadBytes} B, em lotes de ${data.batch} nas medidas em lote`],
      ["Resolução do relógio", data.tickMs ? `${number(data.tickMs)} ms` : "Indisponível"],
      [
        "Bibliotecas",
        Object.entries(data.versions)
          .map(([name, v]) => `${name} ${v}`)
          .join(", "),
      ],
    ].flatMap(([name, value]) => [el("dt", name), el("dd", value)]),
  );
  get("cipher").textContent = data.examples[2].cipher;
  get("plain").textContent = data.examples[2].plain;
  button("json").onclick = () => download("entrelace.json", JSON.stringify(data, null, 2));
  button("csv").onclick = () => download("entrelace.csv", csv(data.rows));
}
const prefix = "entrelace.lab.v2.";
const removal = {
  title: "Excluir esta execução?",
  text: "Só este registro sai do navegador. Exporte antes se quiser guardar os dados.",
  action: "Excluir execução",
  danger: true,
};
function archive() {
  const root = get("runs");
  root.replaceChildren();
  try {
    const names = Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .sort()
      .reverse();
    if (
      !names.length &&
      !get("sessionRuns").children.length &&
      !get("recordHistory").children.length
    )
      root.append(el("p", "Nada por aqui ainda. Execute um experimento em Medições."));
    const newer = new Map<string, Report>();
    for (const key of names) {
      const entry = el("article");
      const remove = action("Excluir", async () => {
        if (await ask(removal)) {
          localStorage.removeItem(key);
          archive();
        }
      });
      try {
        const d: Report = JSON.parse(localStorage.getItem(key) ?? "");
        const group = JSON.stringify([
          d.runtime,
          d.cores,
          d.versions,
          d.count,
          d.warmup,
          d.payloadBytes,
          d.method,
        ]);
        const later = newer.get(group);
        if (later) {
          const changes = d.summary.map((r, i) => {
            const diff = later.summary[i].times.setupMs.median - r.times.setupMs.median;
            return `${r.algorithm} ${diff > 0 ? "+" : ""}${number(diff)} ms`;
          });
          const trend = el(
            "p",
            `Diferença até a próxima execução equivalente · ${changes.join(" / ")}`,
          );
          trend.className = "trend";
          entry.append(trend);
        }
        newer.set(group, d);
        const date = new Date(d.started).toLocaleString("pt-BR");
        const summary = d.summary
          .map((r) => `${r.algorithm} · ${number(r.times.setupMs.median)} ms`)
          .join("   /   ");
        entry.append(
          el("strong", `HPKE · ${d.app ?? "versão não registrada"} · ${date}`),
          el("small", `${d.count} amostras · ${d.warmup} aquecimentos · ${d.payloadBytes} B`),
          el("p", summary),
          action("Abrir resultados", () => {
            mode("bench");
            selectStudy(false);
            show(d);
            get("results").hidden = false;
            get("progress").textContent =
              `Histórico de ${date} · ${d.count} amostras · ${d.payloadBytes} B`;
          }),
        );
      } catch {
        entry.append(el("p", "Registro inválido."));
      }
      entry.append(remove);
      root.append(entry);
    }
  } catch {
    root.textContent = "O navegador bloqueou o histórico local.";
  }
}
export { mode as openLab };
function mode(id: string) {
  for (const b of document.querySelectorAll<HTMLButtonElement>("#modes button")) {
    const name = b.dataset.mode as string;
    b.setAttribute("aria-pressed", String(name === id));
    get(name).hidden = name !== id;
  }
  if (id === "archive") {
    recordHistory();
    sessionArchive();
    archive();
  }
}
function explore(d: Demo) {
  const steps = [
    [
      "Identidades",
      "Duas identidades descartáveis com chaves públicas X-Wing e Ed25519. Identificador da mensagem: " +
        d.id,
    ],
    [
      "Encapsulamento",
      "O emissor criou um contexto HPKE para a chave pública de destino. X-Wing produziu " +
        d.encBytes +
        " bytes de encapsulamento.",
    ],
    [
      "Derivação",
      "HKDF-SHA-256 no HPKE deriva a chave e o nonce base com o contexto do protocolo. Etapa interna sem medição isolada.",
    ],
    [
      "Cifra e assinatura",
      `AES-256-GCM gerou ${d.bodyBytes} bytes com a tag. Ed25519 assinou o envelope.`,
    ],
    [
      "Canal",
      "Transmissão simulada em memória. Envelope JSON de " +
        d.bytes +
        " bytes. Corpo em Base64: " +
        d.cipher,
    ],
    [
      "Recepção",
      "Assinatura verificada. O receptor desencapsulou, derivou o contexto e validou a tag. Texto recuperado: " +
        d.opened,
    ],
    [
      "Novo envio",
      d.independent && d.staticRecipient
        ? "O segundo encapsulamento diferiu do primeiro. A identidade receptora permaneceu igual. Não há ratchet."
        : "Resultado inesperado na comparação dos dois envios.",
    ],
  ];
  const list = get("steps");
  function select(index: number) {
    get("route").dataset.profile = "hpke";
    get("route").dataset.direction = "forward";
    get("route").hidden = false;
    get("route").dataset.stage = String(index);
    get("journey").textContent = [
      "Identidades",
      "X-Wing",
      "HKDF",
      "AES-GCM + assinatura",
      `${d.bytes} B em memória`,
      "Abertura validada",
      "Outro contexto",
    ][index];
    for (const [i, node] of Array.from(list.children).entries())
      node.setAttribute("aria-pressed", String(index === i));
    get("detail").replaceChildren(
      el("h3", steps[index][0]),
      el("p", steps[index][1]),
      action(index === steps.length - 1 ? "Reiniciar percurso" : "Próxima etapa", () =>
        select((index + 1) % steps.length),
      ),
    );
  }
  list.replaceChildren(
    ...steps.map(([label], i) => action(`${i + 1} · ${label}`, () => select(i))),
  );
  select(0);
}
function verdict(ok: boolean, text: string) {
  const node = el("span", ok ? text : "Inesperado");
  node.className = ok ? "verdict" : "verdict failed";
  return node;
}
function simulate(d: Demo) {
  const root = get("outcomes");
  root.replaceChildren();
  for (const [label, ok, description] of [
    ["Controle positivo", d.valid, "Assinatura válida e texto recuperado pelo destinatário."],
    [
      "Corpo alterado",
      !d.alteredAccepted,
      "A assinatura externa rejeitou a alteração antes da abertura.",
    ],
    [
      "Outra identidade",
      !d.replacementAccepted,
      "A impressão digital fixada não corresponde à segunda identidade.",
    ],
    [
      "Entrega repetida",
      d.duplicate,
      "O registro local reconheceu o mesmo remetente e identificador. A deduplicação depende do estado local.",
    ],
  ] as const) {
    const entry = el("article");
    entry.append(
      el("strong", label),
      verdict(ok, label === "Controle positivo" ? "Funcionou" : "Recusado"),
      el("p", ok ? description : "Resultado inesperado. Verifique o controle."),
    );
    root.append(entry);
  }
  root.append(
    el("h4", "O que passa pelo canal"),
    el("code", d.cipher),
    el(
      "p",
      "O servidor também observa remetente, destino, tamanho e horário. Se a chave receptora estática for comprometida no futuro, o histórico capturado pode ficar exposto. Esse risco é conceitual aqui, porque não simulamos a obtenção de chaves.",
    ),
  );
}
export function setupLab() {
  // Tabelas largas rolam na horizontal e precisam receber foco pelo teclado.
  for (const frame of document.querySelectorAll<HTMLElement>(".tableFrame")) frame.tabIndex = 0;
  for (const id of ["runRecords", "recordCheck", "recordTrace"])
    button(id).onclick = () => runRecords(id);
  const metric = get("metric") as HTMLSelectElement;
  for (const [key, label] of Object.entries(metrics)) metric.add(new Option(label, key));
  plot(
    "sizePlot",
    ["X25519", "ML-KEM-768", "X-Wing"].map((name, i) => {
      const v = [32, 1088, 1120][i];
      return { name, lo: 0, mid: v, hi: v, end: v };
    }),
    "B",
  );
  for (const b of document.querySelectorAll<HTMLButtonElement>("#modes button"))
    b.onclick = () => mode(b.dataset.mode as string);
  const status = get("progress");
  const study = get("study") as HTMLSelectElement;
  study.onchange = () => selectStudy(study.value === "sessions");
  function execute(kind: "bench" | "trace" | "simulate") {
    const worker = new Worker(script("/worker.js"), { type: "module" });
    const bench = kind === "bench";
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("#params input"));
    const config = Object.fromEntries(inputs.map((input) => [input.id, input.valueAsNumber]));
    function busy(value: boolean) {
      for (const item of document.querySelectorAll<HTMLButtonElement>("#modes button"))
        item.disabled = value;
      for (const id of ["run", "trace", "simulateRun"]) button(id).disabled = value;
      study.disabled = value;
      for (const input of inputs)
        input.disabled =
          value ||
          (study.value === "sessions"
            ? ["count", "warmup"].includes(input.id)
            : input.id === "length");
      button("sessionTrace").disabled = value;
      button("sessionCheck").disabled = value;
      button("stop").hidden = !value || !bench;
    }
    busy(true);
    if (bench) {
      get("before").hidden = false;
      get("results").hidden = true;
    }
    status.textContent = "Preparando chaves descartáveis…";
    function end(text: string) {
      worker.terminate();
      busy(false);
      status.textContent = text;
    }
    button("stop").onclick = () => end("Execução interrompida. Nenhum resultado parcial salvo.");
    worker.onerror = () => end("Falha no worker. Confira o suporte do navegador.");
    worker.onmessage = ({ data: r }) => {
      if (r.error) return end("Falha na validação. Esta execução não foi salva.");
      if (r.done) {
        status.textContent =
          "Medição em andamento · " +
          r.done +
          " de " +
          r.total +
          " operações, incluindo aquecimentos";
        return;
      }
      if (r.demo) {
        end("Sessão sintética encerrada. Chaves descartadas com o worker.");
        if (kind === "trace") explore(r.demo);
        else simulate(r.demo);
        return;
      }
      const data: Report = { ...r.data, app: version };
      end(
        data.count +
          " amostras por mecanismo · " +
          data.warmup +
          " aquecimentos · " +
          data.payloadBytes +
          " B",
      );
      show(data);
      try {
        localStorage.setItem(prefix + data.started, JSON.stringify(data));
        archive();
      } catch {
        status.textContent += " · Sem espaço local. Exporte o JSON antes de continuar.";
      }
    };
    worker.postMessage(bench ? config : { demo: true });
  }
  get("params").onsubmit = (e) => {
    e.preventDefault();
    if (study.value === "sessions") sessionWorker("bench");
    else execute("bench");
  };
  button("sessionTrace").onclick = () => sessionWorker("trace");
  button("sessionCheck").onclick = () => sessionWorker("check");
  button("trace").onclick = () => execute("trace");
  button("simulateRun").onclick = () => execute("simulate");
}
type SessionReport = Series & { runtime: string; cores: number; versions: Record<string, string> };
const sessionPrefix = "entrelace.lab.conversations.v3.";
function selectStudy(sessions: boolean) {
  (get("study") as HTMLSelectElement).value = sessions ? "sessions" : "kem";
  for (const id of ["count", "warmup", "length"]) {
    const input = get(id) as HTMLInputElement;
    input.disabled = id === "length" ? !sessions : sessions;
    if (input.parentElement) input.parentElement.hidden = input.disabled;
  }
  get("sessionBench").hidden = !sessions;
  get("before").hidden = sessions;
  get("results").hidden = true;
  get("progress").textContent = "";
}
function sessionResults(data: SessionReport, raw: string) {
  get("sessionResults").hidden = false;
  get("sessionDescription").textContent =
    `${data.count} mensagens de ${data.size} B · ${new Date(data.started).toLocaleString("pt-BR")}`;
  button("sessionJson").onclick = () => download("conversas.json", JSON.stringify(data, null, 2));
  button("sessionCsv").onclick = () => download("conversas.csv", raw);
  const rows = ["HPKE v1", "MLS Ed25519", "MLS ML-DSA-65"].map((name) => {
    const group = data.rows.filter((r) => r.name === name);
    const median = (f: (x: (typeof group)[number]) => number) =>
      group.map(f).sort((a, b) => a - b)[1];
    return {
      name,
      first: median((x) => x.firstBytes),
      mean: median((x) => x.meanBytes),
      total: median((x) => x.allBytes),
      extra: median((x) => x.extraBytes),
      init: median((x) => x.setupMs),
      one: median((x) => x.firstMs),
      next: median((x) => x.nextMs),
      renew: median((x) => x.renewMs),
      signature: median((x) => ("signature" in x ? x.signature.signatureBytes : 0)),
      pub: median((x) => ("signature" in x ? x.signature.publicBytes : 0)),
      sign: median((x) => ("signature" in x ? x.signature.signMs : 0)),
      verify: median((x) => ("signature" in x ? x.signature.verifyMs : 0)),
      state: median((x) => ("stateBytes" in x ? x.stateBytes : 0)),
    };
  });
  plot(
    "traffic",
    rows.map((r) => ({ name: r.name, lo: 0, mid: r.total, hi: r.total, end: r.total })),
    "B",
  );
  table(
    "volume",
    ["Perfil", "Início + 1ª", "Total", "Extra", "B/msg"],
    rows.map((r) => [r.name, r.first, r.total, r.extra, Math.round(r.mean)]),
  );
  table(
    "timing",
    ["Perfil", "Início", "1ª", "Demais¹", "Commit"],
    rows.map((r) => [r.name, r.init, r.one, r.next, r.renew || "—"]),
  );
  get("timing").append(
    el(
      "small",
      "¹ Mediana das médias por conversa. Tempos da primeira mensagem e demais não incluem estabelecimento ou Commit.",
    ),
  );
  table(
    "signatures",
    ["MLS", "Pública B", "Assin. B", "Assinar ms", "Verificar ms", "Estado B"],
    rows.slice(1).map((r) => [r.name, r.pub, r.signature, r.sign, r.verify, r.state]),
  );
}
function sessionArchive() {
  const list = get("sessionRuns");
  list.replaceChildren();
  try {
    for (const key of Object.keys(localStorage)
      .filter((x) => x.startsWith(sessionPrefix))
      .sort()
      .reverse()) {
      const item = el("article");
      try {
        const { result, raw }: { result: SessionReport; raw: string } = JSON.parse(
          localStorage.getItem(key) ?? "",
        );
        const totals = ["HPKE v1", "MLS Ed25519", "MLS ML-DSA-65"].map(
          (name) =>
            `${name} · ${number(
              result.rows
                .filter((r) => r.name === name)
                .map((r) => r.allBytes)
                .sort((a, b) => a - b)[1],
            )} B`,
        );
        item.append(
          el(
            "strong",
            `Conversas v${result.app} · ${new Date(result.started).toLocaleString("pt-BR")}`,
          ),
          el("small", `${result.count} mensagens × ${result.size} B · ${result.protocol}`),
          el("p", totals.join(" / ")),
          action("Comparar perfis", () => {
            mode("bench");
            selectStudy(true);
            sessionResults(result, raw);
          }),
        );
      } catch {
        item.append(el("p", "Registro de conversa inválido."));
      }
      item.append(
        action("Excluir", async () => {
          if (await ask(removal)) {
            localStorage.removeItem(key);
            sessionArchive();
          }
        }),
      );
      list.append(item);
    }
  } catch {
    list.textContent = "Histórico de conversas sintéticas indisponível.";
  }
}
function showTrace(d: Exercise) {
  const route = get("route");
  route.hidden = false;
  route.dataset.profile = "mls";
  const steps = [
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
      `Bia enviou um Commit de ${d.renewal} B. A época avançou para ${d.epoch} e Ana abriu a mensagem ${d.post}.`,
    ],
    [
      "Persistência",
      `Ensaio real em memória · dois estados codificados e restaurados, ${d.codec.stateBytes} B. No mensageiro, a reserva precede a cifra e o cofre guarda o quadro antes da transmissão. Esta etapa do mensageiro é ilustrativa aqui.`,
    ],
    [
      "Encerramento",
      "A execução terminou. Os buffers sinalizados pela biblioteca foram sobrescritos e o worker foi encerrado. Não há garantia de apagamento físico.",
    ],
  ];
  const list = get("steps");
  function select(i: number) {
    route.dataset.stage = String([0, 4, 1, 5, 5, 4, 1, 0][i]);
    route.dataset.direction = i === 5 ? "back" : "forward";
    get("journey").textContent = steps[i][0];
    for (const [j, b] of Array.from(list.children).entries())
      b.setAttribute("aria-pressed", String(j === i));
    get("detail").replaceChildren(
      el("h3", steps[i][0]),
      el("p", steps[i][1]),
      action(i === steps.length - 1 ? "Rever sessão" : "Próxima etapa", () =>
        select((i + 1) % steps.length),
      ),
    );
  }
  list.replaceChildren(...steps.map(([name], i) => action(`${i + 1} · ${name}`, () => select(i))));
  select(0);
}
function sessionWorker(kind: "bench" | "trace" | "check") {
  const worker = new Worker(script("/sessions-worker.js"), { type: "module" });
  const status = get("progress");
  const inputs = Array.from(
    document.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(
      "#modes button,#params input:enabled,#study,#trace,#sessionTrace,#sessionCheck,#simulateRun,#run",
    ),
  );
  inputs.forEach((x) => {
    x.disabled = true;
  });
  button("stop").hidden = kind !== "bench";
  if (kind === "bench") get("sessionResults").hidden = true;
  status.textContent = "Estabelecendo sessões descartáveis…";
  function end(text: string) {
    worker.terminate();
    inputs.forEach((x) => {
      x.disabled = false;
    });
    button("stop").hidden = true;
    status.textContent = text;
  }
  button("stop").onclick = () => end("Execução interrompida.");
  worker.onerror = () => end("Worker MLS indisponível.");
  worker.onmessage = ({ data: r }) => {
    if (r.error) return end("Falha na validação MLS. Nenhuma suíte alternativa foi usada.");
    if (r.done) {
      status.textContent = `Rodada ${r.done} de ${r.total} · inclui aquecimento`;
      return;
    }
    end("Ensaio encerrado · sem estado de sessão persistente.");
    if (r.demo) {
      const d: Exercise = r.demo;
      if (kind === "trace") showTrace(d);
      else
        get("sessionChecks").replaceChildren(
          el(
            "p",
            `Gerações em espera · ${d.retention.delayed.skipped} antes da entrega, ${d.retention.delivered.skipped} depois. Épocas anteriores mantidas após o Commit · ${d.retention.renewed.previousEpochs}. Não demonstra apagamento físico.`,
          ),
          el(
            "p",
            d.replayRejected ? "Repetição recusada pela biblioteca MLS." : "Repetição aceita.",
          ),
          el(
            "p",
            `Estado codificado e restaurado em memória · ${d.codec.stateBytes} B. Época ${d.original} → ${d.epoch}. Abertura posterior confirmada.`,
          ),
          el(
            "p",
            "Limite conceitual · um backup antigo pode reintroduzir gerações consumidas. A testemunha local não cobre reversão conjunta. Abertura após o Commit não comprova recuperação após comprometimento.",
          ),
        );
      return;
    }
    sessionResults(r.result, r.csv);
    try {
      localStorage.setItem(
        sessionPrefix + r.result.started,
        JSON.stringify({ result: r.result, raw: r.csv }),
      );
    } catch {
      status.textContent += " Sem espaço para salvar. Exporte os resultados.";
    }
  };
  worker.postMessage({
    demo: kind !== "bench",
    count: (get("length") as HTMLInputElement).valueAsNumber,
    size: (get("size") as HTMLInputElement).valueAsNumber,
  });
}
type Trial = Awaited<ReturnType<typeof recordTrial>>;
const recordPrefix = "entrelace.lab.records.";
function recordTable(result: Trial) {
  const median = (size: number, key: keyof Trial["rows"][number]) =>
    result.rows
      .filter((x) => x.size === size)
      .map((x) => x[key])
      .sort((a, b) => a - b)[2];
  table(
    "recordTable",
    ["Versões", "Gerar ms", "Verificar ms", "Inclusão B", "Consistência B", "Raiz + tamanho B"],
    [4, 16, 32].map((n) => [
      n,
      median(n, "make"),
      median(n, "verify"),
      median(n, "inclusion"),
      median(n, "consistency"),
      median(n, "checkpoint"),
    ]),
  );
  button("recordDownload").hidden = false;
  button("recordDownload").onclick = () =>
    download("registro.json", JSON.stringify(result, null, 2));
}
function recordHistory() {
  const root = get("recordHistory");
  root.replaceChildren();
  try {
    for (const key of Object.keys(localStorage)
      .filter((k) => k.startsWith(recordPrefix))
      .sort()
      .reverse()) {
      const data = JSON.parse(localStorage.getItem(key) ?? "null") as Trial;
      if (
        !Array.isArray(data?.rows) ||
        data.rows.length !== 15 ||
        data.rows.some((r) => !r || typeof r.size !== "number")
      )
        continue;
      const card = el("article");
      card.append(
        el("strong", `Provas · ${new Date(data.started).toLocaleString("pt-BR")}`),
        action("Reabrir provas", () => {
          mode("bench");
          (get("proofBench") as HTMLDetailsElement).open = true;
          recordTable(data);
          get("proofBench").scrollIntoView();
        }),
      );
      root.append(card);
    }
  } catch {
    root.textContent = "Histórico de provas indisponível.";
  }
}
async function runRecords(id: string) {
  const b = button(id);
  b.disabled = true;
  try {
    const r = await recordTrial();
    if (id === "runRecords") recordTable(r);
    if (id === "recordCheck") {
      const c = r.controls;
      const rows: [string, boolean][] = [
        ["Identidade substituída", c.identity],
        ["Inclusão alterada", c.inclusion],
        ["Consistência incompleta", c.consistency],
        ["Raízes divergentes", c.fork],
        ["Versão anterior", c.rollback],
        ["Amostra de 64 KiB alterada", r.artifactChanged],
      ];
      get("recordOutcome").replaceChildren(
        el(
          "p",
          "Duas visões cresceram a partir da mesma raiz. As duas passaram isoladamente. A comparação local simula testemunhas distintas.",
        ),
        ...rows.map(([label, ok]) => {
          const entry = el("article");
          entry.append(el("strong", label), verdict(ok, "Detectada"));
          return entry;
        }),
        el(
          "small",
          `Dois hashes SHA-256 · ${number(r.hashPairMs)} ms. Sem assinatura de release neste ensaio.`,
        ),
      );
    }
    if (id === "recordTrace") {
      const route = get("route");
      route.hidden = false;
      route.dataset.profile = "mls";
      route.dataset.direction = "forward";
      const steps = ["Três versões", "Inclusão", "Consistência", "Outra visão", "Comparação"];
      const texts = [
        `Raiz anterior · ${r.roots[0]}`,
        `A folha mais recente reconstruiu a raiz A · ${r.roots[1]}`,
        "A prova ligou as três primeiras versões à quarta.",
        `Uma segunda quarta versão também preservou o prefixo. Raiz B · ${r.roots[2]}`,
        r.controls.fork
          ? "Raízes diferentes na mesma versão. Interrompa a comunicação até conferir a origem."
          : "Divergência não identificada.",
      ];
      function choose(i: number) {
        route.dataset.stage = String(i);
        get("journey").textContent = steps[i];
        get("detail").replaceChildren(el("h3", steps[i]), el("p", texts[i]));
        for (const [j, node] of Array.from(get("steps").children).entries())
          node.setAttribute("aria-pressed", String(i === j));
      }
      get("steps").replaceChildren(...steps.map((s, i) => action(s, () => choose(i))));
      choose(0);
    }
    try {
      localStorage.setItem(recordPrefix + r.started, JSON.stringify(r));
    } catch {
      get("progress").textContent = "Não foi possível guardar o ensaio.";
    }
  } catch {
    get("progress").textContent = "Não foi possível validar o registro sintético.";
  } finally {
    b.disabled = false;
  }
}
