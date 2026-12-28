import { test } from "node:test";
import assert from "node:assert/strict";
import { maxTracked, paused, record, sweep, take } from "../apps/server/limits.ts";

test("should_preserve_daily_limit_when_sweeping_after_one_hour", (t) => {
  const hour = 3600000;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const attempt = () => take("daily", 3, 24 * hour);
  for (let i = 0; i < 3; i++) assert(attempt());
  assert(!attempt());
  now += 2 * hour;
  sweep();
  assert(!attempt());
  now += 6 * hour;
  assert(attempt());
  assert(!attempt());
  now += 24 * hour;
  sweep();
  assert(attempt());
});

test("should_bound_tracking_when_distinct_keys_exhaust_capacity", (t) => {
  let now = Date.now() + 10 * 86400000;
  t.mock.method(Date, "now", () => now);
  sweep();
  for (let i = 0; i < maxTracked; i++) {
    assert(take(`bucket-${i}`, 2));
    assert(record(`account-${i}`, "local", false));
  }
  assert(!take("overflow", 2));
  assert(paused("new", "local"));
  assert(!record("new", "local", false));
  assert(take("bucket-0", 2));
  assert(!take("bucket-0", 3));
  now += 86400000;
  sweep();
  assert(take("overflow", 2));
  assert(!paused("new", "local"));
  assert(record("new", "local", false));
});
