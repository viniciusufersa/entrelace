import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adversary } from "../apps/lab/adversary.ts";
import {
  exportResult,
  proofQueries,
  resultSchema,
  samples,
  traceStates,
} from "../apps/lab/research-contract.ts";

const read = (path: string) => readFileSync(path, "utf8");
test("should_compare_real_samples_when_reading_the_archived_csv", () => {
  const rows = samples(read("research/evidencias/lote-c/samples.csv"), "encBytes");
  assert.deepEqual(
    rows.map((r) => [r.name, r.values.length, r.median]),
    [
      ["X25519", 100, 32],
      ["ML-KEM-768", 100, 1088],
      ["X-Wing", 100, 1120],
    ],
  );
  assert.throws(() => samples("algorithm,encBytes\nX,NaN", "encBytes"));
  assert.throws(() => samples("algorithm,other\nX,1", "setupMs"));
});
test("should_preserve_negative_results_when_reading_formal_evidence", () => {
  const states = traceStates(read("research/evidencias/outbox-exemplo.txt").replace(/\r\n/g, "\n"));
  assert.deepEqual(
    states.map((s) => s.action),
    ["Initial predicate", "Reserve", "Generate", "Persist", "Publish"],
  );
  assert.match(states.at(-1)?.body ?? "", /phase = "sent"/);
  const queries = proofQueries(read("research/evidencias/proverif-v3.txt"));
  assert(queries.some((q) => q.status === "is false."));
  assert(queries.some((q) => q.status === "cannot be proved."));
  assert.throws(() => traceStates("sem traço"));
});
test("should_report_exposure_when_temporary_or_persistent", async () => {
  for (const persistent of [false, true]) {
    const result = await adversary(persistent);
    assert(result.controls.every((c) => c.passed));
    assert.equal(result.controls.length, persistent ? 6 : 5);
    assert.deepEqual(JSON.parse(exportResult(result)), result);
    assert(!exportResult(result).includes("Mensagem sintética"));
    assert(!resultSchema.safeParse({ ...result, secret: "proibido" }).success);
  }
});
