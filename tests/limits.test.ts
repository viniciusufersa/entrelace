import { test } from "node:test";
import assert from "node:assert/strict";
import {
  challenge,
  maxTracked,
  paused,
  record,
  redeem,
  sweep,
  take,
} from "../apps/server/limits.ts";
import { solve } from "../packages/work.ts";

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

test("should_reject_replayed_and_expired_work_when_tracking_is_swept", async (t) => {
  let now = Date.now() + 20 * 86400000;
  t.mock.method(Date, "now", () => now);
  const proof = await solve(challenge());
  assert(redeem(proof));
  assert(!redeem(proof));
  now += 11 * 60000;
  sweep();
  assert(!redeem(proof));
  assert(redeem(await solve(challenge())));
});

test("should_reclaim_only_refilled_buckets_when_capacity_is_full", (t) => {
  let now = Date.now() + 30 * 86400000;
  t.mock.method(Date, "now", () => now);
  sweep();
  for (let i = 0; i < maxTracked; i++) assert(take(`retained-${i}`, 2));
  assert(!take("new-key", 2));
  now += 30000;
  assert(take("new-key", 2));
  assert(take("new-key", 2));
  assert(!take("new-key", 2));
});
