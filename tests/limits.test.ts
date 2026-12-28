import { test } from "node:test";
import assert from "node:assert/strict";
import { sweep, take } from "../apps/server/limits.ts";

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
