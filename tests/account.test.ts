import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { generate, seal } from "../packages/crypto.ts";
import { accept, request, target } from "../packages/consent.ts";
import { solve } from "../packages/work.ts";
const origin = "http://127.0.0.1:4288";
const path = join(mkdtempSync(join(tmpdir(), "account-")), "test.sqlite");
async function start() {
  const child = spawn(process.execPath, ["apps/server/main.ts"], {
    env: { ...process.env, DB_PATH: path, PORT: "4288" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  const ready = await Promise.race([
    once(child.stdout, "data").then(() => true),
    once(child, "exit").then(() => false),
  ]);
  return { child, ready };
}
const post = (route: string, input: unknown, key = "") =>
  fetch(`${origin}/${route}`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(input),
  });
const json = async (route: string, input: unknown, key = "") =>
  (await post(route, input, key)).json();
const id = (prefix: string) => prefix + randomBytes(12).toString("hex").slice(0, 23);
const work = async () => solve((await json("challenge", {})).challenge);
async function person() {
  const access = id("a"),
    password = randomBytes(16).toString("hex"),
    keys = await generate(id("p"));
  const body = {
    device: keys.device,
    password,
    access,
    alias: "",
    recovery: randomBytes(32).toString("base64"),
    work: await work(),
  };
  assert.equal((await post("register", body)).status, 200);
  const key = String((await json("login", { name: access, password })).token);
  return { access, password, keys, key, body };
}
test("should_remove_account_when_owner_confirms_and_never_reuse_identifiers", async (t) => {
  const { child } = await start();
  t.after(() => child.kill());
  const a = await person(),
    b = await person();
  // Prova de trabalho: uso único, adulteração e ausência.
  const replay = { ...a.body, access: id("a"), device: (await generate(id("p"))).device };
  assert.equal((await post("register", replay)).status, 403);
  assert.equal((await post("register", { ...replay, work: undefined })).status, 400);
  const fake = { challenge: `AAAA.${Date.now() + 9e5}.AAAA`, nonce: 0 };
  assert.equal((await post("register", { ...replay, work: fake })).status, 403);

  const name = "estrela";
  assert.equal(
    (await post("preferences", { alias: "", username: name, visible: true }, b.key)).status,
    200,
  );
  const proof = await request(a.keys, await target("username", name), null);
  assert.equal((await post("introduce", { username: name, proof }, a.key)).status, 200);
  const [incoming] = (await json("directory", {}, b.key)).peers;
  // Outra conta não pode reutilizar o identificador público de um pedido alheio.
  const c = await person();
  assert.equal(
    (await post("preferences", { alias: "", username: "cometa", visible: true }, c.key)).status,
    200,
  );
  const clash = await request(a.keys, await target("username", "cometa"), null);
  const { sig: _, ...rest } = { ...clash, id: proof.id };
  const { signWith, fingerprint, bytes } = await import("../packages/crypto.ts");
  const pin = await fingerprint(a.keys.device);
  const forged = bytes(
    JSON.stringify([
      "entrelace/1/consent-request",
      rest.id,
      a.keys.device.name,
      pin,
      rest.target,
      null,
    ]),
  );
  const same = { ...rest, sig: await signWith(a.keys.sign, forged) };
  assert.equal((await post("introduce", { username: "cometa", proof: same }, a.key)).status, 200);
  assert.deepEqual((await json("directory", {}, c.key)).peers, []);
  assert.equal((await json("directory", {}, b.key)).peers.length, 1);
  const agreed = await accept(b.keys, a.keys.device, incoming.request, null);
  assert.equal(
    (
      await post(
        "decide",
        { id: incoming.id, peer: incoming.peer, action: "accept", proof: agreed },
        b.key,
      )
    ).status,
    200,
  );
  const report = { peer: a.keys.device.name, category: "spam", note: "teste", excerpts: [] };
  assert.equal((await post("report", report, b.key)).status, 200);
  assert.equal((await post("report", report, c.key)).status, 404);
  assert.equal((await post("send", await seal(a.keys, b.keys.device, "x"), a.key)).status, 200);
  const exported = await json("export", {}, a.key);
  assert.equal(exported.profile.access, a.access);
  assert.equal(exported.pendingEnvelopes, 1);
  assert(!JSON.stringify(exported).match(/salt|digest|recovery/));

  // Troca de senha encerra a sessão e invalida a anterior.
  const next = randomBytes(16).toString("hex");
  assert.equal((await post("password", { password: "x".repeat(12), next }, a.key)).status, 403);
  assert.equal((await post("password", { password: a.password, next }, a.key)).status, 200);
  assert.equal((await post("inbox", {}, a.key)).status, 401);
  assert.equal((await post("login", { name: a.access, password: a.password })).status, 401);
  const key = String((await json("login", { name: a.access, password: next })).token);
  assert.equal((await post("erase", { password: a.password }, key)).status, 403);
  assert.equal((await post("erase", { password: next }, key)).status, 200);
  assert.equal((await post("inbox", {}, key)).status, 401);
  assert.deepEqual((await json("directory", {}, b.key)).peers, []);
  const db = new DatabaseSync(path, { readOnly: true });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  const dump = Object.fromEntries(
    tables.map(({ name }) => [
      String(name),
      JSON.stringify(db.prepare(`SELECT * FROM ${name}`).all()),
    ]),
  );
  db.close();
  for (const [table, rows] of Object.entries(dump))
    for (const value of [a.access, a.keys.device.name, a.keys.device.kem])
      if (table !== "reports") assert(!rows.includes(value), `Resíduo em ${table}`);
  assert.match(dump.reports, new RegExp(a.keys.device.name));
  for (const change of [{ access: id("a") }, { device: (await generate(id("p"))).device }])
    assert.equal(
      (await post("register", { ...a.body, ...change, work: await work() })).status,
      409,
    );
});
test("should_pause_when_password_guesses_repeat_for_known_or_unknown_access", async (t) => {
  const { child } = await start();
  t.after(() => child.kill());
  const user = await person();
  const outcomes: number[][] = [];
  for (const name of [user.access, id("a")]) {
    const statuses = [];
    for (let i = 0; i < 9; i++)
      statuses.push((await post("login", { name, password: "x".repeat(12) })).status);
    outcomes.push(statuses);
  }
  assert.deepEqual(outcomes[0], [...Array(8).fill(401), 429]);
  assert.deepEqual(outcomes[1], outcomes[0]);
  assert.equal((await post("login", { name: user.access, password: user.password })).status, 429);
});
test("should_refuse_start_when_reservation_key_is_replaced", async () => {
  const file = `${path}.pepper`;
  const original = readFileSync(file);
  writeFileSync(file, randomBytes(32));
  const refused = await start();
  assert.equal(refused.ready, false);
  writeFileSync(file, original);
  const { child, ready } = await start();
  assert(ready);
  child.kill();
  await once(child, "exit");
});
