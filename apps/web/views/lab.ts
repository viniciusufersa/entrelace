import { ask } from "../ui/ask.ts";
import { tabs } from "../ui/choices.ts";
import { action, el, find, group, number, press, shape } from "../ui/dom.ts";
import { glyph, type Glyph } from "../drawing/glyphs.ts";
import { script } from "../trusted.ts";
import { version } from "../../../packages/version.ts";
import { recordTrial } from "../../lab/records.ts";
import type { Series, Exercise } from "../../lab/mls/conversation.ts";
import { metrics, csv, type run } from "../../lab/experiment.ts";
import type { demonstration } from "../../lab/synthetic.ts";
import { pipeline, properties } from "./concepts.ts";
import { evidence } from "./evidence.ts";
import { exposure } from "./exposure.ts";
import { encapsulation, hybrid } from "./kem.ts";
import { comparison } from "./prints.ts";
import { showEnvelope, showRegistry, showRelation, showSession } from "./protocols.ts";
import { visibility } from "./visibility.ts";
import { setupResearch } from "./research.ts";
type Report = Awaited<ReturnType<typeof run>> & {
  app?: string;
  runtime: string;
  cores: number;
  versions: Record<string, string>;
};
type Demo = Awaited<ReturnType<typeof demonstration>>;
const get = (id: string) => document.getElementById(id) as HTMLElement;
const button = (id: string) => get(id) as HTMLButtonElement;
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
type Range = {
  name: string;
  lo: number;
  mid: number;
  hi: number;
  end: number;
  samples?: number[];
};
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
// Sem distribuição, desenha barras desde o zero. Com distribuição, quartis, mediana, P95 e amostras.
function plot(
  target: string,
  rows: Range[],
  unit: string,
  spread = false,
  choose?: (name: string) => void,
) {
  const root = get(target);
  const marks = ticks(Math.max(...rows.map((r) => r.end)));
  const max = marks[marks.length - 1];
  const charts = rows.map((r) => {
    const svg = shape("svg", { "aria-hidden": "true", class: spread ? "tall" : "" });
    const name = choose ? action(r.name, () => choose(r.name)) : el("strong", r.name);
    if (choose) name.setAttribute("aria-pressed", "false");
    const tip = group("p", "tip");
    tip.hidden = true;
    tip.setAttribute("aria-hidden", "true");
    const value = group("span", "", el("b", number(r.mid)), ` ${unit}`);
    const line = group("div", "", group("div", "", name, value), svg, tip);
    if (spread) inspectRow(line, svg, tip, r, unit);
    return { r, svg, line };
  });
  const axis = el("footer", "", "scale");
  axis.append(...marks.map((v) => el("span", number(v))));
  root.replaceChildren(...charts.map((c) => c.line), axis);
  function render() {
    const width = root.clientWidth;
    if (!width) return;
    const x = (v: number) => (v / max) * width;
    const tall = spread ? 46 : 30;
    for (const [i, mark] of Array.from(axis.children).entries())
      (mark as HTMLElement).style.left = `${x(marks[i])}px`;
    for (const { r, svg } of charts) {
      const add = (tag: string, name: string, values: Record<string, number>) =>
        svg.append(shape(tag, { class: name, ...values }));
      svg.replaceChildren();
      // Área transparente para o ponteiro ser lido em toda a linha.
      add("rect", "hit", { x: 0, y: 0, width, height: tall, "fill-opacity": 0 });
      for (const v of marks)
        add("line", v ? "grid" : "grid zero", { x1: x(v), x2: x(v), y1: 0, y2: tall });
      if (!spread) {
        add("rect", "rail", { x: 0, y: 10, width, height: 10, rx: 2 });
        add("rect", "bar", { x: 0, y: 10, width: Math.max(x(r.mid), 2), height: 10, rx: 2 });
        continue;
      }
      add("line", "whisker", { x1: x(r.lo), x2: x(r.end), y1: 15, y2: 15 });
      const wide = Math.max(x(r.hi) - x(r.lo), 2);
      add("rect", "box", { x: x(r.lo), y: 8, width: wide, height: 14, rx: 3 });
      add("line", "whisker", { x1: x(r.end), x2: x(r.end), y1: 10, y2: 20 });
      add("line", "median", { x1: x(r.mid), x2: x(r.mid), y1: 5, y2: 25 });
      // A altura só separa pontos vizinhos. A posição horizontal é a medida.
      for (const [i, v] of (r.samples ?? []).entries())
        if (v <= max)
          add("circle", "speck", {
            cx: x(v),
            cy: 31 + ((i * 5) % 12),
            r: 2,
            "data-value": v,
            "data-order": i + 1,
          });
    }
  }
  drawing.set(root, render);
  resized.observe(root);
  render();
}
// Ao passar o ponteiro, mostra a amostra medida mais próxima. Nada é interpolado.
function inspectRow(line: HTMLElement, svg: SVGElement, tip: HTMLElement, r: Range, unit: string) {
  svg.onpointermove = (event) => {
    const specks = [...svg.querySelectorAll<SVGElement>(".speck")];
    if (!specks.length) return;
    const left = svg.getBoundingClientRect().left;
    const at = (x: SVGElement) => Number(x.getAttribute("cx"));
    const near = specks.reduce((a, b) =>
      Math.abs(at(b) + left - event.clientX) < Math.abs(at(a) + left - event.clientX) ? b : a,
    );
    for (const x of specks) x.classList.toggle("near", x === near);
    tip.replaceChildren(
      el("b", `${number(Number(near.dataset.value))} ${unit}`),
      ` amostra ${near.dataset.order} de ${r.samples?.length}`,
    );
    tip.hidden = false;
    const edge = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(at(near), edge), line.clientWidth - edge)}px`;
  };
  svg.onpointerleave = () => {
    tip.hidden = true;
    for (const x of svg.querySelectorAll(".near")) x.classList.remove("near");
  };
}
function running(done = 0, total = 0) {
  const bar = get("done") as HTMLProgressElement;
  bar.hidden = !total;
  bar.max = total || 1;
  bar.value = done;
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
  let selected = "";
  function chart() {
    const stats = data.summary.map((s) => ({ name: s.algorithm, ...s.times[metric.value] }));
    // Só entram amostras gravadas na própria execução. Registros antigos podem não trazer todas.
    const samples = (name: string) =>
      data.rows
        .filter((row) => row.algorithm === name)
        .map((row) => Number((row as unknown as Record<string, unknown>)[metric.value]))
        .filter(Number.isFinite);
    const top = Math.max(...ticks(Math.max(...stats.map((r) => r.p95))));
    // Gráfico, tabela e leitura mostram sempre o mesmo mecanismo.
    const choose = (name: string) => {
      selected = selected === name ? "" : name;
      mark();
    };
    const mark = () => {
      press(document.querySelectorAll("#bars button"), (b) => b.textContent === selected);
      for (const row of document.querySelectorAll("#statistics tbody tr"))
        row.classList.toggle("on", row.firstElementChild?.textContent === selected);
      const r = stats.find((x) => x.name === selected);
      const above = r ? samples(r.name).filter((v) => v > top).length : 0;
      get("reading").textContent = r
        ? `${r.name}: mediana ${number(r.median)} ms, metade central de ${number(r.p25)} a ${number(r.p75)} ms, P95 ${number(r.p95)} ms.${above ? ` ${above} ${above === 1 ? "amostra fica" : "amostras ficam"} acima da escala.` : ""}`
        : "Selecione um mecanismo para destacar os valores dele.";
    };
    plot(
      "bars",
      stats.map((r) => ({
        name: r.name,
        lo: r.p25,
        mid: r.median,
        hi: r.p75,
        end: r.p95,
        samples: samples(r.name),
      })),
      "ms",
      true,
      choose,
    );
    table(
      "statistics",
      ["Mecanismo", "P25", "P50", "P75", "P95", "IQR", "Zeros"],
      stats.map((r) => [r.name, r.p25, r.median, r.p75, r.p95, r.iqr, r.zeros]),
    );
    for (const row of document.querySelectorAll<HTMLElement>("#statistics tbody tr"))
      row.onclick = () => choose(row.firstElementChild?.textContent ?? "");
    mark();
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
const empty = (text: string) => el("p", text, "aside");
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
    if (!names.length)
      root.append(empty("Nada por aqui ainda. Execute um experimento em Medições."));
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
        const setup = JSON.stringify([
          d.runtime,
          d.cores,
          d.versions,
          d.count,
          d.warmup,
          d.payloadBytes,
          d.method,
        ]);
        const later = newer.get(setup);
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
        newer.set(setup, d);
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
let open: (tab: HTMLElement) => void;
export function openLab(id: string, query = "") {
  open(find(`[data-mode=${id}]`));
  if (query) find(query).scrollIntoView();
}
const mode = openLab;
function reveal(tab: HTMLElement) {
  for (const b of document.querySelectorAll<HTMLElement>("#modes button"))
    get(b.dataset.mode as string).hidden = b !== tab;
  if (tab.dataset.mode === "archive") {
    recordHistory();
    sessionArchive();
    archive();
  }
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
  setupResearch();
  const status = get("progress");
  // Tabelas largas rolam na horizontal e precisam receber foco pelo teclado.
  for (const frame of document.querySelectorAll<HTMLElement>(".tableFrame")) frame.tabIndex = 0;
  for (const id of ["runRecords", "recordCheck", "recordTrace"])
    button(id).onclick = () => runRecords(id);
  const metric = get("metric") as HTMLSelectElement;
  for (const [key, label] of Object.entries(metrics)) metric.add(new Option(label, key));
  plot(
    "sizePlot",
    ["X25519", "ML-KEM-768", "X-Wing"].map((name, i) => {
      const v = [encapsulation.classic, encapsulation.quantum, encapsulation.both][i];
      return { name, lo: 0, mid: v, hi: v, end: v };
    }),
    "B",
  );
  for (const b of document.querySelectorAll<HTMLElement>("#modes button")) {
    const panel = get(b.dataset.mode as string);
    b.prepend(glyph(b.dataset.glyph as Glyph));
    b.id = `tab-${panel.id}`;
    b.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", b.id);
  }
  open = tabs(get("modes"), reveal);
  open(find("[data-mode=bench]"));
  hybrid();
  pipeline();
  properties((query) => openLab("simulate", query));
  exposure();
  comparison();
  visibility(find("#visibility .viewHost"));
  evidence();
  get("routeArt").tabIndex = 0;
  get("routeArt").setAttribute("role", "region");
  get("routeArt").setAttribute("aria-label", "Diagrama do percurso");
  button("relationTrace").onclick = async () => {
    button("relationTrace").disabled = true;
    try {
      await showRelation();
      status.textContent = "Relação sintética encerrada. Chaves descartadas.";
    } catch {
      status.textContent = "Não foi possível executar o envelope v3 neste navegador.";
    } finally {
      button("relationTrace").disabled = false;
    }
  };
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
      for (const id of ["run", "trace", "simulateRun", "relationTrace"])
        button(id).disabled = value;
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
      running();
      busy(false);
      status.textContent = text;
    }
    button("stop").onclick = () => end("Execução interrompida. Nenhum resultado parcial salvo.");
    worker.onerror = () => end("Falha no worker. Confira o suporte do navegador.");
    worker.onmessage = ({ data: r }) => {
      if (r.error) return end("Falha na validação. Esta execução não foi salva.");
      if (r.done) {
        running(r.done, r.total);
        running(r.done, r.total);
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
        if (kind === "trace") showEnvelope(r.demo);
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
    if (!list.children.length) list.append(empty("Nenhuma conversa medida."));
  } catch {
    list.textContent = "Histórico de conversas sintéticas indisponível.";
  }
}
function sessionWorker(kind: "bench" | "trace" | "check") {
  const worker = new Worker(script("/sessions-worker.js"), { type: "module" });
  const status = get("progress");
  const inputs = Array.from(
    document.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(
      "#modes button,#params input:enabled,#study,#paths button,#sessionCheck,#simulateRun,#run",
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
    running();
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
      if (kind === "trace") showSession(d);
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
    if (!root.children.length) root.append(empty("Nenhuma prova medida."));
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
    if (id === "recordTrace") showRegistry(r);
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
