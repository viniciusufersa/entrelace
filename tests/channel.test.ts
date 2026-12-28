import { test } from "node:test";
import assert from "node:assert/strict";
import { generate, seal } from "../packages/crypto.ts";
import type { Frame } from "../packages/channel.ts";
import { sessions } from "../apps/web/channels.ts";
test("should_ignore_remote_offer_when_local_consent_is_missing", async () => {
  const own = await generate("ana"),
    peer = (await generate("bia")).device;
  let writes = 0;
  const state = { keys: own, contacts: [peer], messages: [], seen: [], history: true };
  const box = {
    state,
    save: async () => {
      writes++;
    },
    interrupted: false,
    erase: async () => undefined,
  };
  const view = {
    peer: peer.name,
    owner: peer.name,
    sid: crypto.randomUUID(),
    seq: 1,
    received: 0,
    incoming: [],
    closed: false,
  };
  const client = sessions(
    box,
    async () => [view],
    async () => true,
    () => false,
    () => {},
  );
  await client.sync(() => false);
  assert.equal(writes, 0);
  assert.equal(client.local(peer.name), undefined);
});

test("should_order_when_commit_and_send_compete_for_one_position", async () => {
  process.env.DB_PATH = ":memory:";
  const { channel, create, replace, enqueue } = await import("../apps/server/store.ts");
  const a = await generate("lara"),
    b = await generate("mara");
  for (const device of [a.device, b.device])
    create(device, crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID());
  const sid = crypto.randomUUID();
  const ticket = (kind: Frame["kind"], seq: number) => ({
    kind,
    seq,
    sid,
    id: crypto.randomUUID(),
  });
  for (const [i, from, to] of [
    [1, a, b],
    [2, b, a],
  ] as const) {
    const t = ticket(i === 1 ? "offer" : "welcome", i);
    const peer = to.device.name;
    assert.equal(channel(from.device.name, { op: "reserve", peer, ticket: t }), true);
    const frame: Frame = {
      ...t,
      v: 2,
      suite: 0xf00d,
      data: "AQID",
      binding: await seal(from, to.device, "teste", "mls"),
    };
    assert.equal(channel(from.device.name, { op: "publish", peer, frame }), true);
    assert.equal(channel(from.device.name, { op: "publish", peer, frame }), true);
    assert.equal(
      channel(from.device.name, { op: "publish", peer, frame: { ...frame, data: "AQIE" } }),
      false,
    );
    if (i === 2)
      assert.equal(
        channel(peer, { op: "ack", peer: from.device.name, sid, seq: i, id: t.id }),
        true,
      );
  }
  assert.equal(enqueue(await seal(a, b.device, "teste")), false);
  const attempts = await Promise.all(
    ["lara", "mara"].map(async (name, i) => {
      await new Promise((resolve) => setImmediate(resolve));
      return channel(name, {
        op: "reserve",
        peer: i ? "lara" : "mara",
        ticket: ticket(i ? "message" : "commit", 3),
      });
    }),
  );
  assert.equal(attempts.filter(Boolean).length, 1);
  replace("mara", null, crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID());
  const views = channel("lara", { op: "list" });
  assert.ok(Array.isArray(views) && views[0].closed && !views[0].lock && !views[0].incoming.length);
});
