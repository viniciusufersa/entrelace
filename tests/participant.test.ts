import { test } from "node:test";
import assert from "node:assert/strict";
import { generate, fingerprint, open } from "../packages/crypto.ts";
import { frame, type Frame, type Conversation } from "../packages/channel.ts";
import { participant } from "../apps/lab/mls/participant.ts";
test("should_bind_when_two_independent_devices_exchange_and_restart", async () => {
  const a = await generate("lara"),
    b = await generate("mara");
  const sid = crypto.randomUUID();
  const create = (kind: Frame["kind"], seq: number): Frame => ({
    sid,
    seq,
    id: crypto.randomUUID(),
    v: 2,
    suite: 0xf00d,
    kind,
    data: "",
  });
  const left: Conversation = {
    sid,
    version: 1,
    phase: "waiting",
    seq: 0,
    epoch: 0,
    peer: "mara",
    pin: await fingerprint(b.device),
  };
  const right: Conversation = { ...left, peer: "lara", pin: await fingerprint(a.device) };
  const offer = create("offer", 1),
    welcome = create("welcome", 2);
  await (await participant(a, b.device, left)).establish(offer);
  left.seq = 1;
  assert.ok(offer.binding);
  await assert.rejects(open(b, a.device, offer.binding));
  assert.equal(frame.safeParse({ ...offer, suite: 0xf017 }).success, false);
  const changed = await generate("lara");
  await assert.rejects(participant(b, changed.device, right));
  await (await participant(b, a.device, right)).establish(welcome, offer);
  right.seq = 2;
  await (await participant(a, b.device, left)).receive(welcome);
  left.seq = 2;
  const msg = create("message", 3);
  const proof = await (await participant(a, b.device, left)).send(msg, "olá");
  assert.equal(proof?.generation, 0);
  left.seq = 3;
  const delivered = await (await participant(b, a.device, right)).receive(msg);
  assert.equal(delivered?.text, "olá");
  right.seq = 3;
  await assert.rejects((await participant(b, a.device, right)).receive(msg));
  const update = create("commit", 4);
  await (await participant(b, a.device, right)).send(update);
  right.seq = 4;
  await (await participant(a, b.device, left)).receive(update);
  left.seq = 4;
  assert.equal(left.epoch, 2);
  const next = create("message", 5);
  await (await participant(b, a.device, right)).send(next, "nova época");
  assert.equal((await (await participant(a, b.device, left)).receive(next))?.text, "nova época");
});
