import { test } from "node:test";
import assert from "node:assert/strict";
import { continues, extend } from "../packages/consent.ts";
import { fingerprint, generate } from "../packages/crypto.ts";

test("should_reject_disconnected_or_ambiguous_continuity_when_keys_rotate", async () => {
  const route = "maria";
  const keys = await Promise.all(Array.from({ length: 4 }, () => generate(route)));
  const pins = await Promise.all(keys.map((k) => fingerprint(k.device)));
  const link = (from: number, to: number) =>
    extend(keys[from].sign, route, pins[from], pins[to], keys[to].device.verify);
  const first = await link(0, 1);
  const second = await link(1, 2);
  const fork = await link(0, 3);
  const pinned = { pin: pins[0], anchor: keys[0].device.verify };
  assert(await continues(route, [first, second], pinned, pins[2]));
  assert(
    await continues(
      route,
      [first, second],
      {
        pin: pins[1],
        anchor: keys[1].device.verify,
      },
      pins[2],
    ),
  );
  assert(!(await continues(route, [first, fork, second], pinned, pins[2])));
  assert(!(await continues(route, [first, second, fork], pinned, pins[2])));
  assert(!(await continues(route, [second, first], pinned, pins[2])));
  assert(!(await continues(route, [first, first, second], pinned, pins[2])));
  assert(!(await continues("outra", [first, second], pinned, pins[2])));
  assert(!(await continues(route, [first, second], { ...pinned, anchor: null }, pins[2])));
  assert(!(await continues(route, [], pinned, pins[0])));
});
