import { version } from "../../../packages/version.ts";
import {
  exportResult,
  proofQueries,
  resultSchema,
  samples,
  traceStates,
  type ResearchResult,
} from "../../lab/research-contract.ts";
import { script } from "../trusted.ts";
import { action, el, find, group, number, shape } from "../ui/dom.ts";

const csv = "research/evidencias/lote-c/samples.csv";
const tlc = "research/evidencias/lote-c/tlc.txt";
const trace = "research/evidencias/outbox-exemplo.txt";
const proof = "research/evidencias/proverif-v3.txt";
function source(path: string) {
  const item = LAB_ARCHIVE[path];
  if (!item) throw Error("Evidência indisponível.");
  return item;
}
function select(label: string, options: [string, string][], change: (value: string) => void) {
  const input = el("select");
  for (const [value, name] of options) input.add(new Option(name, value));
  input.onchange = () => change(input.value);
  return { input, root: group("label", "", label, input) };
}
function download(result: ResearchResult) {
  const url = URL.createObjectURL(new Blob([exportResult(result)], { type: "application/json" }));
  const link = el("a");
  link.href = url;
  link.download = `entrelace-${result.experiment}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function archiveResult(
  experiment: "observatory" | "formal",
  path: string,
  metrics: ResearchResult["metrics"],
  events: ResearchResult["events"] = [],
): ResearchResult {
  return resultSchema.parse({
    schema: 1,
    experiment,
    kind: experiment === "formal" ? "formal" : "measured",
    provenance: {
      version,
      source: path,
      sha256: source(path).sha256,
      environment: "Acervo versionado",
    },
    metrics,
    events,
    controls: [],
    limitations: ["Resultado histórico. Consulte o método e as condições da coleta original."],
  });
}
function table(headers: string[], rows: (string | number)[][]) {
  const t = el("table");
  const head = t.createTHead().insertRow();
  for (const h of headers) {
    const cell = el("th", h);
    cell.scope = "col";
    head.append(cell);
  }
  const body = t.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    row.forEach((v, i) => {
      const cell = el(i ? "td" : "th", typeof v === "number" ? number(v) : v);
      if (!i) cell.scope = "row";
      tr.append(cell);
    });
  }
  const frame = group("div", "tableFrame", t);
  frame.tabIndex = 0;
  frame.setAttribute("role", "region");
  frame.setAttribute("aria-label", headers.join(", "));
  return frame;
}
function observatory(root: HTMLElement) {
  root.append(
    el("h3", "Entrelace Observatory"),
    el(
      "p",
      "Medições arquivadas do Lote C. 100 amostras por mecanismo, carga de 64 bytes, 15 aquecimentos. Windows, Node 24.14.1, Ryzen 7 5700G.",
    ),
  );
  const plot = el("div", "", "researchPlot");
  const detail = el("div");
  const controls = group("div", "researchControls");
  let metric: "setupMs" | "encBytes" = "setupMs";
  let selected = "";
  let result: ResearchResult;
  const choice = select(
    "Medida",
    [
      ["setupMs", "Estabelecimento (ms)"],
      ["encBytes", "Encapsulamento (bytes)"],
    ],
    (v) => {
      metric = v as typeof metric;
      render();
    },
  );
  const save = action("Exportar resultado", () => download(result), "outline");
  controls.append(choice.root, save);
  root.append(controls, plot, detail);
  function render() {
    const rows = samples(source(csv).text, metric);
    selected ||= rows[0].name;
    const unit = metric === "setupMs" ? "ms" : "bytes";
    const max = Math.max(...rows.map((r) => r.p95), 1);
    plot.replaceChildren();
    for (const row of rows) {
      const bar = shape(
        "svg",
        { viewBox: "0 0 300 32", "aria-hidden": "true" },
        shape("line", { x1: 0, y1: 16, x2: 300, y2: 16, class: "researchAxis" }),
        shape("rect", {
          x: 0,
          y: 7,
          width: (300 * row.p75) / max,
          height: 18,
          class: "researchBand",
        }),
        shape("line", {
          x1: (300 * row.median) / max,
          y1: 3,
          x2: (300 * row.median) / max,
          y2: 29,
          class: "researchMark",
        }),
        shape("line", {
          x1: (300 * row.p95) / max,
          y1: 9,
          x2: (300 * row.p95) / max,
          y2: 23,
          class: "researchMark",
        }),
      );
      const pick = action(
        row.name,
        () => {
          selected = row.name;
          render();
          find<HTMLButtonElement>(`[data-series="${row.name}"]`, plot).focus();
        },
        "quiet",
      );
      pick.dataset.series = row.name;
      pick.setAttribute("aria-pressed", String(row.name === selected));
      plot.append(
        group("div", "researchRow", pick, bar, el("span", `${number(row.median)} ${unit}`)),
      );
    }
    const active = rows.find((r) => r.name === selected) ?? rows[0];
    detail.replaceChildren(
      el(
        "p",
        `Série selecionada · ${active.name}. Faixa até p75, marca central na mediana e limite em p95.`,
      ),
      table(
        ["Amostras", "p25", "Mediana", "p75", "p95"],
        [[active.values.length, active.p25, active.median, active.p75, active.p95]],
      ),
      el("small", `SHA-256 do CSV · ${source(csv).sha256}`),
    );
    result = archiveResult(
      "observatory",
      csv,
      rows.flatMap((r) =>
        (["p25", "median", "p75", "p95"] as const).map((k) => ({
          name: `${r.name} · ${k}`,
          value: r[k],
          unit,
        })),
      ),
    );
  }
  render();
}
function formal(root: HTMLElement) {
  root.append(
    el("h3", "Formal Verification Explorer"),
    el(
      "p",
      "Consulta de saídas reais arquivadas. TLC e ProVerif verificam modelos delimitados. O traço negativo usa um invariante propositalmente falso.",
    ),
  );
  const display = el("div");
  const picker = select(
    "Modelo",
    [
      ["Outbox", "Outbox"],
      ["Continuity", "Continuity"],
      ["Witness", "Witness"],
      ["proof", "ProVerif v3"],
      ["trace", "Contraexemplo TLC"],
    ],
    show,
  );
  const comparisons = group("div", "researchSteps");
  for (const model of ["Outbox", "Continuity", "Witness"])
    comparisons.append(
      action(
        model,
        () => {
          picker.input.value = model;
          show(model);
        },
        "quiet",
      ),
    );
  root.append(el("h4", "Modelos finitos"), comparisons, picker.root, display);
  function show(model: string) {
    display.replaceChildren();
    if (model === "proof") {
      const rows = proofQueries(source(proof).text);
      const result = archiveResult(
        "formal",
        proof,
        [],
        rows.map((r) => ({
          name: r.scenario,
          detail: `${r.query} · ${r.status}`,
        })),
      );
      display.append(
        table(
          ["Cenário", "Consulta", "Resultado original"],
          rows.map((r) => [r.scenario, r.query, r.status]),
        ),
        el(
          "p",
          "Consultas de envelope v3. Resultados inconclusivos e falsos são preservados. O arquivo não contém traços completos.",
        ),
        action("Exportar resultado", () => download(result), "outline"),
      );
      return;
    }
    if (model === "trace") {
      const states = traceStates(source(trace).text);
      let index = 0;
      const state = el("pre");
      const graph = shape("svg", {
        viewBox: `0 0 ${states.length * 64} 48`,
        class: "researchGraph",
        "aria-hidden": "true",
      });
      const nodes = states.map((s, i) => {
        const x = 32 + i * 64;
        if (i) graph.append(shape("line", { x1: x - 50, y1: 24, x2: x - 14, y2: 24 }));
        const circle = shape("circle", { cx: x, cy: 24, r: 14 });
        const label = shape("text", { x, y: 29, "text-anchor": "middle" });
        label.textContent = String(s.index);
        graph.append(circle, label);
        return circle;
      });
      const marks = group("div", "researchSteps");
      const buttons = states.map((s, i) =>
        action(
          s.action,
          () => {
            index = i;
            draw();
          },
          "quiet",
        ),
      );
      marks.append(...buttons);
      const previous = action(
        "Anterior",
        () => {
          index--;
          draw();
        },
        "outline",
      );
      const next = action(
        "Próximo",
        () => {
          index++;
          draw();
        },
        "outline",
      );
      const status = el("p");
      status.setAttribute("role", "status");
      function draw() {
        const s = states[index];
        state.textContent = s.body;
        status.textContent = `Estado ${s.index} de ${states.length} · ${s.action}`;
        for (const [i, b] of buttons.entries()) b.setAttribute("aria-pressed", String(i === index));
        for (const [i, node] of nodes.entries())
          node.setAttribute("class", i === index ? "active" : "");
        previous.disabled = index === 0;
        next.disabled = index === states.length - 1;
      }
      display.append(
        el("p", "Traço real do TLC para NoPublish, violado em Publish."),
        graph,
        marks,
        group("div", "researchControls", previous, next),
        status,
        state,
        el("small", `SHA-256 · ${source(trace).sha256}`),
        action(
          "Exportar resultado",
          () =>
            download(
              archiveResult(
                "formal",
                trace,
                [],
                states.map((s) => ({ name: s.action, detail: s.body })),
              ),
            ),
          "outline",
        ),
      );
      draw();
      return;
    }
    const section = source(tlc)
      .text.split(`${model}\n`)[1]
      ?.split(/\n(?:Outbox|Continuity|Witness)\n/)[0];
    if (!section) throw Error("Resultado ausente.");
    const path = `research/formal/${model}`;
    const cfg = source(`${path}.cfg`);
    const modelText = source(`${path}.tla`);
    const result = archiveResult("formal", tlc, [], [{ name: model, detail: section.trim() }]);
    display.append(
      el("pre", section.trim()),
      el(
        "p",
        "A configuração delimita os estados examinados. O resultado não prova a implementação TypeScript.",
      ),
      group("details", "", el("summary", "Configuração e invariantes"), el("pre", cfg.text)),
      group("details", "", el("summary", "Especificação TLA+"), el("pre", modelText.text)),
      action("Exportar resultado", () => download(result), "outline"),
    );
  }
  show("Outbox");
}
function adversary(root: HTMLElement) {
  root.append(
    el("h3", "Adversary Lab"),
    el(
      "p",
      "Execução real do envelope v3 com chaves descartáveis. O cenário persistente concede ao adversário a nova chave. Nenhum segredo é exportado.",
    ),
  );
  const output = el("div");
  const status = el("p");
  status.setAttribute("role", "status");
  let persistent = false;
  let worker: Worker | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let result: ResearchResult | undefined;
  const scenario = select(
    "Exposição",
    [
      ["temporary", "Temporária"],
      ["persistent", "Persistente"],
    ],
    (v) => {
      persistent = v === "persistent";
    },
  );
  const run = action(
    "Executar cenário",
    () => {
      if (worker) return;
      worker = new Worker(script("/adversary-worker.js"), { type: "module" });
      run.disabled = true;
      stop.disabled = false;
      scenario.input.disabled = true;
      save.disabled = true;
      status.textContent = "Executando com participantes sintéticos.";
      function finish(message: string) {
        clearTimeout(timeout);
        worker?.terminate();
        worker = undefined;
        run.disabled = false;
        stop.disabled = true;
        scenario.input.disabled = false;
        status.textContent = message;
      }
      stop.onclick = () => finish("Execução cancelada.");
      timeout = setTimeout(() => finish("Prazo de execução excedido."), 30000);
      worker.onerror = () => finish("Falha no executor.");
      worker.onmessage = ({ data }) => {
        const parsed = resultSchema.safeParse(data.result);
        if (!parsed.success) return finish("Falha na validação do cenário.");
        result = parsed.data;
        const timeline = el("ol", "", "researchTimeline");
        for (const event of result.events)
          timeline.append(group("li", "", el("strong", event.name), el("span", event.detail)));
        output.replaceChildren(
          timeline,
          table(
            ["Controle", "Observado"],
            result.controls.map((c) => [c.name, c.passed ? "Confirmado" : "Divergente"]),
          ),
          el("p", result.limitations.join(" ")),
        );
        save.disabled = false;
        finish(`Ensaio concluído em ${number(result.metrics[0].value)} ms.`);
      };
      worker.postMessage(persistent);
    },
    "primary",
  );
  const stop = action("Cancelar", () => {}, "quiet");
  stop.disabled = true;
  const save = action(
    "Exportar resultado",
    () => {
      if (result) download(result);
    },
    "outline",
  );
  save.disabled = true;
  root.append(group("div", "researchControls", scenario.root, run, stop, save), status, output);
}
export function setupResearch() {
  observatory(find("#observatory"));
  formal(find("#formalExplorer"));
  adversary(find("#adversary"));
}
