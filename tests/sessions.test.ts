import { version } from "../packages/version.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { start, profiles } from "../apps/lab/mls/session.ts";
import { exercise, compare, conversationCsv, series } from "../apps/lab/mls/conversation.ts";
import { bytes, evidence, generate, seal, composition } from "../packages/crypto.ts";
test("should_advance_when_messages_overlap_and_arrive_out_of_order", async () => {
  for (const profile of profiles) {
    const s = await start(profile);
    try {
      const sent = Promise.all([
        s.send(0, bytes("A")),
        s.send(0, bytes("B")),
        s.send(1, bytes("C")),
      ]);
      assert.throws(() => s.checkpoint(), /indisponível/);
      const [a, b, c] = await sent;
      assert.notDeepEqual(a, b);
      assert.deepEqual(await s.receive(1, b), bytes("B"));
      s.checkpoint();
      assert.deepEqual(await s.receive(1, a), bytes("A"));
      assert.deepEqual(await s.receive(0, c), bytes("C"));
      await assert.rejects(s.receive(1, b));
      await s.renew(0);
      await s.renew(1);
      assert.equal(s.epoch(), 3);
      assert.deepEqual(await s.receive(1, await s.send(0, bytes("D"))), bytes("D"));
    } finally {
      s.close();
    }
    await assert.rejects(s.send(0, bytes("E")), /encerrada/);
  }
});
test("should_reject_when_conversation_or_epoch_differs", async () => {
  const a = await start(profiles[1]),
    b = await start(profiles[1]);
  try {
    assert.notEqual(a.setup.sessionId, b.setup.sessionId);
    const before = await a.send(0, bytes("teste"));
    await assert.rejects(b.receive(1, before));
    await a.renew(1);
    await assert.rejects(a.receive(1, before));
  } finally {
    a.close();
    b.close();
  }
});
test("should_account_for_all_bytes_when_comparing_profiles", async () => {
  const data = await series(3, 64, 1);
  assert.equal(conversationCsv(data).split("\n").length, 10);
  for (const r of data.rows) {
    assert.equal(r.allBytes, r.initBytes + r.renewBytes + r.wire.reduce((x, y) => x + y, 0));
    if ("signature" in r) assert.equal(r.signature.signatureBytes, r.suite === 0xf017 ? 3309 : 64);
  }
  assert.doesNotMatch(
    JSON.stringify(data),
    /privateKey|secretTree|signKey|signaturePrivateKey|epochSecret/,
  );
  const result = await exercise();
  assert.equal(result.retention.delayed.skipped, 1);
  assert.equal(result.retention.delivered.skipped, 0);
  assert.equal(result.retention.renewed.previousEpochs, 0);
  assert.ok(result.replayRejected && result.epoch === 2);
  await assert.rejects(compare(65, 64));
});
test("should_reconcile_when_base64_padding_and_legacy_records_vary", async () => {
  const a = await generate("ana"),
    b = await generate("bia");
  for (const text of ["a", "ab", "abc", "ação", "é".repeat(2048)]) {
    const e = await seal(a, b.device, text);
    const { app, ...legacy } = evidence(e, "sent");
    assert.equal(app, version);
    const p = composition(legacy);
    assert.ok(p);
    assert.equal(p.cipher, bytes(text).length);
    assert.equal(p.base64, e.enc.length + e.body.length + e.sig.length);
    assert.equal(p.binary + p.expansion + p.metadata, bytes(JSON.stringify(e)).length);
    assert.equal(composition({ ...legacy, v: 2 }), null);
  }
});
test("should_account_for_delayed_generations_when_restoring_an_in_memory_checkpoint", async () => {
  for (const profile of profiles) {
    const s = await start(profile);
    try {
      const frames = [];
      for (let i = 0; i < 4; i++) frames.push(await s.send(0, Uint8Array.of(i)));
      await s.receive(1, frames[3]);
      assert.equal(s.retentionReport()[1].skipped, 3);
      s.checkpoint();
      assert.equal(s.retentionReport()[1].skipped, 3);
      await s.receive(1, frames[1]);
      assert.equal(s.retentionReport()[1].skipped, 2);
      await s.renew(0);
      assert.deepEqual(s.retentionReport()[1], { skipped: 0, previousEpochs: 0 });
    } finally {
      s.close();
    }
  }
});
