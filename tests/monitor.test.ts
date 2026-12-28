import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { generate } from "../packages/crypto.ts";
import { checkBackup } from "../apps/server/check-backup.ts";

test("should_detect_divergence_when_external_reference_survives_restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "monitor-"));
  const path = join(dir, "demo.sqlite");
  process.env.DB_PATH = path;
  const { create, channel, replace } = await import("../apps/server/store.ts");
  const random = () => crypto.randomUUID();
  for (const name of ["ana", "bia"])
    create((await generate(name)).device, random(), random(), random());
  const ticket = { sid: random(), id: random(), kind: "offer" as const, seq: 1 };
  assert(channel("ana", { op: "reserve", peer: "bia", ticket }));
  const db = new DatabaseSync(path);
  const first = join(dir, "one"),
    second = join(dir, "two");
  function run(out: string, prior?: string, pin?: string, source = path) {
    const args = prior && pin ? [prior, pin] : [];
    return spawnSync(
      process.execPath,
      ["research/monitor.ts", args.length ? "check" : "init", source, "bia", "ana", out, ...args],
      { encoding: "utf8" },
    );
  }
  const start = run(first);
  assert.equal(start.status, 0);
  checkBackup(path);
  const pin = start.stdout.trim();
  assert.match(pin, /^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(first, "utf8")).session), [
    "sid",
    "seq",
    "closed",
  ]);
  assert.equal(run(first).status, 1);
  const set = (seq: number, closed = false, sid = ticket.sid) =>
    db.prepare("UPDATE channel SET record=?").run(JSON.stringify({ sid, seq, closed }));
  set(3);
  assert.throws(() => checkBackup(path), /Canal divergente/);
  const next = run(second, first, pin);
  assert.equal(next.status, 0);
  const check = () => run(join(dir, "refused"), second, next.stdout.trim());
  assert.equal(run(join(dir, "bad"), second, pin).status, 1);
  set(1);
  assert.equal(check().status, 1);
  set(4, false, random());
  assert.equal(check().status, 1);
  set(3, true);
  const end = join(dir, "end");
  const closed = run(end, second, next.stdout.trim());
  assert.equal(closed.status, 0);
  set(3);
  assert.equal(run(join(dir, "reopen"), end, closed.stdout.trim()).status, 1);
  assert(!existsSync(join(dir, "refused")));
  const backup = join(dir, "old.sqlite");
  db.prepare("VACUUM INTO ?").run(backup);
  db.close();
  replace("ana", null, random(), random(), random());
  const revoked = join(dir, "revoked");
  assert.equal(check().status, 1);
  const record = run(revoked, first, pin);
  assert.equal(record.status, 0, record.stderr);
  assert.equal(JSON.parse(readFileSync(revoked, "utf8")).accounts[0].size, 2);
  const restored = new DatabaseSync(path);
  restored
    .prepare("UPDATE channel SET record=?")
    .run(JSON.stringify({ sid: ticket.sid, seq: 4, closed: false }));
  restored.close();
  assert.equal(run(join(dir, "changed"), first, pin).status, 1);
  assert.equal(run(join(dir, "coordinated"), second, next.stdout.trim(), backup).status, 0);
  assert.equal(run(join(dir, "restore"), revoked, record.stdout.trim(), backup).status, 1);
});
