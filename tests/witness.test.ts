import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { compare, digest, readPinned, snapshot } from "../research/checkpoints.ts";

test("should_distinguish_forks_from_different_sizes_when_comparing_pinned_views", () => {
  const dir = mkdtempSync(join(tmpdir(), "views-"));
  const root = (value: string) => Buffer.from(digest(Buffer.from(value)), "hex").toString("base64");
  const first = snapshot.parse({
    format: "entrelace-monitor/1",
    accounts: [
      { name: "ana", size: 2, root: root("ana") },
      { name: "bia", size: 1, root: root("bia") },
    ],
    session: { sid: crypto.randomUUID(), seq: 1, closed: false },
  });
  const file = join(dir, "first.json");
  const bytes = Buffer.from(JSON.stringify(first));
  writeFileSync(file, bytes);
  const pin = digest(bytes);
  assert.deepEqual(readPinned(file, pin), first);
  assert.throws(() => readPinned(file, "0".repeat(64)));
  assert.deepEqual(compare(first, first), ["concordante", "concordante"]);
  const fork = structuredClone(first);
  fork.accounts[0].root = root("fork");
  fork.accounts[1].size++;
  assert.deepEqual(compare(first, fork), ["conflito", "inconclusivo"]);
  const other = structuredClone(first);
  other.accounts[1].name = "cai";
  assert.throws(() => compare(first, other));
  assert(
    !snapshot.safeParse({ ...first, accounts: [first.accounts[0], first.accounts[0]] }).success,
  );
  const right = join(dir, "right.json");
  const changed = Buffer.from(JSON.stringify(fork));
  writeFileSync(right, changed);
  const run = (rightPin: string) =>
    spawnSync(process.execPath, ["research/witness.ts", file, pin, right, rightPin], {
      encoding: "utf8",
    });
  assert.equal(run(digest(changed)).status, 1);
  assert.equal(run(pin).status, 1);
  fork.accounts[0].root = first.accounts[0].root;
  const later = Buffer.from(JSON.stringify(fork));
  writeFileSync(right, later);
  assert.equal(run(digest(later)).status, 2);
  assert.equal(
    spawnSync(process.execPath, ["research/witness.ts", file, pin, file, pin]).status,
    0,
  );
});
