import { test } from "node:test";
import assert from "node:assert/strict";
import { run, csv, stats } from "../apps/lab/experiment.ts";
import { demonstration } from "../apps/lab/synthetic.ts";
import { commands, envelope } from "../packages/schema.ts";
test("should_measure_when_parameters_are_bounded", async () => {
  const progress: number[] = [];
  const data = await run(5, 1, 128, (n) => progress.push(n));
  assert.equal(data.rows.length, 15);
  assert.equal(progress.length, 18);
  assert.equal(csv(data.rows).split("\r\n").length, 16);
  for (const row of data.rows) {
    assert.equal(row.bodyBytes, 144);
    assert.equal(row.wireBytes, row.overheadBytes + 128);
    assert.ok(row.encapMs >= 0 && row.decapMs >= 0);
  }
  assert.equal(stats([2, 7, 1, 9]).iqr, 6);
  for (const n of [-1, 151, 5.2, NaN]) await assert.rejects(run(n));
  await assert.rejects(run(5, 31));
  await assert.rejects(run(5, 0, 4097));
});
test("should_report_observed_results_when_using_synthetic_messages", async () => {
  const d = await demonstration();
  assert.ok(d.valid && d.duplicate && d.independent && d.staticRecipient);
  assert.ok(!d.alteredAccepted && !d.replacementAccepted);
  assert.ok(d.bytes > d.encBytes + d.bodyBytes);
  assert.ok(!JSON.stringify(d).includes("secret"));
});
test("should_reject_when_binary_fields_are_malformed", () => {
  for (let i = 0; i < 80; i++) {
    const x = crypto.randomUUID().slice(0, i);
    assert.equal(
      commands.register.safeParse({
        device: { name: "ana", verify: x, kem: x },
        password: x,
        recovery: x,
      }).success,
      false,
    );
    assert.equal(envelope.safeParse({ v: 1, body: x, sig: x, enc: x }).success, false);
  }
});
