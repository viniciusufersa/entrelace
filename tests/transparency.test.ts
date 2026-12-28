import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fingerprint, generate } from "../packages/crypto.ts";
import { prove, verifyProof, verifyRecord, type IdentityEvent } from "../packages/transparency.ts";
const sha = (b: Buffer) => createHash("sha256").update(b).digest();
function reference(entries: IdentityEvent[]) {
  let layer = entries.map((e) =>
    sha(Buffer.concat([Buffer.of(0), Buffer.from(JSON.stringify([e.version, e.kind, e.pin]))])),
  );
  while (layer.length > 1) {
    const next = [];
    for (let i = 0; i < layer.length; i += 2)
      next.push(
        layer[i + 1] ? sha(Buffer.concat([Buffer.of(1), layer[i], layer[i + 1]])) : layer[i],
      );
    layer = next;
  }
  return layer[0].toString("base64");
}
test("should_verify_when_non_power_of_two_trees_grow", async () => {
  const events: IdentityEvent[] = [];
  for (let n = 1; n <= 17; n++) {
    events.push({
      kind: n === 1 ? "register" : "recover",
      pin: sha(Buffer.of(n)).toString("base64"),
      version: n,
    });
    for (let m = 1; m <= n; m++) {
      const p = await prove(events, m);
      assert.equal(p.root, reference(events));
      const prior = { name: "alice", size: m, root: reference(events.slice(0, m)) };
      await verifyProof(p, prior);
      await assert.rejects(verifyProof({ ...p, consistency: [...p.consistency, p.root] }, prior));
      if (m < n)
        await assert.rejects(verifyProof({ ...p, consistency: p.consistency.slice(1) }, prior));
    }
  }
});
test("should_block_when_identity_or_server_checkpoint_diverges", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "identity-")), "local.sqlite");
  process.env.DB_PATH = path;
  const { create, replace, identityEvents, channel } = await import("../apps/server/store.ts");
  const name = "alice",
    peer = "bia";
  const a = (await generate(name)).device,
    b = (await generate(name)).device;
  const write = (device: typeof a | null) =>
    replace(name, device, crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID());
  for (const d of [a, (await generate(peer)).device])
    create(d, crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID());
  const first = await verifyRecord(name, { device: a, ...(await prove(identityEvents(name), 0)) });
  write(null);
  const revoked = await verifyRecord(
    name,
    { device: null, ...(await prove(identityEvents(name), 1)) },
    first.checkpoint,
  );
  write(b);
  const proof = await prove(identityEvents(name), 2);
  assert.equal(
    (await verifyRecord(name, { ...proof, device: b }, revoked.checkpoint)).checkpoint.size,
    3,
  );
  await assert.rejects(verifyRecord(name, { ...proof, device: a }, revoked.checkpoint));
  const fork = await prove([{ version: 1, kind: "register", pin: await fingerprint(b) }], 0);
  await assert.rejects(verifyRecord(name, { ...fork, device: b }, first.checkpoint));
  const ticket = {
    sid: crypto.randomUUID(),
    seq: 1,
    kind: "offer" as const,
    id: crypto.randomUUID(),
  };
  assert.equal(channel(name, { op: "reserve", peer, ticket }), true);
  const db = new DatabaseSync(path);
  assert.throws(() => db.exec("UPDATE identity_log SET version=5"), /append only/);
  db.exec("UPDATE channel SET record=json_set(record,'$.seq',9)");
  const views = channel(name, { op: "list" });
  assert.ok(Array.isArray(views) && views[0].diverged);
  assert.equal(channel(name, { op: "reserve", peer, ticket }), false);
  assert.equal(channel(name, { op: "close", peer, sid: ticket.sid }), true);
  db.close();
});
