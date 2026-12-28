import { test } from "node:test";
import assert from "node:assert/strict";
import { experiment } from "../research/traffic.ts";

test("should_reproduce_traffic_metrics_when_seeds_and_loads_are_fixed", () => {
  const results = experiment();
  assert.deepEqual(results, experiment());
  assert.equal(results.length, 6);
  for (const result of results) {
    assert.equal(result.correct + result.wrong + result.missed, 300);
    assert(result.precision >= 0 && result.precision <= 1);
    assert(result.falsePositiveRate >= 0 && result.falsePositiveRate <= 1);
    assert(result.latencyMs.p95 >= result.latencyMs.p50);
    assert.equal(result.modeledBytes, 300 * 12466);
  }
  assert(results[1].latencyMs.p50 > results[0].latencyMs.p50);
});
