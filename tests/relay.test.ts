import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  buckets,
  generateParty,
  inbox,
  invitation,
  openFrom,
  pinOf,
  readInvitation,
  sealTo,
  type Content,
  type PartyKeys,
  type Sealed,
} from "../packages/relay.ts";
import { decode, encode } from "../packages/crypto.ts";
import { solve } from "../packages/work.ts";
const text = (value: string): Content => ({ id: crypto.randomUUID(), type: "text", text: value });
test("should_open_when_sealed_and_reject_when_context_or_signer_differs", async () => {
  const [a, b, c] = await Promise.all([generateParty(), generateParty(), generateParty()]);
  const box = inbox().box;
  const message = text('olá, conteúdo sintético "com" \\ símbolos 🔐');
  const e = await sealTo(a, b.party, box, message);
  assert.deepEqual(await openFrom(b, box, e, a.party), message);
  await assert.rejects(openFrom(b, inbox().box, e, a.party));
  await assert.rejects(openFrom(c, box, e, a.party));
  await assert.rejects(openFrom(b, box, e, c.party), /Assinatura/);
  await assert.rejects(openFrom(b, box, e), /Remetente/);
  // Falha de qualquer uma das duas assinaturas invalida o conjunto.
  for (const change of [{ verify: c.party.verify }, { pq: c.party.pq }])
    await assert.rejects(openFrom(b, box, e, { ...a.party, ...change }), /Assinatura/);
  const forgedClassical: PartyKeys = { ...a, seed: c.seed };
  const forgedPq: PartyKeys = { ...a, sign: c.sign };
  for (const keys of [forgedClassical, forgedPq])
    await assert.rejects(
      openFrom(b, box, await sealTo(keys, b.party, box, message), a.party),
      /Assinatura/,
    );
  const body = decode(e.body);
  body[100] ^= 1;
  await assert.rejects(openFrom(b, box, { ...e, body: encode(body.buffer) }, a.party));
  await assert.rejects(openFrom(b, box, { ...e, v: 1 }, a.party));
  await assert.rejects(openFrom(b, box, { ...e, from: "ana" }, a.party));
});
test("should_hide_length_when_content_changes_within_a_bucket", async () => {
  const [a, b] = await Promise.all([generateParty(), generateParty()]);
  const box = inbox().box;
  const size = async (value: Content) =>
    decode((await sealTo(a, b.party, box, value)).body).length - 16;
  const reply = { box, write: box };
  const id = crypto.randomUUID();
  const sizes = await Promise.all([
    size(text("a")),
    size(text("a".repeat(3000))),
    size({ id, type: "close" }),
    size({ id, type: "accept", request: id, reply, alias: "Lua" }),
    size({ id, type: "request", party: a.party, reply, alias: "Horizonte" }),
    size({ id, type: "rotate", party: a.party, reply }),
  ]);
  assert.deepEqual(new Set(sizes), new Set([buckets[0]]));
  assert.equal(await size(text('"'.repeat(4096))), buckets[1]);
  await assert.rejects(size(text("a".repeat(20000))), /longa/);
});
test("should_preserve_invitation_when_encoded_and_reject_malformed", async () => {
  const { party } = await generateParty();
  const { box, write } = inbox();
  const pin = await pinOf(party);
  const code = invitation({ box, write }, pin);
  assert.deepEqual(readInvitation(code), { target: { box, write }, pin });
  for (const bad of ["", code.slice(1), `${code}a`, code.replace("r3.", "r2.")])
    assert.throws(() => readInvitation(bad));
});
// Vetor congelado na 0.9. Detecta mudança acidental do formato em versões futuras.
test("should_open_when_using_the_frozen_v3_vector", async () => {
  const path = "tests/relay-vector.json";
  if (!existsSync(path) && process.env.WRITE_VECTOR) {
    const [sender, recipient] = await Promise.all([generateParty(), generateParty()]);
    const box = inbox().box;
    const value = text("Vetor sintético v3");
    const envelope = await sealTo(sender, recipient.party, box, value);
    writeFileSync(
      path,
      JSON.stringify({ sender: sender.party, recipient, box, value, envelope }, null, 1),
    );
  }
  const v = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(await openFrom(v.recipient, v.box, v.envelope, v.sender), v.value);
});
test("should_isolate_capabilities_when_boxes_have_no_account", async (t) => {
  const origin = "http://127.0.0.1:4289";
  const path = join(mkdtempSync(join(tmpdir(), "relay-")), "test.sqlite");
  const child = spawn(process.execPath, ["apps/server/main.ts"], {
    env: { ...process.env, DB_PATH: path, PORT: "4289" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  t.after(() => child.kill());
  await once(child.stdout, "data");
  const post = (route: string, input: unknown, headers = {}) =>
    fetch(`${origin}/${route}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(input),
    });
  const relay = (input: unknown, headers = {}) => post("relay", input, headers);
  const work = async () => solve((await (await post("challenge", {})).json()).challenge);
  const [a, b] = await Promise.all([generateParty(), generateParty()]);
  const mine = inbox();
  const create = { op: "create", ...mine, bundle: a.party, work: await work() };
  assert.equal((await relay(create, { Authorization: "Bearer x" })).status, 400);
  assert.equal((await relay(create, { Cookie: "session=synthetic" })).status, 400);
  assert.equal((await relay(create)).status, 200);
  assert.equal((await relay(create)).status, 403);
  assert.equal((await relay({ ...create, work: await work() })).status, 200);
  assert.equal((await relay({ ...create, read: inbox().read, work: await work() })).status, 404);
  const { box, read, write } = mine;
  const bundle = await (await relay({ op: "bundle", box, write })).json();
  assert.deepEqual(bundle.bundle, a.party);
  const other = inbox();
  const envelopes: Sealed[] = [];
  for (const value of ["um", "dois"]) envelopes.push(await sealTo(b, a.party, box, text(value)));
  const [data] = envelopes;
  const missing = [
    { op: "bundle", box, write: read },
    { op: "bundle", box: other.box, write },
    { op: "put", box, write: read, data },
    { op: "put", box: other.box, write, data },
    { op: "take", box, read: write, seen: 0 },
    { op: "take", box: other.box, read, seen: 0 },
    { op: "drop", box, read: write },
  ];
  for (const op of missing) assert.equal((await relay(op)).status, 404);
  const short = { ...data, body: encode(decode(data.body).slice(0, 500).buffer) };
  assert.equal((await relay({ op: "put", box, write, data: short })).status, 400);
  for (const e of envelopes)
    assert.equal((await relay({ op: "put", box, write, data: e })).status, 200);
  const take = async (seen: number) => (await relay({ op: "take", box, read, seen })).json();
  assert.deepEqual(
    (await take(0)).items,
    envelopes.map((e, i) => ({ seq: i + 1, data: e })),
  );
  assert.equal((await take(1)).items.length, 1);
  assert.deepEqual((await take(2)).items, []);
  await relay({ op: "put", box, write, data });
  assert.equal((await take(2)).items[0].seq, 3);
  const db = new DatabaseSync(path);
  const dump = JSON.stringify([
    db.prepare("SELECT * FROM mailbox").all(),
    db.prepare("SELECT * FROM parcel").all(),
  ]);
  for (const secret of [box, read, write, await pinOf(b.party), b.party.verify])
    assert(!dump.includes(secret));
  for (const table of ["mailbox", "parcel"])
    assert.deepEqual(
      db
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map((c) => c.name)
        .filter((n) => /name|route|src|user|ip|time|created/.test(String(n))),
      [],
    );
  db.close();
  assert.equal((await relay({ op: "drop", box, read })).status, 200);
  assert.equal((await relay({ op: "put", box, write, data })).status, 404);
});
