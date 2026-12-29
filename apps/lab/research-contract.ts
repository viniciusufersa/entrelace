import { z } from "zod";

export const limits = { samples: 1000, events: 64, durationMs: 30000 } as const;
const text = z.string().max(300);
const finite = z.number().finite().nonnegative();
export const resultSchema = z.strictObject({
  schema: z.literal(1),
  experiment: z.enum(["observatory", "formal", "adversary"]),
  kind: z.enum(["measured", "formal", "conceptual"]),
  provenance: z.strictObject({
    version: text,
    source: text,
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
    environment: text,
  }),
  events: z.array(z.strictObject({ name: text, detail: text })).max(limits.events),
  metrics: z.array(z.strictObject({ name: text, value: finite, unit: text })).max(limits.samples),
  controls: z.array(z.strictObject({ name: text, passed: z.boolean() })).max(limits.events),
  limitations: z.array(text).max(32),
});
export type ResearchResult = z.infer<typeof resultSchema>;
export type Archive = Record<string, { text: string; sha256: string }>;
declare global {
  const LAB_ARCHIVE: Archive;
  const LAB_RELAY_HASH: string;
}

export function exportResult(result: ResearchResult) {
  return JSON.stringify(resultSchema.parse(result), null, 2);
}

// As amostras são lidas do CSV versionado. Colunas ausentes ou valores inválidos interrompem a leitura.
export function samples(csv: string, metric: "setupMs" | "encBytes") {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const columns = header.split(",");
  const algorithm = columns.indexOf("algorithm");
  const index = columns.indexOf(metric);
  if (algorithm < 0 || index < 0 || lines.length > limits.samples) throw Error("CSV inválido.");
  const groups = new Map<string, number[]>();
  for (const line of lines) {
    const row = line.split(",");
    const value = Number(row[index]);
    if (
      row.length !== columns.length ||
      !row[index] ||
      !row[algorithm] ||
      !Number.isFinite(value) ||
      value < 0
    )
      throw Error("Amostra inválida.");
    const values = groups.get(row[algorithm]) ?? [];
    values.push(value);
    groups.set(row[algorithm], values);
  }
  return [...groups].map(([name, values]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const q = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
    return { name, values, median: q(0.5), p25: q(0.25), p75: q(0.75), p95: q(0.95) };
  });
}

export function traceStates(source: string) {
  const states = [...source.matchAll(/State (\d+): <([^>]+)>\n([\s\S]*?)(?=\nState \d+:|$)/g)];
  if (!states.length || states.length > limits.events) throw Error("Traço inválido.");
  return states.map(([, index, action, body]) => ({
    index: Number(index),
    action: action.split(" line ")[0],
    body: body.trim(),
  }));
}

export function proofQueries(source: string) {
  let scenario = "";
  const rows: { scenario: string; query: string; status: string }[] = [];
  for (const line of source.split(/\r?\n/)) {
    const heading = line.match(/^== (.+)$/);
    if (heading) scenario = heading[1];
    const query = line.match(/^RESULT (.+) (is true\.|is false\.|cannot be proved\.)$/);
    if (query)
      rows.push({ scenario: scenario || "envelope v1", query: query[1], status: query[2] });
  }
  return rows;
}
